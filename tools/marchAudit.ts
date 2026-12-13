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
  const count = (kind: typeof events[number]['type']) => events.filter(e => e.type === kind).length;
  const damage = events.reduce((total, e) => total +
    ((e.type === 'attacked' || e.type === 'status_ticked') && e.targetId === game.player.id ||
      e.type === 'terrain_triggered' && e.actorId === game.player.id ? e.damage : 0), 0);
  const actions = inputs.flatMap(i => i.command === 'submit' ? [i.intent.kind === 'aim' ? i.intent.attack : i.intent.kind] : []);
  const times = [0, ...discoveries, state.timeMs];
  const gap = Math.max(...times.slice(1).map((t, i) => t - (times[i] ?? t)));
  return { status: game.status, nodes: game.visitedNodeIds?.length, decision, report,
    ms: state.timeMs, damage, hp: game.player.hp, mana: game.player.mana, potions: count('item_used'),
    gear: count('item_equipped'), moves: actions.filter(a => a === 'move').length, repeat, longest, gap,
    melee: actions.filter(a => a === 'melee').length, shots: actions.filter(a => a === 'shoot').length,
    spells: actions.filter(a => a === 'skill').length,
    fast: inputs.filter(i => i.command === 'submit' && i.intent.kind === 'portal' && i.intent.action.portalId.startsWith('return:')).length };
}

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

async function audit() {
  const [left, right] = InMemoryTransport.createLinkedPair();
  const server = createGulmasilMcpServer();
  const client = new Client({ name: 'march-audit', version: ENGINE_VERSION });
  await server.connect(right);
  await client.connect(left);
  try {
    const sweep = process.argv.includes('--sweep');
    const seeds = sweep ? ['abyss-0', 'winter-7', ...Array.from({ length: 8 }, (_, i) => 'fog-' + (i + 1))] : ['survey-3'];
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
