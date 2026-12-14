import { deepStrictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { trial } from './stroll/policy.ts';
import { run } from './stroll/run.ts';

const [scenarioId, classId, policy, seed, ...extra] = process.argv.slice(2);
if (extra.length) throw new Error('전장 종족 정책 시드 순서로 지정하세요.');
const spec = trial.parse({ scenarioId, classId, policy, seed });
const pack = getNodeContentPack();
const { state, inputs, summary } = run(spec, pack);
const cli: unknown = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'tools/virtual-clock.ts',
  '--seed', spec.seed, '--scenario', spec.scenarioId, '--class', spec.classId,
  '--trace', '-', '--advance', String(state.timeMs)], { input: JSON.stringify(inputs), encoding: 'utf8' }));
deepStrictEqual(cli, JSON.parse(JSON.stringify(observeExperimentalClock(state, pack))));

const client = new Client({ name: 'stroll-replay', version: '1.0' });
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
  console.log(JSON.stringify({ summary, accepted: inputs.length, events: state.publicEvents.length }));
} finally {
  await client.close();
}
