import { deepStrictEqual, equal } from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { GameSession } from '../src/application/session.ts';
import type { ContentPack } from '../src/content/schema.ts';
import { ENGINE_VERSION } from '../src/engine/index.ts';
import { resumeInputs, type verifyAdventure } from './verifyAdventure.ts';

type Start = Parameters<typeof verifyAdventure>[1];
type Trial = Parameters<typeof verifyAdventure>[2];
const session = z.object({ sessionId: z.string() });

/** 클래식의 자동 탐색이나 휴식도 엔진에서 수락한 단일 명령 순서로 기록한다. */
export class RecordedSession extends GameSession {
  readonly commands: unknown[] = [];

  /** 거부한 명령은 상태를 바꾸지 않아 재생에 포함하지 않는다. */
  override act(action: unknown) {
    const result = super.act(action);
    if (result.ok) this.commands.push(action);
    return result;
  }
}

/** 표준 입출력으로 별도 서버를 연다. 연결에 성공하면 호출자가 종료한다. */
export async function openAuditClient() {
  const client = new Client({ name: 'chronicle-audit', version: ENGINE_VERSION });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', 'tools/mcp-server.ts'] }));
  return client;
}

/** MCP의 단일 JSON 결과를 꺼낸다. 도구 실패나 잘못된 응답은 즉시 검사를 중단한다. */
async function call(client: Client, name: string, args: Record<string, unknown>): Promise<unknown> {
  const response = await client.callTool({ name, arguments: args });
  const text = z.object({ content: z.tuple([z.object({ text: z.string() })]) }).parse(response).content[0].text;
  if (response.isError) throw new Error(text);
  return JSON.parse(text);
}

/** 긴 입력을 보낸 뒤 명시적으로 EOF를 전달한다. 자식이 표준 입력을 기다리는 동안에도 출력을 비운다. */
async function cli({ seed, scenarioId, classId }: Start, script: string, args: string[], input = ''): Promise<unknown> {
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(process.execPath, ['--import', 'tsx', script, '--seed', seed,
      '--scenario', scenarioId, '--class', classId, ...args], { encoding: 'utf8' }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout);
    });
    if (!child.stdin) return reject(new Error('CLI 표준 입력을 열 수 없습니다.'));
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
  return JSON.parse(output);
}

/** CLI 전체 입력과 MCP 중간 저장·복원 후의 관찰 및 사건을 원본과 대조한다. */
export async function checkClockTransport(
  client: Client, pack: ContentPack, spec: Start, { state, inputs }: Trial, checkpoint: ReturnType<typeof verifyAdventure>,
) {
  const result = await cli(spec, 'tools/virtual-clock.ts', ['--trace', '-', '--advance', String(state.timeMs)], JSON.stringify(inputs));
  deepStrictEqual(result, JSON.parse(JSON.stringify(observeExperimentalClock(state, pack))));
  const start = session.parse(await call(client, 'new_run', { ...spec, mode: 'adventure' }));
  await call(client, 'advance_time', { ...start, inputs: inputs.slice(0, checkpoint.saveIndex), targetMs: checkpoint.saveMs });
  const save = JSON.stringify(await call(client, 'export_replay', start));
  await call(client, 'end_run', start);
  const resumed = session.parse(await call(client, 'restore_replay', { save }));
  deepStrictEqual(await call(client, 'advance_time', {
    ...resumed, inputs: resumeInputs(inputs, checkpoint), targetMs: state.timeMs,
  }), result);
  deepStrictEqual(await call(client, 'get_events', { ...resumed, cursor: 0 }),
    JSON.parse(JSON.stringify({ events: state.publicEvents, nextCursor: state.publicEvents.length })));
  await call(client, 'end_run', resumed);
}

/** 클래식 CLI는 짧은 지원 명령, MCP는 마지막 턴까지 모든 수락 명령을 재생한다. */
export async function checkClassicTransport(client: Client, pack: ContentPack, spec: Start, run: RecordedSession) {
  const opening = new GameSession(spec.seed, pack, undefined, spec.scenarioId, spec.classId);
  opening.act({ type: 'move', dir: 'e' });
  opening.act({ type: 'move', dir: 'e' });
  opening.act({ type: 'wait' });
  const result = await cli(spec, 'tools/cli.ts', ['--commands', 'e,e,wait', '--json']);
  deepStrictEqual(z.object({ observation: z.unknown() }).parse(result).observation,
    JSON.parse(JSON.stringify(opening.observe())));

  const start = session.parse(await call(client, 'new_run', { ...spec, mode: 'classic' }));
  const accepted = z.object({ ok: z.literal(true) });
  for (const action of run.commands) accepted.parse(await call(client, 'act', { ...start, action }));
  const view = z.object({ turn: z.number(), runSummary: z.unknown() }).parse(await call(client, 'observe', start));
  equal(view.turn, run.observe().turn);
  deepStrictEqual(view.runSummary, JSON.parse(JSON.stringify(run.observe().runSummary)));
  deepStrictEqual(await call(client, 'get_events', { ...start, cursor: 0 }), JSON.parse(JSON.stringify(run.getPlayerEvents(0))));
  await call(client, 'end_run', start);
}
