import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { z } from 'zod';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { createGulmasilMcpServer } from './mcp-server.ts';
import { marchRoute } from './marchRoute.ts';

const pack = getNodeContentPack();
type Trip = ReturnType<typeof marchRoute>;

/** 행동 선택이 끝난 뒤에만 피해와 장비 교체를 전체 사건에서 집계한다. */
function metrics(trip: Trip) {
  const { state, inputs, decision, discoveries, report, repeat, longest } = trip;
  const { game } = state;
  const events = game.eventLog;
  /** 영지 경로 종료 뒤 내부 사건으로 종류별 횟수를 계산한다. */
  const count = (kind: typeof events[number]['type']) => events.filter(
    /** 집계 대상의 사건 종류와 일치하는지 검사한다. */
    e => e.type === kind).length;
  const damage = events.reduce(/** 플레이어의 피격과 지속 효과·지형 피해를 합산한다. */ (total, e) => total +
    ((e.type === 'attacked' || e.type === 'status_ticked') && e.targetId === game.player.id ||
      e.type === 'terrain_triggered' && e.actorId === game.player.id ? e.damage : 0), 0);
  const actions = inputs.flatMap(
    /** 조준 입력은 지정한 공격으로 풀어 제출 행동만 집계한다. */
    i => i.command === 'submit' ? [i.intent.kind === 'aim' ? i.intent.attack : i.intent.kind] : []);
  const times = [0, ...discoveries, state.timeMs];
  const gap = Math.max(...times.slice(1).map(
    /** 시작과 종료를 포함한 연속 발견 시점 사이의 간격(ms)을 구한다. */
    (t, i) => t - (times[i] ?? t)));
  return { status: game.status, nodes: game.visitedNodeIds?.length, decision, report,
    ms: state.timeMs, damage, hp: game.player.hp, mana: game.player.mana, potions: count('item_used'),
    gear: count('item_equipped'), moves: actions.filter(
      /** 영지 이동 요청 횟수를 집계한다. */
      a => a === 'move').length, repeat, longest, gap,
    melee: actions.filter(
      /** 제출한 근접 공격 횟수를 구한다. */
      a => a === 'melee').length, shots: actions.filter(
      /** 기본 사격을 기술 요청과 구분한다. */
      a => a === 'shoot').length,
    spells: actions.filter(/** 공격 종류가 기술인 요청만 센다. */ a => a === 'skill').length,
    fast: inputs.filter(
      /** 귀환 전용 관문을 사용한 횟수를 일반 관문과 구분한다. */
      i => i.command === 'submit' && i.intent.kind === 'portal' && i.intent.action.portalId.startsWith('return:')).length };
}

/**
 * MCP 도구를 호출해 첫 응답의 JSON 본문을 읽는다.
 * @throws Error - 도구가 실패하거나 응답 형식 또는 JSON이 유효하지 않은 경우.
 */
async function call(client: Client, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.callTool({ name, arguments: args });
  const message = z.object({ content: z.array(z.object({ text: z.string() })) }).parse(result).content[0]?.text;
  if (result.isError || !message) throw new Error(message ?? name);
  return JSON.parse(message);
}

/** 같은 명령을 실제 MCP 전송 계층으로 보내고 중간 기록을 별도 세션에서 이어간다. */
async function verify(client: Client, trip: Trip) {
  const { state, inputs } = trip;
  const { seed, scenarioId, classId } = state.game;
  const session = z.object({ sessionId: z.string() });
  const start = session.parse(await call(client, 'new_run', { seed, scenarioId, classId, mode: 'adventure' }));
  const split = Math.floor(inputs.length / 2);
  const prefix = inputs.slice(0, split);
  await call(client, 'advance_time', { ...start, inputs: prefix, targetMs: prefix.at(-1)?.at });
  const record = await call(client, 'export_replay', start);
  const restored = session.parse(await call(client, 'restore_replay', { save: JSON.stringify(record) }));
  const end = await call(client, 'advance_time', { ...restored, targetMs: state.timeMs,
    inputs: [{ command: 'resume', at: prefix.at(-1)?.at }, ...inputs.slice(split)] });
  const expected = observeExperimentalClock(state, pack);
  if (JSON.stringify(expected) !== JSON.stringify(end)) throw new Error('MCP 복원 불일치 ' + seed + ' ' + classId);
  if (process.argv.includes('--trace')) console.log(JSON.stringify(await call(client, 'export_replay', restored)));
}

/** 실제 MCP 클라이언트와 서버를 연결해 경로별 재생·복원을 대조하고 실패해도 양쪽 연결을 닫는다. */
async function audit() {
  const [left, right] = InMemoryTransport.createLinkedPair();
  const server = createGulmasilMcpServer();
  const client = new Client({ name: 'march-audit', version: ENGINE_VERSION });
  await server.connect(right);
  await client.connect(left);
  try {
    const sweep = process.argv.includes('--sweep');
    const seeds = sweep ? ['abyss-0', 'winter-7', ...Array.from({ length: 8 },
      /** 확장 감사에서 fog-1부터 fog-8까지 같은 순서로 시드를 만든다. */
      (_, i) => 'fog-' + (i + 1))] : ['survey-3'];
    for (const seed of seeds) for (const hero of pack.classes.keys()) {
      for (const first of ['silver', 'crypt', 'ruins'] as const) {
        for (const north of ['pass', 'fort'] as const) {
          const trip = marchRoute(seed, hero, first, north);
          await verify(client, trip);
          console.log(JSON.stringify({ seed, hero, first, north, ...metrics(trip) }));
        }
      }
    }
    if (sweep) return;
    for (const seed of ['survey-3', 'survey-0', 'recheck-2', 'recheck-3']) {
      for (const hero of pack.classes.keys()) {
        for (const policy of ['skip', 'read', 'all'] as const) {
          const trip = marchRoute(seed, hero, 'silver', 'fort', policy);
          await verify(client, trip);
          console.log(JSON.stringify({ seed, hero, policy, ...metrics(trip) }));
        }
      }
    }
  } finally {
    await Promise.all([server.close(), client.close()]);
  }
}

await audit();
