import { expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { replayClock } from '../src/application/clockReplay.ts';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { walking } from '../src/application/fieldPlan.ts';
import { raidInputs } from '../tools/stroll/raid.ts';

const pack = getNodeContentPack();
type Input = Parameters<typeof replayClock>[1][number];

/** 서쪽 외곽과 합류 지점을 지정한다. field-2의 성문 서쪽은 척후가 막으므로 이동 중 공격한다. */
function flank(bridge: boolean, high: number, orc: boolean) {
  const inputs: Input[] = [];
  let at = 0;
  const east = Math.PI / 2;
  /** 방향을 맞추고 거리 단위당 300ms를 배정해 이동과 선택 공격의 시작·종료를 입력열에 붙인다. */
  function walk(yaw: number, distance: number, attack = false) {
    if (!distance) return;
    inputs.push({ command: 'look', at, yaw, pitch: 0 }, { command: 'steer', at, yaw });
    if (attack) inputs.push({ command: 'primary', down: true, at });
    at += distance * 300;
    inputs.push({ command: 'steer', at, yaw: null });
    if (attack) inputs.push({ command: 'primary', down: false, at });
  }
  walk(-east, 15);
  walk(0, 20 - high);
  const guarded = bridge && high === 8;
  walk(east, guarded && orc ? 11 : 10, guarded);
  walk(0, high - (bridge ? 7 : 3));
  walk(east, 5);
  inputs.push({ command: 'submit', at, intent: { kind: 'pickup' } });
  at += 100;
  if (bridge) walk(0, 5);
  else {
    walk(-east, 5);
    walk(Math.PI, 17);
    walk(east, 5);
  }
  inputs.push({ command: 'submit', at, intent: { kind: 'use_exit' } }, { command: 'advance', at: at + 100 });
  return inputs;
}

it.each(['orc', 'goblin_archer', 'fire_elemental'])('%s의 외곽 진입은 두 잠금을 넘지 않고 다른 합류점에서 끝난다',
  /** 영웅과 시드별 외곽 합류 경로로 목표를 챙겨 보스가 남은 채 승리해야 한다. */
  hero => {
    for (const [seed, bridgeY, marketY] of [['field-1', 7, 5], ['field-2', 8, 4]] as const) {
      for (const bridge of [true, false]) {
        const game = createNewRun(seed, pack, undefined, bridge ? 'practice_01' : 'practice_04', hero);
        const state = startAdventure(game, pack);
        const { map } = getCurrentFloorState(state.game);
        if (!map.exitPos) throw new Error('출구 누락');
        if (bridge) expect(walking(map, map.startPos, true).distance(map.exitPos)).toBe(-1);
        else expect(replayClock(state, [{ command: 'submit', at: 0, intent: { kind: 'use_exit' } }], pack).ok).toBe(false);
        const result = replayClock(state, flank(bridge, bridge ? bridgeY : marketY, hero === 'orc'), pack);
        if (!result.ok) throw new Error(seed + ' ' + result.index + ' ' + result.reason);
        expect(result.state.game.status).toBe('victory');
        expect(result.state.game.relicCollected).toBe(true);
        expect(getCurrentFloorState(result.state.game).enemies.filter(
          /** 외곽 통과 후 살아 있는 보스만 센다. */
          e => e.tier === 'boss')).toHaveLength(1);
      }
    }
  });

it.each(['practice_01', 'practice_04'])('%s의 이전 배치와 새 지붕에서 실패 후 걸어 나오는 동선을 보존한다',
  /** 규칙 31의 지도 크기와 지붕에서 철수한 뒤의 위치·장비·물품을 확인한다. */
  id => {
    const game = createNewRun('field-1', pack, undefined, id, 'orc');
    expect(getCurrentFloorState(startAdventure(game, pack, 31).game).map).toMatchObject({ width: 19, height: 23 });
    const start = startAdventure(game, pack);
    const { map, groundItems } = getCurrentFloorState(start.game);
    const prize = groundItems.find(/** 침투 경로의 목표가 될 무기 위치를 찾는다. */ e => e.item.kind === 'weapon');
    if (!prize) throw new Error('무기고 누락');
    const plan = raidInputs(0, map.startPos, prize.pos, id === 'practice_01' ? 'bridge' : 'market');
    const failed = replayClock(start, plan.retreat, pack);
    if (!failed.ok) throw new Error(failed.reason);
    expect(failed.state.game.player.pos).toEqual(map.startPos);
    expect(failed.state.game.player.equippedWeapon).toEqual(game.player.equippedWeapon);
    expect(getCurrentFloorState(failed.state.game).groundItems).toEqual(groundItems);
  });
