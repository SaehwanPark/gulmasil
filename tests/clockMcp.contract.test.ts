import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { currentClockRules } from '../src/application/clockRules.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { simulateAdventure } from '../tools/clockPolicy.ts';
import { createGulmasilMcpServer } from '../tools/mcp-server.ts';

type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;
const session = z.object({ sessionId: z.string(), observation: z.unknown() });

/** 검사마다 실제 MCP 서버와 클라이언트를 메모리로 연결하고 실행 후 양쪽을 닫는다. */
async function withClock(test: (call: Call) => Promise<void>) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createGulmasilMcpServer();
  const client = new Client({ name: 'classic-adapter-contract', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const response = z.object({ content: z.array(z.object({ text: z.string() })) });
  /** 첫 응답 본문을 JSON으로 변환하며 빈 본문과 잘못된 응답은 검사 실패로 남긴다. */
  const call = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const result = response.parse(await client.callTool({ name, arguments: args }));
    const text = result.content[0]?.text;
    if (!text) throw new Error('MCP 응답이 비어 있습니다');
    return JSON.parse(text);
  };
  try {
    await test(call);
  } finally {
    await client.close();
    await server.close();
  }
}

/**
 * 첫 교전과 시드 좌표가 고정된 2.123.0 시련 이력을 읽어 당시 규칙으로 계속한다.
 * @throws 과거 이력 복원을 거부하면 검사에 실패한다.
 */
async function legacyGauntlet(call: Call, seed: string, classId = 'warrior') {
  const save = JSON.stringify({
    schema: 1, mode: 'adventure', version: '2.123.0', contentVersion: getNodeContentPack().version,
    scenarioId: 'deep_gauntlet', classId, seed, timeMs: 0, inputs: [],
  });
  const run = session.parse(await call('restore_replay', { save }));
  expect(await call('advance_time', {
    sessionId: run.sessionId, targetMs: 0, inputs: [{ at: 0, command: 'resume' }],
  })).toMatchObject({ paused: false });
  return run;
}

it('모험 MCP는 진행 중인 이동을 정지 복원하고 CLI와 같은 시각에 같은 결과를 낸다',
  /** 이동 중 저장한 모험의 MCP 복원과 CLI 도착 시각을 대조한다. */
  () =>
    withClock(/** 원 실행을 유지한 채 별도 세션을 복원하고 최종 승리 관찰까지 비교한다. */ async call => {
      const seed = 'v2-clock-cli';
      const { sessionId } = session.parse(await call('new_run', { mode: 'adventure', seed, scenarioId: 'crypt_relic' }));
      const inputs = [{ at: 0, command: 'submit', intent: { kind: 'move', dir: 'e' } }];
      const pending = await call('advance_time', { sessionId, inputs, targetMs: 50 });
      expect(pending).toMatchObject({ pendingMove: true, timeMs: 50 });
      const save = await call('export_replay', { sessionId });
      const restored = session.parse(await call('restore_replay', { save: JSON.stringify(save) }));
      expect(restored.observation).toMatchObject({ paused: true, pendingMove: true, timeMs: 50 });
      expect(await call('advance_time', { sessionId: restored.sessionId, targetMs: 500 })).toEqual(restored.observation);
      const resumed = await call('advance_time', { sessionId: restored.sessionId, targetMs: 1200,
        inputs: [{ command: 'resume', at: 50 }] });
      const original = await call('advance_time', { sessionId, targetMs: 1200 });
      expect(resumed).toEqual(original);
      const cli = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
        '--seed', seed, '--scenario', 'crypt_relic', '--trace', JSON.stringify(inputs), '--advance', '1200'], { encoding: 'utf8' });
      expect(original).toEqual(JSON.parse(cli));
      expect(await call('get_events', { sessionId, cursor: 0 }))
        .toEqual(await call('get_events', { sessionId: restored.sessionId, cursor: 0 }));
      expect(await call('restore_replay', { save: JSON.stringify({ ...z.object({}).passthrough().parse(save), version: 'bad' }) }))
        .toEqual({ reason: 'invalid_save' });
      expect(await call('advance_time', { sessionId, targetMs: 1500,
        inputs: [{ at: 1300, command: 'pause' }, { at: 1400, command: 'resume' }] }))
        .toMatchObject({ reason: 'clock_stopped' });
      expect(await call('observe', { sessionId })).toEqual(original);
      expect(await call('end_run', { sessionId })).toMatchObject({ ended: true });
      expect(await call('export_replay', { sessionId })).toEqual({ reason: 'no_clock' });

      const exposed = await legacyGauntlet(call, 'crypt-1728', 'pyromancer');
      expect(await call('advance_time', { sessionId: exposed.sessionId, targetMs: 20000 }))
        .toMatchObject({ timeMs: 14600, observation: { status: 'defeat' } });

      const trace = readFileSync('tests/fixtures/clock-travel.json', 'utf8');
      const run = await legacyGauntlet(call, 'travel-1');
      const victory = await call('advance_time', { sessionId: run.sessionId, inputs: JSON.parse(trace), targetMs: 26000 });
      expect(victory).toMatchObject({ timeMs: 25400, observation: {
        status: 'victory', currentFloor: 2, relicCollected: true, turn: 78,
      } });
      const cliVictory = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
        '--rules', '82', '--seed', 'travel-1', '--scenario', 'deep_gauntlet', '--trace', trace, '--advance', '26000'], { encoding: 'utf8' });
      expect(victory).toEqual(JSON.parse(cliVictory));
    }));

