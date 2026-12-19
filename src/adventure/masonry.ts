import type { District } from '../application/fieldShape.ts';

type Palette = { wall: number; floor: number; sill: number; band: number; accent: number };
export const masonry = {
  bridge: { wall: 0x728096, floor: 0x726d64, sill: 0x393948, band: 0x4d3844, accent: 0xb63834 },
  court: { wall: 0x908a86, floor: 0xbcaa92, sill: 0x384755, band: 0x398577, accent: 0xffc358 },
  prison: { wall: 0x596e71, floor: 0x4e5b5e, sill: 0x303a43, band: 0x343541, accent: 0xc98049 },
  market: { wall: 0xb48865, floor: 0x927256, sill: 0x603b30, band: 0x975535, accent: 0xd74c35 },
  mine: { wall: 0x75605b, floor: 0x6a5144, sill: 0x392e34, band: 0x75432a, accent: 0x4fcbcf },
  doors: { wall: 0x786192, floor: 0x635471, sill: 0x3a2b52, band: 0xb98952, accent: 0xffcb76 },
  shrine: { wall: 0xc0ad88, floor: 0xb0926c, sill: 0x70534b, band: 0xbf8740, accent: 0xf5d069 },
  gallery: { wall: 0x484f70, floor: 0x7485a0, sill: 0x20243e, band: 0x677596, accent: 0x538ac4 },
  fort: { wall: 0x8b5c52, floor: 0x785d56, sill: 0x3a2d39, band: 0x483648, accent: 0xffbe6b },
  heart: { wall: 0x523a4a, floor: 0x513941, sill: 0x2e1d2c, band: 0x842f28, accent: 0xea5e31 },
} as const satisfies Record<District, Palette>;

/** 면 중앙에서의 가로 위치, 바닥부터 높이 및 벽에서 돌출한 깊이를 칸 단위로 받는다. */
type Panel = (u: number, h: number, width: number, height: number, depth: number, color: number, lit?: boolean) => void;

/** 벽 기둥 위치에 맞춰 차양을 양쪽으로 내민다. */
function awning(panel: Panel, column: number, detail: number) {
  for (const side of [-1, 1]) {
    const cloth = (Math.floor(column / 2) + (side > 0 ? 1 : 0)) % 2 ? 0xe45532 : 0xffd995;
    // 원경은 한 장의 차양이다. 다가오면 윗단과 아랫단을 펼치며 높이는 그대로 둔다.
    panel(side * .25, 2.2, .5, .55 - .36 * detail, .23, cloth);
    if (detail > 0) {
      panel(side * .25, 2.475 - .095 * detail, .5, .19 * detail, .23 - .12 * detail, cloth);
      panel(side * .25, 1.925 + .095 * detail, .5, .19 * detail, .23 + .12 * detail, cloth);
      panel(side * .25, 1.82, .46, .22 * detail, .35, cloth);
    }
  }
  if (detail && column % 3 === 0) panel(0, .97, .16 * detail, 1.92, .082, 0x653d27);
}

/** 벽면에 창틀과 철창을 겹쳐 깊이를 표시한다. */
function windowBars(panel: Panel, detail: number) {
  panel(0, 1.06, .92, 1.55, .034, 0x27363e);
  if (!detail) return;
  for (const i of [-1, 0, 1]) panel(i * .27, 1.06, .067 * detail, 1.58, .067, 0x789099);
  for (const h of [.37, 1.74]) {
    panel(0, h, .97, .14 * detail, .088, 0x3a393c);
    for (const side of [-1, 1]) panel(side * .34, h, .061 * detail, .061 * detail, .11, 0xd58956);
  }
}

/** 동일한 시드에서는 광석이 벽의 같은 쪽에 드러나게 배치한다. */
function mineral(panel: Panel, seed: number, detail: number) {
  const side = seed % 2 ? 1 : -1;
  for (let i = -1; i <= 1; i++) {
    const x = side * i * .22;
    const y = 1 + i * .13 + (seed % 3) * .083;
    const h = i === 0 ? .55 : i < 0 ? .25 : .31;
    if (detail) panel(x, y, .19 + .08 * detail, h + .12 * detail, .032, 0x352b35);
    panel(x, y, .19, h, .071, 0x158e94);
    panel(x + .035, y + h * .08, .067, h * .71, .086, 0x5bd2c3, true);
    if (detail) panel(x, y + h / 2, .11 * detail, .082 * detail, .073, 0x9decd8, true);
  }
}

