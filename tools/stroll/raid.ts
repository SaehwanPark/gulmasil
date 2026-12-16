import type { replayClock } from '../../src/application/clockReplay.ts';
import type { Coord } from '../../src/engine/types.ts';

type Input = Parameters<typeof replayClock>[1][number];

/** 보관소 위치를 제공하는 진단이다. 순간 회전으로 조준하되 도약·낙하와 착지는 실제 입력만 사용한다. */
export function raidInputs(start: number, entry: Coord, prize: Coord) {
  const out = Math.sign(prize.x - entry.x) * Math.PI / 2;
  const corner = entry.y - 2;
  const approach = prize.y + 2;
  const distance = Math.abs(prize.x - entry.x);
  const inputs: Input[] = [];
  let at = start;
  function walk(yaw: number, ms: number, jump = false) {
    if (!ms) return;
    inputs.push({ command: 'look', at, yaw, pitch: 0 }, { command: 'steer', at, yaw });
    if (jump) inputs.push({ command: 'jump', at, down: true });
    at += ms;
    inputs.push({ command: 'steer', at, yaw: null });
    if (jump) inputs.push({ command: 'jump', at, down: false });
  }
  walk(0, 600);
  walk(out, 2700);
  walk(0, (corner - approach) * 300);
  walk(out, (distance - 17) * 300);
  const launch = at;
  walk(out, 900, true);
  const second = at;
  walk(out, 1720, true);
  walk(0, 300);
  const edge = at;
  walk(0, 300);
  at += 400;
  const pickup = at;
  walk(out, 600);
  walk(Math.PI, 1200);
  walk(-out, 3000);
  walk(0, 600);
  walk(-out, (distance - 17) * 300);
  walk(Math.PI, (corner - approach) * 300);
  walk(-out, 2700);
  walk(Math.PI, 600);
  return { inputs, launch, second, edge, pickup, end: at };
}