it.each([82, currentClockRules] as const)('규칙 %i 공개 위치로 조준한 정책 입력을 MCP에서 정지 복원해도 CLI 일괄 완주와 일치한다',
  /** 대상 ID 없이 진행한 입력열이 전송과 정지 복원을 거쳐도 같은 관찰로 끝나는지 검사한다. */
  rules =>
    withClock(/** 정책을 실제 실행한 뒤 첫 조준 시점에서 MCP 저장과 나머지 입력을 나눈다. */ async call => {
      const seed = 'audit-0';
      const scenario = 'deep_gauntlet';
      const { inputs, metrics } = simulateAdventure({
        seed, scenario, hero: 'warrior', policy: 'aggressive', delay: 0, rules: rules === 82 ? 10 : rules,
      }, getNodeContentPack(), 650);
      expect(metrics.status).toBe('victory');
      expect(inputs.some(/** 재생에 실시간 방향 조작이 들어 있는지 확인한다. */ input => input.command === 'steer')).toBe(true);
      expect(inputs.some(
        /** 대상 ID를 직접 지정하는 명령이 섞인 경우를 검출한다. */
        input => 'intent' in input && 'targetId' in input.intent)).toBe(false);
      const first = inputs.findIndex(
        /** 중간 복원의 기준이 될 첫 방향 공격을 찾는다. */
        input => input.command === 'submit' && input.intent.kind === 'aim');
      const aim = inputs[first];
      if (!aim) throw new Error('방향 공격 입력 없음');
      const run = rules === 82 ? await legacyGauntlet(call, seed)
        : session.parse(await call('new_run', { mode: 'adventure', seed, scenarioId: scenario }));
      await call('advance_time', { sessionId: run.sessionId, targetMs: aim.at, inputs: inputs.slice(0, first + 1) });
      const save = await call('export_replay', { sessionId: run.sessionId });
      const restored = session.parse(await call('restore_replay', { save: JSON.stringify(save) }));
      expect(restored.observation).toMatchObject({ paused: true, timeMs: aim.at });
      const victory = await call('advance_time', { sessionId: restored.sessionId, targetMs: metrics.ms,
        inputs: [{ at: aim.at, command: 'resume' }, ...inputs.slice(first + 1)] });
      expect(victory).toMatchObject({ observation: { status: 'victory', currentFloor: 2 } });
      const cli = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
        '--rules', String(rules), '--seed', seed, '--scenario', scenario, '--trace', JSON.stringify(inputs), '--advance', String(metrics.ms)], { encoding: 'utf8' });
      expect(victory).toEqual(JSON.parse(cli));
    }));

it.each([
  ['arpg-12', 'rogue', 200, 2],
  ['arpg-12', 'paladin', 200, 2],
  ['audit-0', 'pyromancer', 0, 3],
] as const)('%s %s 방어 정책은 적이 가려지거나 바뀌는 모퉁이를 통과한다',
  /** 모퉁이에서 목표가 사라질 때 왕복하던 시드가 해당 층을 넘어서는지 본다. */
  (seed, hero, delay, floor) => {
    const { metrics } = simulateAdventure({
      seed, scenario: 'deep_campaign', hero, policy: 'defensive', delay, rules: 7,
    }, getNodeContentPack(), 750);
    expect(metrics.floor).toBeGreaterThan(floor);
  });

it('storm-1 능선 사격을 MCP와 CLI에서 같은 명중과 관찰로 재생한다',
  /** 폭풍 성채 높이 차가 있는 사격에서 두 어댑터의 공개 명중 결과를 비교한다. */
  () =>
    withClock(/** 능선 입력을 같은 시각까지 진행하고 대상의 좌표와 명중 관찰을 대조한다. */ async call => {
      const seed = 'storm-1', scenarioId = 'seven_citadels', classId = 'ranger';
      const inputs = readFileSync('tests/fixtures/pass-shot.json', 'utf8');
      const { sessionId } = session.parse(await call('new_run', { mode: 'adventure', seed, scenarioId, classId }));
      const actual = await call('advance_time', { sessionId, inputs: JSON.parse(inputs), targetMs: 950 });
      const cli = execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
        '--seed', seed, '--scenario', scenarioId, '--class', classId, '--trace', inputs, '--advance', '950'], { encoding: 'utf8' });
      expect(actual).toEqual(JSON.parse(cli));
      expect(actual).toMatchObject({ lastRangedOutcome: { outcome: 'hit', timeMs: 950 },
        observation: { position: { x: 14, y: 23 }, keep: { x: 14, y: 4 } } });
    }));
