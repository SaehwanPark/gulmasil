import type { full } from '../../src/content/stroll.ts';
import type { replayClock } from '../../src/application/clockReplay.ts';
import type { Coord } from '../../src/engine/types.ts';

type Input = Parameters<typeof replayClock>[1][number];

/** 보관소 위치를 제공하는 진단이다. 순간 회전으로 조준하되 도약·낙하와 착지는 실제 입력만 사용한다. */
export function raidInputs(start: number, entry: Coord, prize: Coord, course: typeof full[number]['course'],
  lane: 'south' | 'approach' = 'south') {
  const out = Math.sign(prize.x - entry.x) * Math.PI / 2;
  const distance = Math.abs(prize.x - entry.x);
  // 중정은 석상 남쪽, 회랑 동쪽은 마지막 기둥 뒤로 돈다.
  const pillar = course === 'gallery' && out > 0;
  const corner = course === 'court' ? entry.y - 2 : pillar ? entry.y + 1 : entry.y;
  const turn = course === 'court' ? 9 : pillar ? 6 : 14;
  const approach = prize.y + 2;
  const inputs: Input[] = [];
  let at = start;
  /** 지정한 라디안 방향으로 주어진 밀리초만큼 이동하고 도약한 구간은 끝날 때 점프 입력도 해제한다. */
  function walk(yaw: number, ms: number, jump = false) {
    if (!ms) return;
    inputs.push({ command: 'look', at, yaw, pitch: 0 }, { command: 'steer', at, yaw });
    if (jump) inputs.push({ command: 'jump', at, down: true });
    at += ms;
    inputs.push({ command: 'steer', at, yaw: null });
    if (jump) inputs.push({ command: 'jump', at, down: false });
  }
  walk(pillar ? Math.PI : 0, Math.abs(entry.y - corner) * 300);
  walk(out, turn * 300);
  walk(0, (corner - approach) * 300);
  walk(out, (distance - turn - 8) * 300);
  const launch = at;
  walk(out, 900, true);
  const second = at;
  const release = second + 250;
  // 턱에서 손을 놓으면 첫 단으로 떨어진다. 몸이 멎은 다음 도약 지점까지 걸어 나온다.
  const retreat: Input[] = [...inputs, { command: 'steer', at, yaw: out }, { command: 'jump', at, down: true },
    { command: 'jump', at: release, down: false }, { command: 'steer', at: release, yaw: null },
    { command: 'look', at: release + 600, yaw: -out, pitch: 0 }, { command: 'steer', at: release + 600, yaw: -out }];
  walk(out, 1720, true);
  walk(0, 300);
  const edge = at;
  walk(0, 300);
  at += 400;
  const pickup = at;
  walk(out, 600);
  walk(Math.PI, 1200);
  walk(-out, 3000);
  // 중정 동쪽과 일곱 문 서쪽의 두 칸 폭 회랑은 경비가 들어오는 북쪽 줄을 피한다.
  const store = course === 'doors' && out < 0 && approach === corner;
  const offset = lane === 'south' && (course === 'court' && out > 0 || store) ? 1 : 0;
  walk(0, (2 - offset) * 300);
  const exit = at;
  const back = offset && store ? 5 : turn;
  walk(-out, (distance - back - 8) * 300);
  const steps = corner - approach - offset;
  walk(steps < 0 ? 0 : Math.PI, Math.abs(steps) * 300);
  walk(-out, back * 300);
  walk(pillar ? 0 : Math.PI, Math.abs(entry.y - corner) * 300);
  // 낭떠러지에 등을 돌린 채 뒤로 걸으면 가장자리에서 멈추므로 출발점 쪽을 본다.
  const landed = release + 600 + 1030;
  if (offset) {
    retreat.push({ command: 'look', at: landed, yaw: Math.PI, pitch: 0 },
      { command: 'steer', at: landed, yaw: Math.PI });
  }
  const shift = landed + offset * 300 - exit;
  retreat.push(...inputs.filter(
    /** 기존 동선 중 출구 시각부터의 귀환 입력만 추린다. */
    i => i.at >= exit).map(
    /** 착지와 우회 시간 차이만큼 귀환 명령의 시각을 일괄 이동한다. */
    i => ({ ...i, at: i.at + shift })));
  /** 최초 두 도약과 보상 접근은 그대로 두고 돌아오는 보행 구간만 실측 위치로 보정할 수 있게 나눈다. */
  function home(path: 'inputs' | 'retreat') {
    const at = path === 'inputs' ? pickup + 1800 : release + 600;
    const prefix = (path === 'inputs' ? inputs : retreat).filter(
      /** 경로가 갈라지는 순간부터는 고정 귀환 조향을 버린다. */
      i => i.at < at);
    prefix.push({ command: 'advance', at });
    const sign = Math.sign(out);
    const x = prize.x - sign * 8, y = approach + offset;
    const bend = entry.x + sign * back;
    const stops = [{ x, y: path === 'inputs' ? prize.y + 4 : approach }, { x, y },
      { x: bend, y }, { x: bend, y: corner }, { x: entry.x, y: corner }, entry];
    return { prefix, stops };
  }
  return { inputs, launch, second, edge, pickup, end: at, retreat, home };
}
