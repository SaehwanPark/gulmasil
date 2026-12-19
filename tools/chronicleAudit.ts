import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { itinerary, type Mode } from '../src/application/chronicle.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import type { Episode } from '../src/application/episodes.ts';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import type { GameState } from '../src/engine/types.ts';
import { ENGINE_VERSION, formatDeathCause } from '../src/engine/index.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { marchRoute } from './marchRoute.ts';
import { chooseActionForPolicy, simulateRun, type PolicyName } from './playtest.ts';
import { travel } from './stroll/travel.ts';
import { verifyAdventure } from './verifyAdventure.ts';
import { checkClassicTransport, checkClockTransport, openAuditClient, RecordedSession } from './verifyTransport.ts';

const pack = getNodeContentPack();
const limit = 6000;
const heroes = ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin'] as const;
type Hero = typeof heroes[number];
type Dungeon = Exclude<Episode, 'mist_march' | 'hell_stroll'>;
type Variant = 'standard' | 'skip' | 'restricted' | 'alternate';
type Route = readonly [seed: string, policy: PolicyName];
type Pair = readonly [seed: string, policy: PolicyName, alternate?: Route];

// 공개 관찰 정책에서 탈출한 조합을 골랐다. 같은 초기 조건에서 선택 보상을 생략한 결과도 함께 낸다.
const routes: Record<Dungeon, Record<Mode, Record<Hero, Pair>>> = {
  deep_campaign: {
    adventure: {
      warrior: ['audit-0', 'defensive'],
      ranger: ['audit-0', 'aggressive'],
      pyromancer: ['journey-0', 'defensive'],
      rogue: ['journey-13', 'defensive'],
      paladin: ['audit-1', 'defensive'],
    },
    classic: {
      warrior: ['audit-2', 'aggressive', ['detour-1', 'defensive']],
      ranger: ['audit-22', 'aggressive'],
      pyromancer: ['journey-1', 'aggressive'],
      rogue: ['journey-10', 'defensive'],
      paladin: ['journey-18', 'aggressive'],
    },
  },
  golden_abyss: {
    adventure: {
      warrior: ['audit-0', 'defensive'],
      ranger: ['audit-1', 'defensive'],
      pyromancer: ['storm-1', 'defensive'],
      rogue: ['audit-22', 'defensive'],
      paladin: ['audit-0', 'defensive'],
    },
    classic: {
      warrior: ['audit-0', 'defensive'],
      ranger: ['audit-22', 'aggressive'],
      pyromancer: ['audit-22', 'aggressive', ['audit-1', 'aggressive']],
      rogue: ['journey-3', 'defensive', ['detour-12', 'defensive']],
      paladin: ['journey-2', 'aggressive', ['detour-23', 'aggressive']],
    },
  },
  forgotten_kingdom: {
    adventure: {
      warrior: ['storm-1', 'aggressive', ['audit-0', 'aggressive']],
      ranger: ['audit-0', 'defensive'],
      pyromancer: ['journey-0', 'defensive'],
      rogue: ['duel-9', 'defensive'],
      paladin: ['duel-0', 'defensive'],
    },
    classic: {
      warrior: ['journey-19', 'aggressive'],
      ranger: ['audit-0', 'defensive'],
      pyromancer: ['storm-1', 'aggressive'],
      rogue: ['journey-3', 'defensive'],
      paladin: ['journey-8', 'aggressive'],
    },
  },
  seven_citadels: {
    adventure: {
      warrior: ['storm-1', 'defensive'],
      ranger: ['journey-2', 'defensive'],
      pyromancer: ['audit-23', 'defensive'],
      rogue: ['journey-1', 'defensive'],
      paladin: ['audit-0', 'defensive'],
    },
    classic: {
      warrior: ['audit-1', 'defensive', ['detour-5', 'defensive']],
      ranger: ['audit-0', 'defensive'],
      pyromancer: ['journey-2', 'defensive'],
      rogue: ['journey-2', 'defensive', ['audit-1', 'defensive']],
      paladin: ['journey-10', 'defensive'],
    },
  },
};

/** 같은 조건에서 선택 보상을 생략했을 때 패배한 조합만 별도 탈출 사례가 있다. */
function routeFor(pair: Pair, variant: Variant): Route {
  const [seed, policy, alternate] = pair;
  if (variant !== 'alternate') return [seed, policy];
  ok(alternate);
  return alternate;
}

