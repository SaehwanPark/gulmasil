import { replayClock } from '../../src/application/clockReplay.ts';
import { observeExperimentalClock, playerCenter, type ExperimentalClockState } from '../../src/application/experimentalClock.ts';
import type { ContentPack } from '../../src/content/schema.ts';
import type { Coord } from '../../src/engine/types.ts';

type Input = Parameters<typeof replayClock>[1][number];

/** 연속 좌표 사이의 거리다. 단위는 칸이다. */
const distance = (a: Coord, b: Coord) => Math.hypot(b.x - a.x, b.y - a.y);
/** 북쪽을 0으로 하는 라디안 방향이다. */
const bearing = (a: Coord, b: Coord) => Math.atan2(b.x - a.x, a.y - b.y);

/** 걸린 뒤에만 공개된 전방 근접 적 중 가장 가까운 대상을 향한다. 동률이면 관찰 순서를 따른다. */
function aim(state: ExperimentalClockState, pack: ContentPack, yaw: number) {
  const v = observeExperimentalClock(state, pack).observation;
  let facing = yaw, nearest = 1.8;
  for (const { pos } of v.visibleEnemies) {
    const gap = distance(v.position, pos);
    const angle = bearing(v.position, pos);
    if (gap >= nearest || Math.cos(angle - yaw) <= .1) continue;
    facing = angle;
    nearest = gap;
  }
  return facing;
}

/**
 * 알려진 귀환 경유점을 따라간다. 밀리초 고정 동선이 경비에 막힌 경우와 구별할 대조군이다.
 * 150ms 이상 멎으면 그 구간 끝까지 공격하며 실제 위치에서 다시 조향한다. 실패해도 시도한 입력을 남긴다.
 * @throws Error - 입력이 거부되면 해당 입력과 이유를 함께 보고한다.
 */
export function follow(start: ExperimentalClockState, pack: ContentPack, stops: readonly Coord[], prefix: Input[] = []) {
  let state = start;
  const inputs: Input[] = [];
  /** 입력 한 묶음을 실제 시계에 적용하고 재생 기록을 보존한다. */
  function send(...commands: Input[]) {
    const result = replayClock(state, commands, pack);
    if (!result.ok) throw new Error(result.reason + ' ' + JSON.stringify(commands[result.index]));
    state = result.state;
    inputs.push(...commands);
  }
  if (prefix.length) send(...prefix);
  for (const stop of stops) {
    const until = state.timeMs + 5000 + Math.round(distance(playerCenter(state), stop) * 300);
    let yaw: number | undefined, facing: number | undefined;
    let firing = false, blocked = 0;
    while (state.timeMs < until && state.game.status === 'playing') {
      const p = playerCenter(state), at = state.timeMs;
      const gap = distance(p, stop);
      if (gap <= .12) break;
      const walk = bearing(p, stop);
      if (yaw === undefined || Math.cos(walk - yaw) < .9995) {
        yaw = walk;
        send({ command: 'steer', at, yaw });
      }
      const look = blocked >= 150 ? aim(state, pack, yaw) : yaw;
      if (facing === undefined || Math.cos(facing - look) < .9999) {
        facing = look;
        send({ command: 'look', at, yaw: look, pitch: 0 });
      }
      if (!firing && blocked >= 150) {
        send({ command: 'primary', at, down: true });
        firing = true;
      }
      const dt = Math.max(50, Math.min(150, Math.round(gap * 6) * 50));
      send({ command: 'advance', at: at + dt });
      if (state.timeMs === at) return { inputs, arrived: false };
      blocked = distance(p, playerCenter(state)) < .12 ? blocked + dt : 0;
    }
    if (state.game.status !== 'playing') return { inputs, arrived: false };
    if (firing) send({ command: 'primary', at: state.timeMs, down: false });
    send({ command: 'steer', at: state.timeMs, yaw: null });
    if (distance(playerCenter(state), stop) > .12) return { inputs, arrived: false };
  }
  return { inputs, arrived: true };
}
