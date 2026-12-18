import { longbow } from '../content/masters.ts';
import { exposed, eyeHeight, groundHeight } from '../engine/elevation.ts';
import { forms } from '../engine/stature.ts';
import { getCurrentFloorState } from '../engine/step.ts';
import type { Actor, Coord } from '../engine/types.ts';
import { boltSteps, entry, nextPoint } from './boltPath.ts';
import { clearPath } from './direct.ts';
import type { ExperimentalClockState } from './experimentalClock.ts';
import { bodyRadius, motionMs } from './motion.ts';
import { bearing, sampleMs } from './sentry.ts';

type State = ExperimentalClockState;
type Schedule = State['enemies'][number];

/** 신궁의 활과 표적 눈높이를 잇는 선이 온전히 열려야 조준할 수 있다. 고정 뒤에는 다시 계산하지 않는다. */
function aim(state: State, actor: Actor, player: Coord, range = actor.rangedRange ?? 0) {
  const distance = Math.hypot(player.x - actor.pos.x, player.y - actor.pos.y);
  if (!distance || distance > range + 1e-9) return;
  const { ground, tiles } = getCurrentFloorState(state.game).map;
  const foot = groundHeight(ground, player);
  const lift = (state.air?.foot ?? foot) - foot;
  if (!clearPath(tiles, actor.pos, player) || !exposed(ground, actor.pos, player, eyeHeight, eyeHeight + lift)) return;
  return { yaw: bearing(actor.pos, player), slope: (foot + lift - groundHeight(ground, actor.pos)) / distance };
}

/** 먼저 시위를 당긴다. 다음 차례에도 표적이 보이면 그 순간의 방향과 기울기로 딱 한 발을 예약한다. */
export function prepareLongbow(state: State, actor: Actor, player: Coord, sees: boolean, drawing: boolean) {
  const line = sees && aim(state, actor, player);
  const at = state.timeMs;
  if (!line) return { phase: 'ready', at: at + sampleMs } as const;
  if (!drawing) return { phase: 'ready', drawingBow: true, at: at + longbow.aim } as const;
  const duration = forms.longbow.windup;
  return { phase: 'impact', at: at + duration, windup: { ...line, duration, ranged: true } } as const;
}

/** 이동 한 보폭이라도 가려졌으면 다음 100ms 감시 전에 되돌아와도 조준을 처음부터 시작한다. */
export function breakAim(state: State, player: Coord): State {
  const bow = state.enemies.find(e => e.drawingBow);
  if (!bow) return state;
  const actor = getCurrentFloorState(state.game).enemies.find(e => e.id === bow.id);
  if (!actor || aim(state, actor, player)) return state;
  return { ...state, enemies: state.enemies.map(e => e !== bow ? e :
    { ...e, drawingBow: undefined, at: state.timeMs + sampleMs }) };
}

/** 현재 위치에 서 있을 때 화살이 닿는지만 예고한다. 가린 적의 유무는 예고에 반영하지 않는다. */
function danger(state: State, actor: Actor, player: Coord, shot: NonNullable<Schedule['windup']>) {
  const { map } = getCurrentFloorState(state.game);
  const foot = state.air?.foot ?? groundHeight(map.ground, player);
  const step = motionMs * longbow.speed;
  let point = { pos: actor.pos, height: groundHeight(map.ground, actor.pos) + eyeHeight };
  for (let i = 0; i < boltSteps; i++) {
    const ray = { ...point, yaw: shot.yaw, slope: shot.slope ?? 0 };
    const next = nextPoint(map, ray, step);
    if (!next) break;
    if (entry(ray, player, foot, 1.3, bodyRadius, step) !== Infinity) return true;
    point = next;
  }
  return false;
}

/** 조준·방향 고정 또는 눈에 보이는 장궁 화살 동안만 먼 사격으로 인한 휴식 중단을 적용한다. */
export function engagedByBow(view: {
  bow?: { stage: BowStage } | undefined;
  bolts?: readonly { longbow?: true | undefined }[] | undefined;
}) {
  return Boolean(view.bow && view.bow.stage !== 'reload' || view.bolts?.some(bolt => bolt.longbow));
}

export type BowStage = 'draw' | 'lock' | 'reload';

/** 현재 자세와 여덟 방향만 알린다. 시선 밖으로 돌아서도 열린 사선의 시위 소리는 들린다. */
export function bowSignal(state: State, player: Coord, visible = false):
  { direction: number; stage: BowStage; danger: boolean } | undefined {
  if (state.rules < 55) return;
  const actor = getCurrentFloorState(state.game).enemies.find(e => e.form === 'longbow');
  if (!actor) return;
  const schedule = state.enemies.find(e => e.id === actor.id);
  if (!schedule) return;
  const { drawingBow, windup, recoveryYaw } = schedule;
  const stage = drawingBow ? 'draw' : windup?.ranged ? 'lock' : recoveryYaw !== undefined && visible ? 'reload' : undefined;
  if (!stage || !aim(state, actor, player, boltSteps * motionMs * longbow.speed)) return;
  const direction = (Math.round(bearing(player, actor.pos) * 4 / Math.PI) + 8) % 8;
  return { direction, stage, danger: Boolean(drawingBow || windup?.ranged && danger(state, actor, player, windup)) };
}