/** 선택 조우에 실제로 응답한 횟수와 지나간 횟수다. 미방문 조우는 세지 않는다. */
function choices(game: GameState, variant: Variant) {
  const encounters = game.eventLog.filter(/** 보상 수령과 별개로 조우 하나에 하나의 선택만 센다. */
    event => event.type === 'encounter_resolved');
  const ignored = encounters.filter(/** 명시적으로 지나가기를 누른 경우다. */ event => event.choiceId === 'ignore').length;
  if (variant === 'alternate' || variant === 'skip') {
    equal(ignored, encounters.length);
    ok(!game.visitedNodeIds?.includes('fk_sunken_temple') && !game.visitedNodeIds?.includes('fk_secret_vault'));
  }
  return { encounters: encounters.length, ignored };
}

type Controls = { delay: number; pace?: 'run' };

/** 규칙 55에서 탈출한 같은 시드와 전투 정책을 유지하고 이동 방식이나 적이 보일 때의 반응 시간만 바꾼다. */
function adjustment(scenario: Episode, hero: Hero): Controls | undefined {
  if (hero === 'pyromancer' && (scenario === 'deep_campaign' || scenario === 'seven_citadels')) return { delay: 0, pace: 'run' };
  if (scenario === 'forgotten_kingdom' && (hero === 'pyromancer' || hero === 'rogue')) return { delay: 120 };
}

/** 지형 지식이 있는 두 화는 입구 기준 이동 순서를 명시한다. 다른 화의 경로 선택은 정책에 맡긴다. */
function journey(scenario: Episode, hero: Hero, variant: Variant, controls: Controls = { delay: 0 }) {
  const skip = variant === 'skip' || variant === 'alternate';
  if (scenario === 'mist_march') {
    const seed = 'survey-3', choice = skip ? 'skip' : 'read';
    return { seed, policy: 'silver-fort-' + choice, trial: marchRoute(seed, hero, 'silver', 'fort', choice) };
  }
  if (scenario === 'hell_stroll') {
    const seed = 'route-1', route = skip ? 'skip' : 'standard';
    return { seed, policy: route + '/clear', trial: travel({ seed, classId: hero, route, aim: 'body' }, pack, 'clear') };
  }
  const [seed, policy] = routeFor(routes[scenario].adventure[hero], variant);
  return { seed, policy, trial: simulateAdventure({ scenario, seed, hero, policy, ...controls,
    rules: currentClockRules, skipSideRewards: skip, ...(variant === 'restricted' && { gearPolicy: 'incidental' }) }, pack, limit) };
}

/** 전환과 다음 입력을 짝지어 첫 결정 사이의 논리 시간(ms)을 계산한다. 재방문도 별도 구간으로 남긴다. */
function sections({ state, inputs }: ReturnType<typeof journey>['trial']) {
  const floors = [1, ...state.publicEvents.flatMap(/** 성공한 전환만 도착 층으로 센다. */
    e => e.type === 'floor_changed' ? [e.toFloor] : [])];
  const starts = [0];
  for (const [i, input] of inputs.entries()) {
    const next = inputs[i + 1];
    if (input.command === 'submit' && (input.intent.kind === 'descend' || input.intent.kind === 'portal') && next) {
      starts.push(next.at);
    }
  }
  equal(starts.length, floors.length);
  return floors.map(/** 구역 이름은 행동 선택이 끝난 뒤에만 실제 도착 순서대로 읽는다. */ (floor, i) => {
    const at = starts[i];
    ok(at !== undefined);
    return [state.game.floors[floor - 1]?.nodeId ?? floor, (starts[i + 1] ?? state.timeMs) - at];
  });
}

/** 모험은 연속 실행과 CLI·브라우저 저장의 중간 복구 결과를 대조한다. 실패 대조군도 원인을 표시한다. */
async function adventure(scenarioId: Episode, classId: Hero, variant: Variant, client?: Client, controls?: Controls) {
  const { seed, policy, trial } = journey(scenarioId, classId, variant, controls);
  const { game } = trial.state;
  const spec = { scenarioId, classId, seed };
  const result = verifyAdventure(pack, spec, trial);
  if (client) await checkClockTransport(client, pack, spec, trial, result);
  const detail = scenarioId === 'mist_march' || scenarioId === 'hell_stroll' ? {} : choices(game, variant);
  return { ...result, ...detail, ...controls, mode: 'adventure', policy, variant, actions: game.turn, sections: sections(trial),
    cause: game.deathCause && formatDeathCause(game.deathCause) };
}

