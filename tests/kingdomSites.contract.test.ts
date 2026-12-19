import { expect, it } from 'vitest';
import { replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock, startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { computeFov, createNewRun, getCurrentFloorState } from '../src/engine/index.ts';
import { visit } from './fixtures/expedition.ts';

const pack = getNodeContentPack();
const initial = startAdventure(createNewRun('audit-0', pack, undefined, 'forgotten_kingdom', 'warrior'), pack, 67);

it.each(['mine', 'crypt'])('%s의 미발견 관문은 보이지 않고 뛰어내려도 다음 길의 봉인은 유지된다', branch => {
  expect(observeExperimentalClock(initial, pack).observation.visiblePortals).toEqual([]);
  const first = 'fk_' + branch + '_1', second = 'fk_' + branch + '_2';
  const { game } = visit(visit(initial, first, pack), second, pack);
  expect(game.floors.map(f => f.nodeId)).toEqual(['fk_entrance', first, second]);
  const floor = getCurrentFloorState(game);
  const gate = floor.portals?.find(p => !p.bidirectional);
  if (!gate) throw new Error('다음 편도 경로 누락');
  // 접근 위치만 지정하고 실제 수비대와 봉인, 점프 판정, 이동 명령을 유지한다.
  const pos = { x: gate.pos.x, y: gate.pos.y + 2 };
  const visible = computeFov(floor.map, pos, game.player.fovRadius);
  const start = createExperimentalClock({ ...game, player: { ...game.player, pos }, visible,
    floors: game.floors.map(f => f === floor ? { ...f, explored: visible } : f) }, 67);
  const jump = replayClock(start, [
    { command: 'steer', at: 0, yaw: 0 }, { command: 'jump', at: 0, down: true },
    { command: 'jump', at: 0, down: false }, { command: 'advance', at: 250 },
  ], pack);
  if (!jump.ok || !jump.state.air) throw new Error('점프 실패');
  const landing = replayClock(jump.state, [{ command: 'steer', at: 600, yaw: null }], pack);
  if (!landing.ok) throw new Error(landing.reason);
  expect(landing.state.air).toBeUndefined();
  expect(observeExperimentalClock(landing.state, pack).observation.portalHere?.id).toBe(gate.id);
  const action = { type: 'travel_portal', portalId: gate.id, confirmOneWay: true } as const;
  expect(replayClock(landing.state, [{ command: 'submit', at: 600, intent: { kind: 'portal', action } }], pack))
    .toMatchObject({ ok: false, reason: 'gate_sealed' });
});
