import type { District } from '../application/fieldShape.ts';

type Palette = { wall: number; floor: number; sill: number; band: number; accent: number };
export const masonry = {
  bridge: { wall: 0x728096, floor: 0x726d64, sill: 0x393948, band: 0x4d3844, accent: 0xb63834 },
  court: { wall: 0x8792a5, floor: 0x82828a, sill: 0x384755, band: 0x398577, accent: 0xffc358 },
  prison: { wall: 0x596e71, floor: 0x4e5b5e, sill: 0x303a43, band: 0x343541, accent: 0xc98049 },
  market: { wall: 0xb48865, floor: 0x927256, sill: 0x603b30, band: 0x975535, accent: 0xd74c35 },
  mine: { wall: 0x75605b, floor: 0x6a5144, sill: 0x392e34, band: 0x75432a, accent: 0x4fcbcf },
  doors: { wall: 0x786192, floor: 0x635471, sill: 0x3a2b52, band: 0xb98952, accent: 0xffcb76 },
  shrine: { wall: 0xc0ad88, floor: 0xb0926c, sill: 0x70534b, band: 0xbf8740, accent: 0xf5d069 },
  gallery: { wall: 0x50577c, floor: 0x465575, sill: 0x20243e, band: 0x7f94b5, accent: 0x669fdb },
  fort: { wall: 0x8b5c52, floor: 0x785d56, sill: 0x3a2d39, band: 0x483648, accent: 0xffbe6b },
  heart: { wall: 0x523a4a, floor: 0x513941, sill: 0x2e1d2c, band: 0x842f28, accent: 0xea5e31 },
} as const satisfies Record<District, Palette>;

/** 면 중앙에서의 가로 위치, 바닥부터 높이 및 벽에서 돌출한 깊이를 칸 단위로 받는다. */
type Panel = (u: number, h: number, width: number, height: number, depth: number, color: number, lit?: boolean) => void;

function awning(panel: Panel, course: number) {
  for (const side of [-1, 1]) {
    const cloth = (Math.floor(course / 2) + (side > 0 ? 1 : 0)) % 2 ? 0xe45532 : 0xffd995;
    for (let i = 0; i < 3; i++) panel(side * .25, 2.4 - .15 * i, .5, .16, .09 + i * .08, cloth);
    panel(side * .25, 1.96, .45, .16, .25, cloth);
  }
  if (course % 3 === 0) panel(0, .97, .16, 1.92, .082, 0x653d27);
}

function windowBars(panel: Panel) {
  panel(0, 1.06, .92, 1.55, .034, 0x1c232d);
  for (const i of [-1, 0, 1]) panel(i * .27, 1.06, .067, 1.58, .067, 0x789099);
  for (const h of [.37, 1.74]) {
    panel(0, h, .97, .14, .088, 0x3a393c);
    for (const side of [-1, 1]) panel(side * .34, h, .061, .061, .11, 0xd58956);
  }
}

function mineral(panel: Panel, seed: number) {
  const side = seed % 2 ? 1 : -1;
  for (let i = -2; i <= 2; i++) {
    const h = 1 + i * .17 + (seed % 3) * .1;
    panel(side * i * .14, h, .25, .25, .038, 0x34313c);
    panel(side * i * .14, h, .13, i % 2 ? .19 : .12, .055, i % 2 ? 0x327f89 : 0x71d8d8, true);
  }
}

/** 장식은 벽면에 붙인다. 색만 달라지는 횃불과 달리 형태로도 전장을 구별할 수 있다. */
export function relief(panel: Panel, field: District, column: number, seed: number, lamp: boolean, end: boolean) {
  const { accent, sill, band } = masonry[field];
  if (field === 'market') return awning(panel, column);
  if (field === 'gallery') {
    panel(0, 4.35, .65, 7.5, .038, sill);
    panel(0, 4.75, .35, 5.9, .06, 0x384b87);
    panel(0, 4.8, .082, 5.3, .073, accent, true);
    for (const h of [1.91, 7.7]) {
      panel(0, h, .42, .15, .08, band);
      panel(0, h, .13, .36, .087, 0x91bfff);
    }
    return;
  }
  if (field === 'mine') {
    panel(0, 2.34, 1, .28, .13, 0x895937);
    if (column % 4 === 0 || end) {
      panel(.33, 1.14, .24, 2.28, .11, band);
      for (const h of [.25, 2.1]) panel(.33, h, .28, .13, .125, 0x44353a);
    } else if (!lamp && seed % 3) mineral(panel, seed);
    return;
  }
  if (field === 'prison') {
    if (!lamp && column % 3) windowBars(panel);
    else panel(.34, 1.5, .14, 3, .06, sill);
    return;
  }
  if (field === 'heart') {
    if (column % 2) return;
    for (let i = 0; i < 5; i++) {
      panel((i % 3) * .1 - .16, 1.68 + i * .21, .12, .23, .047, i === 2 ? 0xffab50 : accent, true);
    }
    return;
  }
  if (!end && column % 4 !== 1) return;
  if (field === 'bridge' || field === 'fort') {
    const cloth = field === 'fort' ? 0x381f31 : accent;
    panel(0, 2.63, .97, .13, .065, 0xc7925a);
    panel(0, 2.14, .82, .92, .076, cloth);
    panel(0, 1.61, .53, .18, .08, cloth);
    if (field === 'bridge') {
      panel(0, 2.07, .51, .18, .09, 0xf5cf83);
      for (const i of [-1, 0, 1]) panel(i * .19, 2.27, .11, .31, .10, 0xf5cf83);
    } else {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        panel(side * (.12 + .075 * i), 1.89 + .13 * i, .13, .16, .094, accent);
      }
    }
    return;
  }
  if (field === 'court') {
    panel(0, 2.18, .76, 1.12, .053, 0x265a55);
    panel(0, 2.18, .28, .44, .074, accent);
    panel(0, 1.96, .5, .1, .085, accent);
    panel(0, 1.84, .11, .11, .085, 0xf2a13c);
    return;
  }
  // 일곱 문의 일곱 황동 못과 성소의 여덟 갈래 태양 문양.
  const rays = field === 'doors' ? 7 : 8;
  panel(0, 2.13, .86, .92, .047, field === 'doors' ? sill : 0x8e6532);
  for (let i = 0; i < rays; i++) {
    const a = 2 * Math.PI * i / rays;
    panel(Math.sin(a) * .31, 2.13 + Math.cos(a) * .31, .115, .115, .066, accent, true);
  }
  panel(0, 2.13, field === 'doors' ? .1 : .34, .34, .07, field === 'doors' ? 0xab85d6 : accent);
}
