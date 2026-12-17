import { GameSession } from '../src/application/session.ts';
import { currentClockRules } from '../src/application/clockRules.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { simulateAdventure } from './clockPolicy.ts';
import { chooseActionForPolicy } from './playtest.ts';

const pack = getNodeContentPack();
const scenario = 'golden_abyss';
const policy = 'defensive';
const limit = 6000;

/** 층마다 첫 결정부터 다음 층 첫 결정 또는 종료까지의 차이를 원래 단위로 남긴다. */
function durations(entries: readonly number[]) {
  const floors = entries.slice(1).map(/** 직전 경계와의 차이를 계산한다. */
    (end, i) => end - (entries[i] ?? 0));
  const zones = pack.scenarios.get(scenario)?.zones?.filter(
    /** 아직 도달하지 않은 구역에는 경과량을 만들지 않는다. */ zone => zone.floorRange[0] <= floors.length).map(
    /** 중도 사망 시 마지막 구역은 사망까지의 시간이다. */
    ({ floorRange: [first, last] }) => floors.slice(first - 1, last).reduce(
      /** 구역 내 각 층의 경과량을 더한다. */ (sum, value) => sum + value, 0));
  return { floors, zones };
}

/** 같은 시드·직업에서 선택 장비, 동선상 자동 착용, 시작 장비 복귀를 대조한다. */
function adventure(seed: string, hero: string, gearPolicy?: 'initial' | 'incidental') {
  const { metrics, inputs, state } = simulateAdventure({
    scenario, seed, hero, policy, rules: currentClockRules, delay: 0, ...(gearPolicy && { gearPolicy }),
  }, pack, limit);
  const entries = [0];
  for (const [i, input] of inputs.entries()) {
    const next = inputs[i + 1];
    if (input.command === 'submit' && input.intent.kind === 'descend' && next) entries.push(next.at);
  }
  if (entries.length !== metrics.floor) throw new Error('계단 입력과 도착 층 불일치');
  const { player, eventLog } = state.game;
  return { mode: 'adventure', ...metrics, ...durations([...entries, metrics.ms]),
    converted: eventLog.filter(/** 장비 대신 조각을 받은 횟수다. */ event => event.type === 'boss_reward_converted').length,
    weapon: player.equippedWeapon?.name, armor: player.equippedArmor?.name };
}

/** 클래식에는 진입 시 자동 장착이 없으므로 장비 교체 선택만 생략해 시작 장비를 유지한다. */
function classic(seed: string, hero: string, skipOptionalGear: boolean) {
  const session = new GameSession(seed, pack, undefined, scenario, hero);
  const entries = [0];
  let view = session.observe();
  for (let i = 0; i < limit && view.status === 'playing'; i++) {
    chooseActionForPolicy(view, policy, session, { skipOptionalGear });
    view = session.observe();
    if (view.currentFloor > entries.length) entries.push(view.turn);
  }
  return { mode: 'classic', scenario, seed, hero, policy, skipOptionalGear, status: view.status,
    floor: view.currentFloor, turns: view.turn, ...durations([...entries, view.turn]),
    weapon: view.player.equippedWeapon?.name, armor: view.player.equippedArmor?.name };
}

for (const seed of ['audit-0', 'audit-1', 'audit-22']) {
  for (const hero of ['warrior', 'ranger', 'paladin']) {
    for (const variant of [undefined, 'incidental', 'initial'] as const) {
      console.log(JSON.stringify({ version: ENGINE_VERSION, ...adventure(seed, hero, variant) }));
    }
    for (const skip of [false, true]) {
      console.log(JSON.stringify({ version: ENGINE_VERSION, ...classic(seed, hero, skip) }));
    }
  }
}