/** 클래식은 연속 실행의 절반을 지난 첫 결정에서 저장하고 같은 정책으로 남은 구간을 진행한다. */
async function classic(scenarioId: Episode, classId: Hero, variant: Variant, client?: Client) {
  if (scenarioId === 'mist_march' || scenarioId === 'hell_stroll') throw new Error(scenarioId);
  const [seed, policy] = routeFor(routes[scenarioId].classic[classId], variant);
  const options = { skipOptionalGear: variant === 'restricted', skipSideRewards: variant === 'skip' || variant === 'alternate' };
  const expected = simulateRun(seed, classId, policy, limit, scenarioId, pack, options);
  const session = new RecordedSession(seed, pack, undefined, scenarioId, classId);
  const control = { ...options, pursuit: {} };
  const sections: [string | number, number][] = [];
  let view = session.observe();
  let start = 0;
  let saveTurn: number | undefined;
  for (let i = 0; i < limit && view.status === 'playing'; i++) {
    if (saveTurn === undefined && view.turn >= expected.turns / 2) {
      saveTurn = view.turn;
      const loaded = session.loadSave(session.exportSave());
      if (!loaded.ok) throw new Error(loaded.message);
      deepStrictEqual(JSON.parse(JSON.stringify(loaded.observation)), JSON.parse(JSON.stringify(view)));
      view = loaded.observation;
    }
    const place = view.currentNodeId ?? view.currentFloor;
    chooseActionForPolicy(view, policy, session, control);
    view = session.observe();
    if (view.status !== 'playing' || place !== (view.currentNodeId ?? view.currentFloor)) {
      sections.push([place, view.turn - start]);
      start = view.turn;
    }
  }
  ok(saveTurn !== undefined);
  equal(view.status, expected.status);
  equal(view.turn, expected.turns);
  deepStrictEqual(view.visitedNodeIds, expected.visitedNodeIds);
  if (client) await checkClassicTransport(client, pack, { scenarioId, classId, seed }, session);
  const game = session.exportState();
  equal(game.deathCause && formatDeathCause(game.deathCause), expected.deathCauseText);
  return { version: ENGINE_VERSION, content: pack.version, mode: 'classic', scenarioId, classId, seed, policy, variant,
    status: view.status, commands: session.commands.length, saveTurn, turns: view.turn, sections, ...choices(game, variant), cause: expected.deathCauseText };
}

/** 같은 시드의 표본과 별도로, 선택 보상을 생략할 때도 적어도 한 번 탈출해야 한다. */
async function audit(mode: Mode, id: Episode, hero: Hero, client?: Client) {
  const variants: Variant[] = ['standard', 'skip'];
  if (id !== 'mist_march' && id !== 'hell_stroll') {
    variants.push('restricted');
    if (routes[id][mode][hero][2]) variants.push('alternate');
  }
  const controls = mode === 'adventure' ? adjustment(id, hero) : undefined;
  let cleared = false;
  for (const variant of variants) {
    // 종전 조건의 사망·승리를 다시 재생한다. 승리 경로와 별개로 저장·복원과 결정 상한을 검사한다.
    if (controls) {
      const original = await adventure(id, hero, variant);
      ok(original.status === 'defeat' || original.status === 'victory');
      console.log(JSON.stringify({ ...original, comparison: 'step', delay: 0, stdio: false }));
    }
    const check = variant === 'standard' ? client : undefined;
    const row = mode === 'adventure' ? await adventure(id, hero, variant, check, controls) : await classic(id, hero, variant, check);
    console.log(JSON.stringify({ ...row, stdio: Boolean(check) }));
    ok(row.status === 'defeat' || row.status === 'victory', [mode, id, hero, variant].join('/'));
    if (variant === 'standard') equal(row.status, 'victory', [mode, id, hero].join('/'));
    if ((variant === 'skip' || variant === 'alternate') && row.status === 'victory') cleared = true;
  }
  ok(cleared, [mode, id, hero, 'skip'].join('/'));
}

deepStrictEqual(new Set(pack.classes.keys()), new Set(heroes));
const args = process.argv.slice(2);
if (args.length > 1 || args.length && args[0] !== '--stdio') throw new Error('지원 옵션은 --stdio입니다.');
const client = args.length ? await openAuditClient() : undefined;
try {
  for (const mode of ['adventure', 'classic'] as const) {
    const ids = itinerary(pack, mode);
    equal(ids.length, mode === 'adventure' ? 6 : 4);
    for (const id of ids) {
      for (const hero of heroes) await audit(mode, id, hero, client);
    }
  }
} finally {
  await client?.close();
}