/** 아치에 일곱 못과 열쇠구멍을 구분해 봉인 문양을 새긴다. */
function seal(panel: Panel, detail: number) {
  // 아치에 일곱 황동 못을 놓고 열쇠구멍의 색은 중앙 봉인과 구별한다.
  panel(0, 2.13, .81, .91, .05, 0x342252);
  panel(0, 2.65, .53, .14, .05, 0x342252);
  if (detail > 0) for (let i = -3; i <= 3; i++) {
    const a = i * Math.PI / 6;
    panel(Math.sin(a) * .31, 2.25 + Math.cos(a) * .31, .093 * detail, .093 * detail, .069, 0xfcba64, true);
  }
  panel(0, 2.18, .24, .21, .078, 0xdeb2ff, true);
  panel(0, 1.94, .093, .29, .078, 0xdeb2ff, true);
}

/** 벽면 중심에서 여덟 방향으로 햇살을 배치한다. */
function sun(panel: Panel, detail: number) {
  if (detail > 0) for (let i = 0; i < 8; i++) {
    const a = 2 * Math.PI * i / 8;
    panel(Math.sin(a) * .39, 2.21 + Math.cos(a) * .39, (i % 4 ? .12 : .09) * detail, (i % 2 ? .11 : .19) * detail, .064, 0xffce68, true);
  }
  panel(0, 2.21, .57, .4, .067, 0x88512c);
  panel(0, 2.21, .4, .57, .067, 0x88512c);
  panel(0, 2.21, .47, .29, .08, 0xffb638, true);
  panel(0, 2.21, .29, .47, .08, 0xffb638, true);
  panel(0, 2.21, .26, .26, .094, 0xffedab, true);
}

/** 장식은 벽면에 붙인다. 색만 달라지는 횃불과 달리 형태로도 전장을 구별할 수 있다. */
export function relief(panel: Panel, field: District, column: number, seed: number, lamp: boolean, end: boolean, detail: number) {
  const { accent, sill, band } = masonry[field];
  if (field === 'market') return awning(panel, column, detail);
  if (field === 'gallery') {
    // 독립 기둥과 긴 벽의 네 칸 간격에만 수직선을 남긴다.
    if (!end && column % 4 !== 0) return;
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
      if (detail) for (const h of [.25, 2.1]) panel(.33, h, .28, .13 * detail, .125, 0x44353a);
    } else if (!lamp && seed % 3) mineral(panel, seed, detail);
    return;
  }
  if (field === 'prison') {
    if (!lamp && column % 3) windowBars(panel, detail);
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
  if (field === 'fort' && end && !lamp) {
    // 두 빗장을 새긴 낮은 방패가 입구 정면의 기둥에도 보인다.
    panel(0, 1.43, .89, .12, .074, 0xffbf6f);
    panel(0, 1.02, .74, .74, .071, 0x411f34);
    panel(0, .57, .5, .18, .071, 0x411f34);
    for (const side of [-1, 1]) {
      panel(side * .15, 1.03, .076, .41, .087, accent);
      panel(side * .15, 1.18, .19, .15, .091, accent);
      panel(side * .21, .89, .14, .062, .09, accent);
    }
    return;
  }
  if (field === 'court' && !end) return;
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
    panel(0, 2.5, .14, .16, .074, accent);
    panel(0, 2.36, .27, .15, .074, accent);
    panel(0, 2.16, .38, .26, .074, accent);
    panel(0, 1.98, .54, .12, .085, accent);
    panel(0, 1.84, .11, .11, .085, 0xffc565, true);
    return;
  }
  if (field === 'doors') seal(panel, detail);
  else sun(panel, detail);
}
