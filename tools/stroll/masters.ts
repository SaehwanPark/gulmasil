import type { replayClock } from '../../src/application/clockReplay.ts';

type Input = Parameters<typeof replayClock>[1][number];
const east = Math.PI / 2, west = -east, south = Math.PI;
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

/** 같은 입구의 날개 가고일을 먼저 잡고 마법사 여섯 칸 앞에서 멈춘다. */
export const mageDoor = [
  look(0, Math.atan2(-1, 4), .19), attack(0, true), attack(4800, false), look(4800, south),
  walk(4800, south), walk(6300, null), look(6300, south, -.035),
];

const standing = { warrior: 10600, ranger: 9330, pyromancer: 8430, rogue: 10230, paladin: 10230 };

/** 제자리는 네 발을 확인하거나 사망하는 시각까지, 반격은 첫 탈진 끝에 대조한다. */
export function mageTraces(hero: keyof typeof standing) {
  const active = [
    walk(6550, east), walk(6850, south), walk(7450, west), walk(8050, south),
    walk(8350, east), walk(8950, south), walk(9250, west), walk(9550, south),
    walk(9850, null), look(9850, south, -.09), attack(9900, true),
    attack(hero === 'rogue' ? 11300 : hero === 'ranger' ? 11800 : 12400, false), wait(12590),
  ];
  const approaches = {
    still: [...mageDoor, wait(standing[hero])],
    retreat: [...mageDoor, walk(6550, west), walk(6850, 0), walk(7750, east), walk(8050, 0),
      walk(8350, east), walk(8650, null), look(9700, south, -.09), walk(9900, west), walk(10200, south),
      attack(12400, true), walk(12900, null), attack(12900, false)],
    cover: [...mageDoor, walk(6550, east), walk(7150, null), look(9650, south, -.09),
      walk(9750, west), walk(10350, south), attack(11650, true), walk(11850, null), attack(12500, false), wait(12590)],
    close: [...mageDoor, ...active],
  };
  if (hero === 'ranger' || hero === 'pyromancer') return {
    ...approaches,
    range: [...mageDoor, attack(6300, true), attack(6400, false),
      walk(6550, east), walk(6850, null), walk(7450, west), walk(8050, null),
      walk(8350, east), walk(8950, null), walk(9250, west), walk(9550, null), look(9700, south, -.035),
      attack(9750, true), attack(hero === 'ranger' ? 11600 : 12300, false), wait(12590)],
  };
  if (hero !== 'warrior') return approaches;
  return {
    ...approaches,
    pursuit: [look(0, south), walk(0, south), walk(1500, null), look(1500, south, -.035),
      ...active.map(input => ({ ...input, at: input.at - 4800 }))],
    supplies: [...approaches.close, walk(12600, south), walk(13500, null), look(13700, 0),
      walk(13700, 0), walk(17600, null)],
  };
}

/** 남쪽으로 급강하한 까마귀부터 상대하고 신궁 열 칸 앞에서 멈춘다. */
export const fortDoor = [
  look(0, south, -.13), attack(1900, true), attack(4500, false), walk(4500, south),
  walk(5700, null), look(5700, south, .055),
];

/** 같은 조준에서 시작한다. 기둥마다 한 발을 유도하고 측면에서는 옆으로 지나친 뒤 45도 돌아선다. */
export function longbowTraces(hero: string) {
  const cross = [...fortDoor, walk(7100, east), walk(7400, null), walk(7750, east), walk(8050, south),
    walk(9250, west), walk(9850, null), look(9850, south, .085)];
  const turn = Math.PI * .75;
  const finish = (at: number) => [attack(at, true), attack(at + (hero === 'rogue' ? 1000 : 1750), false), wait(at + 2050)];
  const runs = {
    still: [...fortDoor, wait(9000)],
    straight: [...fortDoor, walk(5700, south), walk(8400, null), look(8400, south),
      ...finish(8450)],
    cover: [...cross, walk(12200, west), walk(12500, null), walk(12800, west), walk(13100, south),
      walk(14600, east), walk(15200, null), look(15200, south), ...finish(15250)],
    flank: [...fortDoor, walk(5700, east), walk(6900, south), walk(9600, west), look(11100, turn),
      walk(11100, turn), walk(11250, null), ...finish(11300)],
  };
  if (hero === 'ranger' || hero === 'pyromancer') return {
    ...runs, range: [...cross, attack(9900, true), attack(hero === 'ranger' ? 11650 : 12100, false), wait(12500)],
  };
  if (hero !== 'warrior') return runs;
  return {
    ...runs,
    supplies: [...runs.flank, look(13500, 0), walk(13500, east), walk(13700, 0), walk(17700, null)],
    pillar: [...fortDoor, walk(5700, south), walk(6600, east), walk(6900, null), look(6900, south),
      walk(7100, west), walk(7400, 0), walk(8000, east), walk(8300, null), wait(8800)],
    // 까마귀가 뒤따라오는 동안 화살을 먼저 고정하고, 까마귀가 내려앉을 자리를 비운다.
    intercept: [look(0, south, .055), walk(0, south), walk(1200, null), walk(2700, 0),
      walk(3300, null), look(3300, south, .055), wait(4600)],
  };
}
