import type { z } from 'zod';
import { replayClock, type clockInput } from '../src/application/clockReplay.ts';
import { advanceExperimentalClock, observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { groundHeight } from '../src/engine/elevation.ts';
import { createNewRun } from '../src/engine/step.ts';

const pack = getNodeContentPack();
type Input = z.infer<typeof clockInput>;

/** 양옆 계단 위치를 익힌 플레이어. 공개 관찰로만 적과 관문을 고르고 입력을 보존한다. */
export function marchRoute(seed: string, classId: string, first: 'silver' | 'crypt' | 'ruins', north: 'pass' | 'fort',
  policy: 'skip' | 'read' | 'all' = 'skip', rules?: Parameters<typeof startAdventure>[2]) {
  let state = startAdventure(createNewRun(seed, pack, undefined, 'mist_march', classId), pack, rules);
  const inputs: Input[] = [];
  const steps = new Set<string>();
  let repeat = 0, empty = 0, longest = 0, report = '', decision = 0;
  const discoveries: number[] = [];
  const checkpoints: (typeof state)[] = [];
  /** 현재 영지의 시각과 행동 가능 시점까지 담은 공개 응답을 읽는다. */
  const observe = () => observeExperimentalClock(state, pack);
  /** 정해진 경로의 다음 행동을 고를 때 플레이어 관찰만 꺼낸다. */
  const view = () => observe().observation;
  /**
   * 경로가 끊어진 시점의 위치·체력·적과 직전 입력 단서를 오류로 남긴다.
   * @throws Error - 감사 중단 사유와 공개 상황을 JSON으로 함께 기록한다.
   */
  function fail(reason: string): never {
    const v = view();
    throw new Error(JSON.stringify([reason, v.status, v.currentNodeId, v.player.pos, v.player.hp,
      v.visibleEnemies.map(/** 실패 당시 보이던 적의 이름·체력·좌표를 묶는다. */ e => [e.name, e.hp, e.pos]), inputs.at(-2)]));
  }
  /** 한 입력을 적용해 실제 도달 시각과 함께 남기고 예산 초과나 판정 실패 시 경로 감사를 중단한다. */
  function run(input: Input) {
    if (inputs.length > 3200) fail('budget');
    const result = input.command === 'advance' ? advanceExperimentalClock(state, input.at, pack)
      : replayClock(state, [input], pack);
    if (!result.ok) fail(result.reason + JSON.stringify(input));
    inputs.push({ ...input, at: result.state.timeMs });
    state = result.state;
  }
  /** 행동 후 보상과 정지를 처리하고 다음 조작 시점까지 진행한 뒤 재방문과 발견 간격을 기록한다. */
  function submit(intent?: ClockIntent) {
    if (intent) run({ command: 'submit', intent, at: state.timeMs });
    else run({ command: 'advance', at: state.timeMs + 100 });
    while (view().status === 'playing') {
      const obs = observe();
      if (obs.observation.pendingBossReward) run({ command: 'claim', at: obs.timeMs, index: 0 });
      else if (obs.observation.lootChoice) run({ command: 'loot', at: obs.timeMs });
      else if (obs.paused) run({ command: 'resume', at: obs.timeMs });
      else if (obs.playerReadyAt > obs.timeMs) run({ command: 'advance', at: obs.playerReadyAt });
      else if (obs.observation.player.statuses.some(
        /** 기절로 행동할 수 없으면 100ms씩 더 진행한다. */
        s => s.statusId === 'stunned')) {
        run({ command: 'advance', at: obs.timeMs + 100 });
      } else break;
    }
    const current = view();
    if (intent?.kind === 'move') {
      const key = JSON.stringify([current.currentNodeId, current.player.pos]);
      if (steps.has(key)) repeat++;
      steps.add(key);
      if (current.visibleEnemies.length || current.encounterHere || current.itemsHere.length || current.portalHere) empty = 0;
      else longest = Math.max(longest, ++empty);
    } else empty = 0;
    if (intent?.kind === 'portal' || intent?.kind === 'field' && intent.action.type === 'interact') discoveries.push(state.timeMs);
    if (current.status === 'defeat') fail('defeat');
  }
  /** 회복과 교전을 우선하며 지정된 경유점까지 가로축부터 맞춘다. */
  function go(x: number, y: number) {
    let approach = false, waits = 0;
    for (;;) {
      const v = view();
      const p = v.player.pos;
      const northGate = v.rules >= 72 && (v.currentNodeId === 'castle' || v.currentNodeId === 'fort');
      const target = v.visibleEnemies.find(/** 현재 닿는 적 중 공개 목록의 첫 대상을 고른다. */ e => v.meleeTargets.includes(e.id));
      const foe = target ?? v.visibleEnemies.find(/** 근접 상대가 없을 때 원거리에서 상대할 보스를 찾는다. */ e => e.isBoss);
      const pitch = v.rules >= 72 && foe && v.currentNodeId === 'pass' ?
        Math.atan2(groundHeight(v.ground, foe.pos) - groundHeight(v.ground, v.position),
          Math.hypot(foe.pos.x - v.position.x, foe.pos.y - v.position.y)) : undefined;
      const potion = v.inventory.find(/** 체력 12 이하에서 먼저 쓸 회복 물약을 찾는다. */ item => item.defId === 'healing_potion');
      if (v.player.hp <= 12 && potion) {
        submit({ kind: 'field', action: { type: 'use_item', itemId: potion.id } });
      } else if (foe && p.x === 10 && v.wielded === 'bow') {
        submit({ kind: 'aim', attack: 'shoot', pitch, yaw: Math.atan2(foe.pos.x - v.position.x, v.position.y - foe.pos.y) });
      } else if (foe && p.x === 10 && v.wielded === 'spell' && v.player.mana >= 4 && !v.player.cooldowns.firebolt &&
        Math.hypot(foe.pos.x - p.x, foe.pos.y - p.y) <= 5) {
        submit({ kind: 'aim', attack: 'skill', skillId: 'firebolt', pitch, yaw: Math.atan2(foe.pos.x - v.position.x, v.position.y - foe.pos.y) });
      } else if (v.rules >= 71 && v.currentNodeId === 'castle' && target?.isBoss &&
        v.wielded === 'spell' && p.x === 10 && p.y < 12 && v.player.mana >= 4 && v.player.cooldowns.firebolt) {
        // 지팡이를 휘두르는 대신 다음 화염 탄환을 준비하며 중앙의 평지에서 한 걸음 물러난다.
        submit({ kind: 'move', dir: 's' });
      } else if (target) {
        submit({ kind: 'aim', attack: 'melee', yaw: Math.atan2(target.pos.x - v.position.x, v.position.y - target.pos.y) });
      } else if (v.rules >= 72 && p.y === 2 && y === 2 && v.visibleEnemies.some(
        e => e.form === 'winged' && Math.round(e.pos.y) === 2 && Math.round(e.pos.x) === p.x + Math.sign(x - p.x))) {
        // 봉화굴과 산길 사이의 북쪽 난간으로 비켜 간다.
        submit({ kind: 'move', dir: 'n' });
      } else if (p.x === x && p.y > y && v.visibleEnemies.some(
        e => e.form === 'winged' && Math.round(e.pos.x) === x && Math.round(e.pos.y) === p.y - 1)) {
        // 공중의 가고일 아래는 걸을 수 없다. 착지를 기다리며 윤곽과 겹치지 않는 옆 칸으로 비킨다.
        submit({ kind: 'move', dir: 'w' });
      } else if (p.x === x - 1 && p.y > y && v.visibleEnemies.some(
        e => e.form === 'winged' && Math.round(e.pos.x) === x && Math.round(e.pos.y) <= p.y)) {
        submit({ kind: 'move', dir: 'n' });
      } else if (northGate && foe?.isBoss && foe.stepProgress &&
        Math.hypot(foe.pos.x - p.x, foe.pos.y - p.y) < 2.5 && waits < 6) {
        // 눈앞의 문지기가 한 걸음을 끝내기 전에 같은 칸으로 진입하지 않는다.
        waits++;
        submit();
      } else if (v.rules >= 71 && x === 10 && y === 9 && (approach || p.x === x && p.y === y) &&
        (v.currentNodeId === 'silver' || northGate) && foe?.isBoss && Math.hypot(p.x - foe.pos.x, p.y - foe.pos.y) <= 3) {
        // 짧은 단검은 대각선에 있는 수호자에게 닿지 않는다. 마주 보이는 쪽으로 한 걸음 더 접근한다.
        approach = true;
        const dx = foe.pos.x - p.x, dy = foe.pos.y - p.y;
        const dir = Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'e' : 'w' : dy > 0 ? 's' : 'n';
        submit({ kind: 'move', dir });
      } else if (p.x !== x) submit({ kind: 'move', dir: p.x < x ? 'e' : 'w' });
      else if (p.y !== y) submit({ kind: 'move', dir: p.y < y ? 's' : 'n' });
      else break;
    }
  }
  /** 진입 방향과 상단 우회 조건에 맞춰 중앙 통로를 가로지른다. */
  function cross(lower = false, upper = false) {
    if (view().rules >= 71 && view().currentNodeId === 'ruins') {
      // 성벽을 따라가면 약탈왕과 서로 엇갈린다. 열린 중앙에서 싸우고 출구 앞 함정은 서쪽으로 돌아간다.
      go(10, 12);
      go(9, 12);
      go(10, 9);
      go(9, 2);
      go(10, 2);
      return;
    }
    if (lower) go(view().player.pos.x > 10 ? 16 : 4, 12);
    go(10, 9);
    if (upper) go(4, 2);
    go(10, 2);
  }
  /**
   * 관문 직전의 복원 지점을 남기고 목적지에 맞는 전환을 검증한다.
   * @throws Error - 출발 관문 또는 실제 도착지가 계획과 다를 때.
   */
  function enter(id: string) {
    const portal = view().portalHere;
    if (!portal || portal.targetNodeId !== id) return fail('누락 ' + id);
    checkpoints.push(state);
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: !portal.bidirectional } });
    if (view().currentNodeId !== id) fail(id);
  }
  /** 조사 칸에서 첫 선택지를 실행하고 중앙 경로로 복귀한다. */
  function investigate() {
    go(9, 19);
    const choice = view().encounterChoicesHere[0];
    if (!choice) return fail('조사 불가');
    submit({ kind: 'field', action: { type: 'interact', choiceId: choice.id } });
    go(10, 19);
  }
  /** 현재 공개된 안전 이동 경로가 있을 때만 지정한 지역으로 귀환한다. */
  function returnTo(id: string) {
    const route = view().campaign?.returns.find(/** 귀환 후보 중 목적 지역이 일치하는 항목을 찾는다. */ r => r.destination === id);
    if (!route) return fail('안전 이동 불가');
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: route.id } });
  }
  /** 정해 둔 우회 지점을 거쳐 남동쪽 출구로 돌아간다. */
  function leave() {
    go(4, 2);
    go(4, 9);
    go(10, 12);
    go(16, 12);
    go(16, 19);
    go(17, 19);
  }
  /** 숲·구릉의 갈림길을 거쳐 각각의 곁가지 지역으로 진입한다. */
  function branch(id: 'forest' | 'hills', side: string) {
    go(id === 'forest' ? 3 : 17, 2);
    enter(id);
    // 수도원에서 안전 귀환을 쓸 전수 경로는 숲의 사수를 지나치지 않고 초소까지 간다.
    if (id === 'forest' && policy === 'all' && view().campaignCombat) {
      go(10, 12);
      go(14, 12);
    }
    cross(false, id === 'hills');
    enter(side);
    investigate();
    go(17, 19);
    enter(id);
    if (policy === 'all') {
      go(3, 2);
      if (id === 'forest') {
        enter('abbey');
        investigate();
        cross(false, true);
      }
      const dungeon = id === 'forest' ? 'crypt' : 'ruins';
      enter(dungeon);
      cross(true, dungeon === 'crypt');
      leave();
      if (id === 'forest') {
        enter('abbey');
        return returnTo('border');
      }
      enter(id);
    }
    if (id === 'hills') {
      go(4, 2);
      go(4, 9);
    }
    go(10, 19);
    go(17, 19);
    enter('border');
  }
  /** 측량도 정보와 조사 방침에 따라 선택 지역을 거쳐 은광으로 복귀한다. */
  function detour() {
    go(17, 19);
    enter('village');
    if (policy === 'all') {
      go(3, 2);
      enter('assay');
      investigate();
      go(17, 19);
      enter('village');
    }
    returnTo('border');
    if (report === 'channel' || policy === 'all') {
      cross();
      branch('forest', 'channel');
    }
    if (policy === 'all') {
      cross();
      branch('hills', 'cache');
    }
    returnTo('village');
    cross(false, true);
    enter('silver');
  }
  /** 첫 봉인과 북부의 지정 경로를 따르며 결정 시각과 측량도에서 읽은 목적지를 남긴다. */
  function travel() {
    cross();
    if (first === 'silver') {
      enter('road');
      cross();
      enter('village');
      cross(false, true);
    } else if (first === 'crypt') {
      go(3, 2);
      enter('forest');
      cross();
      go(3, 2);
      enter('abbey');
      cross(false, true);
    } else {
      go(17, 2);
      enter('hills');
      cross(false, true);
      go(3, 2);
    }
    enter(first);
    decision = state.timeMs;
    if (first === 'silver' && policy !== 'skip') {
      investigate();
      report = view().journal?.find(
        /** 은광에서 얻은 정보가 포함된 첫 일지 항목을 찾는다. */
        f => f.sources.some(
          /** 주민 제보와 은광의 측량도를 출처로 구별한다. */
          s => s.source === '은광의 측량도'))?.destination ?? '';
      if (report === 'channel' || policy === 'all') detour();
    }
    cross(true, first !== 'ruins');
    enter('peaks');
    cross(true);
    if (policy === 'all') {
      go(17, 2);
      enter('beacon');
      investigate();
      go(17, 19);
      enter('peaks');
      go(3, 2);
      enter('pass');
      cross(false, true);
      go(4, 2);
      go(4, 9);
      go(10, 19);
      go(17, 19);
      enter('peaks');
      go(10, 2);
    }
    if (north === 'pass') go(3, 2);
    enter(north);
    cross(north === 'fort', true);
    enter('castle');
    cross(true, true);
    go(10, 1);
    checkpoints.push(state);
    submit({ kind: 'use_exit' });
  }
  try {
    travel();
  } catch (error) {
    // 사망 시 마지막 입력과 실제 정지 시각까지 보존한다. 정책·엔진 오류는 그대로 보고한다.
    if (state.game.status !== 'defeat') throw error;
  }
  return { state, inputs, checkpoints, repeat, longest, report, decision, discoveries };
}
