import type { replayClock } from '../../src/application/clockReplay.ts';

type Input = Parameters<typeof replayClock>[1][number];
const east = Math.PI / 2, south = Math.PI;
const walk = (at: number, yaw: number | null): Input => ({ at, command: 'steer', yaw });
const look = (at: number, yaw: number, pitch = -.11): Input => ({ at, command: 'look', yaw, pitch });
const attack = (at: number, down: boolean): Input => ({ at, command: 'primary', down });
const wait = (at: number): Input => ({ at, command: 'advance' });

/** 입구의 독침벌을 먼저 상대한다. 같은 시각·거리에서 기본 보행의 한 축만 바꾼다. */
export const swordDoor = [
  look(0, 0, .12), attack(0, true), attack(3200, false), walk(3200, east),
  look(4100, south), walk(4100, south), walk(5600, null), look(5600, south, -.09), wait(5700),
];

/** 회피 뒤 회전은 한 번에 최대 45도다. 사격과 주문은 종점에서 두 칸 이상 떨어져 쏜다. */
export function swordTraces(hero: string) {
  const side = [walk(6000, east), walk(6300, null)];
  const turn = [look(6800, 5 * Math.PI / 4), look(7000, 6 * Math.PI / 4), look(7200, 7 * Math.PI / 4)];
  const finish = hero === 'ranger' || hero === 'pyromancer'
    ? [look(7300, Math.atan2(-1, 2)), attack(7350, true), attack(9050, false)]
    : [walk(7200, -Math.PI / 4), walk(7600, null), look(7600, 0), attack(7650, true), attack(hero === 'paladin' ? 9500 : 9100, false)];
  const counter = [...side, ...turn, ...finish, wait(10000)];
  const duels = {
    still: [...swordDoor, wait(7000)],
    retreat: [...swordDoor, walk(6000, 0), walk(6800, null), wait(7000)],
    counter: [...swordDoor, ...counter],
  };
  if (hero !== 'warrior') return duels;
  return {
    ...duels,
    supplies: [...duels.counter, look(10000, south), walk(10000, south), walk(12400, null), look(12800, 0),
      walk(12800, 0), walk(16400, null)],
    // 벌을 먼저 잡는 3.2초를 건너뛰고 나머지는 같은 시점 간격으로 실행한다.
    pursuit: [walk(0, east), look(900, south), walk(900, south), walk(2400, null),
      ...counter.map(input => ({ ...input, at: input.at - 3200 }))],
  };
}
