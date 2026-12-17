import { deepStrictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { trial } from './stroll/policy.ts';
import { run } from './stroll/run.ts';
import { itinerary, journey, movement, travel } from './stroll/travel.ts';

const [scenarioId, classId, policy, seed, pace, ...extra] = process.argv.slice(2);
if (extra.length || pace && scenarioId !== 'hell_stroll') throw new Error('전장 종족 정책 시드 순서로 지정하세요. 이동 방식은 전편에서만 지정합니다.');
const campaign = itinerary.pick({ classId: true, seed: true }).extend({
  scenarioId: z.literal('hell_stroll'), policy: journey,
});
const spec = z.union([trial, campaign]).parse({ scenarioId, classId, policy, seed });
const pack = getNodeContentPack();
const { initial, state, inputs, summary } = spec.scenarioId === 'hell_stroll'
  ? travel({ classId: spec.classId, route: spec.policy, seed: spec.seed, aim: 'body' }, pack, movement.optional().parse(pace)) : run(spec, pack);
const cli: unknown = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
  '--seed', spec.seed, '--scenario', spec.scenarioId, '--class', spec.classId,
  '--trace', '-', '--advance', String(state.timeMs)], { input: JSON.stringify(inputs), encoding: 'utf8' }));
deepStrictEqual(cli, JSON.parse(JSON.stringify(observeExperimentalClock(state, pack))));

// 장비에 값이 없는 선택 속성은 JSON에서 사라진다. CLI·MCP와 같은 공개 형식으로 비교한다.
/**
 * 층 전환마다 저장·복원·재개하고 마지막 관찰과 공개 사건이 연속 재생과 같은지 확인해 저장 문자열 길이를 돌려준다.
 * @throws Error - 층 전환, 재생, 복원 또는 결과 대조가 실패한 경우.
 */
function checkResumes() {
  let current = initial;
  let start = 0;
  const sizes: number[] = [];
  for (const [index, input] of inputs.entries()) {
    if (input.command !== 'submit' || input.intent.kind !== 'descend') continue;
    // 계단 사용 직후 100ms의 전환이 끝난 지점에서 입력 장치가 모두 해제된 채로 저장한다.
    const end = index + 2;
    const result = replayClock(current, inputs.slice(start, end), pack);
    if (!result.ok) throw new Error(result.reason);
    deepStrictEqual(result.state.game.currentFloor, current.game.currentFloor + 1);
    const save = encodeAdventure(result.state);
    const decoded = decodeAdventure(save, pack);
    if (!decoded) throw new Error('전편 저장 복원 실패 ' + result.state.game.currentFloor);
    const resumed = replayClock(decoded.state, [{ command: 'resume', at: decoded.state.timeMs }], pack);
    if (!resumed.ok) throw new Error(resumed.reason);
    sizes.push(save.length);
    current = resumed.state;
    start = end;
  }
  const end = replayClock(current, inputs.slice(start), pack);
  if (!end.ok) throw new Error(end.reason);
  deepStrictEqual(JSON.parse(JSON.stringify(observeExperimentalClock(end.state, pack))), cli);
  deepStrictEqual(JSON.parse(JSON.stringify(end.state.publicEvents)), JSON.parse(JSON.stringify(state.publicEvents)));
  return sizes;
}
const saves = spec.scenarioId === 'hell_stroll' ? checkResumes() : undefined;

const client = new Client({ name: 'stroll-replay', version: '1.0' });
/**
 * 실제 MCP 전송으로 받은 단일 텍스트 응답을 JSON으로 읽는다.
 * @throws Error - 도구 오류 또는 예상하지 않은 응답 형식인 경우.
 */
async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  const response = await client.callTool({ name, arguments: args });
  const text = z.object({ content: z.tuple([z.object({ text: z.string() })]) }).parse(response).content[0].text;
  if (response.isError) throw new Error(text);
  return JSON.parse(text);
}

await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--import', 'tsx', 'tools/mcp-server.ts'] }));
try {
  const { sessionId } = z.object({ sessionId: z.string() }).parse(await call('new_run', {
    mode: 'adventure', scenarioId: spec.scenarioId, classId: spec.classId, seed: spec.seed,
  }));
  deepStrictEqual(await call('advance_time', { sessionId, inputs, targetMs: state.timeMs }), cli);
  deepStrictEqual(await call('get_events', { sessionId, cursor: 0 }),
    JSON.parse(JSON.stringify({ events: state.publicEvents, nextCursor: state.publicEvents.length })));
  console.log(JSON.stringify({ summary, saves, accepted: inputs.length, events: state.publicEvents.length }));
} finally {
  await client.close();
}
