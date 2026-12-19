import { Vector3 } from 'three';
import type { District } from '../application/fieldShape.ts';
import { masonry, relief } from './masonry.ts';
import type { BiomeKind, Surface, TileKind } from '../engine/types.ts';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, lit?: boolean) => void;
const faces = [[0, 1], [1, 0], [-1, 0], [0, -1]] as const;

/** 발광부는 원경에도 남긴다. 실제 점광원 후보는 근경에서만 수집한다. */
function lamp(box: Box, x: number, y: number, z: number, dx: number, dz: number,
  fungal: boolean, detailed: boolean, flames: Vector3[]) {
  const a = x + dx * .58, b = z + dz * .58;
  if (detailed) flames.push(new Vector3(a + dx * .17, y + (fungal ? 1.1 : 1.2), b + dz * .17));
  if (fungal) {
    box(a, y + .96, b, .08, .35, .08, 0x87b1ce);
    box(a, y + 1.12, b, .32, .1, .32, 0x51e6ff, true);
    box(a, y + 1.2, b, .24, .085, .24, 0x9954ff, true);
    return;
  }
  if (detailed) {
    box(a - dx * .06, y + .9, b - dz * .06, dx ? .04 : .18, .26, dz ? .04 : .18, 0x433844);
    box(a, y + .83, b, .11, .055, .11, 0xb6783e);
    box(a, y + 1.06, b, .14, .08, .14, 0x382b2a);
    box(a + dz * .056, y + 1.21, b + dx * .056, .035, .085, .035, 0xffb525, true);
  }
  box(a, y + .91, b, .06, .37, .06, 0x4b3022);
  box(a, y + 1.16, b, .1, .15, .1, 0xff8920, true);
  box(a + dx * .025, y + 1.16, b + dz * .025, .077, .112, .077, 0xffef93, true);
  box(a, y + 1.26, b, .052, .095, .052, 0xffec90, true);
}

/** 장례실의 황동 띠와 석관 부조를 공개된 면에만 남긴다. 짙은 기단은 옆 단차의 아래까지 잇는다. */
function monument(box: Box, x: number, z: number, y: number, pier: boolean, detailed: boolean, ceiling: number | null,
  open: (x: number, z: number) => boolean) {
  const stone = pier ? 0x416673 : 0x605866;
  box(x, y - .55, z, 1, 4.9, 1, stone);
  box(x, y + .12, z, 1.08, .24, 1.08, 0x353042);
  box(x, y + 1.81, z, 1.09, .14, 1.09, 0xc1945e);
  box(x, y + 1.96, z, 1.15, .18, 1.15, 0x948880);
  if (pier) {
    const top = ceiling ?? y + 3.48;
    box(x, (top + y + 2) / 2, z, .94, top - y - 2, .94, stone);
    box(x, y + 3.38, z, 1.1, .2, 1.1, 0x98877b);
    box(x, y + 2.18, z, 1.02, .09, 1.02, 0x74e2da, true);
  } else box(x, y + 2.14, z, .94, .18, .94, 0x79727b);
  if (!detailed) return;
  for (const [dx, dz] of faces) {
    if (!open(x + dx, z + dz)) continue;
    const carve = (u: number, h: number, width: number, height: number, depth: number, color: number, lit = false) =>
      box(x + dx * (.5 + depth / 2) + dz * u, y + h, z + dz * (.5 + depth / 2) + dx * u,
        dx ? depth : width, height, dz ? depth : width, color, lit);
    if (pier) {
      for (const side of [-1, 1]) carve(side * .35, 1, .075, 1.43, .04, 0xb7996e);
      carve(0, 1, .13, 1.46, .034, 0x2c4554);
    } else {
      carve(0, 1, .74, 1.31, .028, 0x383549);
      carve(0, .84, .35, .86, .05, 0xada399);
      carve(0, 1.45, .33, .3, .055, 0xc5bcab);
      for (const side of [-1, 1]) {
        carve(side * .092, 1.46, .069, .068, .07, 0x363442);
        carve(side * .21, 1.07, .14, .26, .061, 0xc0a681);
      }
      carve(0, .84, .09, .33, .075, 0x72d3ca, true);
    }
  }
}

/** 묘석은 안쪽의 황동 검과 짧은 비문으로 움직이는 해골 병사와 구별한다. */
function headstone(box: Box, x: number, z: number, y: number, detailed: boolean, seed: number) {
  const stone = 0x65716e + (seed % 4) * 0x050504;
  const cap = 1.63 + .06 * (seed % 3);
  box(x, y - .88, z, 1, 2.16, 1, 0x363544);
  box(x, y + .32, z, 1.05, .24, 1.05, 0x514e55);
  box(x, y + (cap + .4) / 2, z, .94, cap - .4, .94, stone);
  box(x, y + cap, z, .96, .11, .96, 0x8b9089);
  box(x, y + cap + .13, z, .68, .16, .68, stone);
  box(x, y + cap + .25, z, .43, .11, .43, stone);
  if (!detailed) return;
  for (const [dx, dz] of faces) {
    const carve = (side: number, level: number, w: number, h: number, color: number, inset = .49) =>
      box(x + dx * inset + dz * side, y + level, z + dz * inset + dx * side, dx ? .04 : w, h, dz ? .04 : w, color);
    carve(0, 1, .66, 1, 0x393c49);
    carve(0, 1.12, .095, .62, 0xe3c394, .515);
    carve(0, 1.26, .44, .09, 0xe3c394, .515);
    carve(0, .68, .43, .045, 0x8e968c, .515);
    carve(0, .57, .26, .045, 0x8e968c, .515);
    if (seed % 2 === 0) {
      carve(.3, cap - .13, .17, .32, 0x425746, .53);
      carve(.38, cap - .38, .1, .29, 0x344939, .53);
    }
  }
}

/** 암반과 발광 버섯은 모두 고정된 한 칸 엄폐다. 적의 작은 녹색 갓과 구별해 청록색 층을 쌓는다. */
function outcrop(box: Box, x: number, z: number, y: number, cap: boolean, seed: number, detailed: boolean, stone: number) {
  const top = y + 2.1 + .14 * (seed % 4);
  box(x, y - 1.6, z, 1, 4.8, 1, stone);
  if (!cap) {
    const edge = seed % 2 ? .07 : -.07;
    box(x, y + .9, z, 1, 1.28, 1, stone + 0x111016);
    box(x + edge, (top + y + 1.5) / 2, z, .86, top - y - 1.5, .96, stone);
    box(x + edge, top + .1, z - edge, .73, .2, .75, stone + 0x1d1d2a);
    if (detailed) box(x, y + 1.18, z, 1.03, .11, 1.03, stone + 0x262134);
    return;
  }
  box(x, (top + y) / 2, z, .86, top - y, .86, 0x506589);
  box(x, top - .18, z, 1.11, .26, 1.11, 0x8cb6b6);
  box(x, top, z, 1.41, .12, 1.41, 0x60e6dc, true);
  box(x, top + .17, z, 1.24, .23, 1.24, 0x4669ad);
  box(x, top + .36, z, .78, .16, .78, 0x8461b1);
  if (!detailed) return;
  for (const [i, [dx, dz]] of faces.entries()) {
    const h = y + .82 + .22 * ((seed + i) % 4);
    box(x + dx * .45, h, z + dz * .45, .43, .13, .43, 0x5759ad);
    box(x + dx * .45, h - .07, z + dz * .45, .38, .06, .38, 0x79d9ec, true);
    box(x + dx * .45, top + .3, z + dz * .45, .13, .06, .13, 0xba95fc, true);
  }
}

/** 황금 광산의 돌 틈이나 지하 상가의 진열대다. 지붕 아래에도 나무 벽이 있어 통과할 수 없다. */
function depot(box: Box, x: number, z: number, y: number, stall: boolean, seed: number, detailed: boolean) {
  const mineral = 0x4e4547 + (seed % 4) * 0x060605;
  const h = stall ? 2.25 : 2.2 + .11 * (seed % 4);
  box(x, y + (h - 3) / 2, z, 1, h + 3, 1, stall ? 0x653d35 : mineral);
  if (stall) {
    const roof = (x + z) % 2 === 0 ? 0xb2482f : 0xd3a56b;
    box(x, y + 2.16, z, 1.08, .29, 1.15, roof);
    box(x, y + 2.39, z, 1.02, .22, .72, roof);
    box(x, y + 1.95, z, 1.11, .09, 1.16, 0xc68b3f);
    box(x, y + .89, z, 1.12, .16, 1.15, 0xb38654);
  } else {
    box(x, y + h + .08, z, .93, .16, .93, 0x72615b);
    box(x, y + .83, z, 1.02, .07, 1.02, 0xb57a36);
  }
  if (!detailed) return;
  for (const [dx, dz] of faces) {
    const plaque = (at: number, up: number, wide: number, high: number, color: number, bright = false) =>
      box(x + dx * .51 + dz * at, y + up, z + dz * .51 + dx * at, dx ? .04 : wide, high, dz ? .04 : wide, color, bright);
    if (stall) {
      for (const side of [-1, 1]) plaque(side * .4, 1.38, .09, 1.07, 0xbb8860);
      plaque(0, 1.61, .53, .12, 0x342828);
      plaque(0, 1.3, .16, .23, 0xffb84b, true);
      plaque(0, .48, .8, .07, 0x39282a);
    } else {
      for (const i of [-1, 0, 1]) {
        const step = ((seed + 4 + i) % 4) * .16;
        plaque(i * .25, 1.21 + step, .24, .15, 0xe49830, true);
        plaque(i * .25 + .05, 1.32 + step, .11, .09, 0xffd764, true);
      }
    }
  }
}

/** 보물왕의 문장이다. 꼭대기 세 갈래와 금띠는 먼 거리에서도 엄폐 높이를 알린다. */
function crown(box: Box, x: number, z: number, y: number, detailed: boolean) {
  box(x, y - .25, z, 1, 5.2, 1, 0x442d42);
  box(x, y + .19, z, 1.09, .38, 1.09, 0x81502c);
  for (const h of [.36, 1.85, 2.26]) {
    box(x, y + h, z, 1.08, .12, 1.08, 0xe9ad4c);
  }
  for (const [dx, dz] of faces) {
    const band = (u: number, h: number, w: number, length: number, color: number, lit = false) =>
      box(x + dx * .51 + dz * u, y + h, z + dz * .51 + dx * u, dx ? .055 : w, length, dz ? .055 : w, color, lit);
    band(0, 2.53, .23, .57, 0xd68823);
    band(0, 2.83, .17, .11, 0xffcf65, true);
    for (const side of [-1, 1]) band(side * .38, 2.41, .18, .39, 0xc67d2c);
    if (!detailed) continue;
    for (const side of [-1, 1]) band(side * .39, 1.09, .06, 1.34, 0x966539);
    band(0, 1.26, .12, .51, 0xff8f36, true);
    band(0, 1.29, .37, .18, 0xffbf58, true);
    band(0, .83, .28, .065, 0xd69442);
  }
}

/** 성소의 현무암 열주. 큰 붉은 결정과 받침의 실루엣은 먼 거리에서도 남긴다. */
function basalt(box: Box, x: number, z: number, y: number, top: number, detailed: boolean) {
  box(x, y - 1.74, z, 1.1, 4.52, 1.1, 0x3c3142);
  box(x, (y + top) / 2, z, 1, top - y, 1, 0x262132);
  for (const h of [y + .48, y + 2.2, top - .29]) {
    box(x, h, z, 1.09, .15, 1.09, 0x936045);
    box(x, h + .1, z, 1.07, .055, 1.07, 0xfc632e, true);
  }
  for (const [dx, dz] of faces) {
    box(x + dx * .51, y + 1.38, z + dz * .51, .12, .61, .12, 0xff481d, true);
    if (!detailed) continue;
    box(x + dx * .57, y + 1.38, z + dz * .57, .08, .26, .08, 0xffd57e, true);
    for (const side of [-1, 1]) {
      box(x + dx * .5 + dz * side * .32, y + 1.36, z + dz * .5 + dx * side * .32, .085, 1.43, .085, 0x79524b);
    }
  }
}

/** 한 칸짜리 줄기와 높은 가지다. 눈높이의 갈색 부분 전체가 사격을 막는다. */
function pine(box: Box, x: number, z: number, y: number, seed: number, detailed: boolean) {
  const crown = y + 3.3 + (seed % 4) * .35;
  const bark = 0x59392e + (seed % 3) * 0x060300;
  box(x, y - 1.5, z, 1, 4, 1, 0x41352f);
  box(x, (y + crown) / 2, z, 1, crown - y, 1, bark);
  for (const [i, width] of [3.1, 2.4, 1.7, .92].entries()) {
    const h = crown + i * .72;
    box(x, h, z, width, .86, width, 0x1f4a3d + i * 0x070b05);
    if (detailed) {
      const shade = 0x386447 + i * 0x050a06;
      box(x, h + .1, z, width * .6, .92, width + .72, shade);
      box(x, h + .1, z, width + .72, .92, width * .6, shade);
    }
  }
  if (!detailed) return;
  for (const [i, [dx, dz]] of faces.entries()) {
    const h = .5 + ((i + seed) % 3) * .4;
    box(x + dx * .5, y + h, z + dz * .5, dx ? .05 : .23, h * 2, dz ? .05 : .23, bark + 0x1e140d);
    box(x + dx * .49, y + .15, z + dz * .49, dx ? .44 : .68, .3, dz ? .44 : .68, 0x485932);
    box(x + dx * .59, crown - .65, z + dz * .59, dx ? .57 : .21, .23, dz ? .57 : .21, bark);
  }
}

/** 월드 좌표로 그린다. 공개된 각 면을 독립적으로 처리해 다른 면이 드러나도 등불이 옮겨가지 않는다. */
export function drawWall(box: Box, tileAt: (x: number, z: number) => TileKind | undefined,
  biome: BiomeKind, x: number, z: number, surface: Surface | null | undefined,
  seed: number, detailed: boolean, flames: Vector3[], field?: District) {
  const y = surface?.level ?? 0;
  const height = surface ? (surface.ceiling ?? y + 3) - y : 1.8;
  const base = surface ? 4 : 0;
  const fungal = biome === 'fungal_cavern';
  const palette = field && masonry[field];
  const stone = palette?.wall ?? (fungal ? 0x36305a : biome === 'obsidian_sanctum' ? 0x392f37 : 0x746d74);
  if (surface?.cover === 'pine') return pine(box, x, z, y, seed, detailed);
  if (surface?.cover === 'crown') return crown(box, x, z, y, detailed);
  if (surface?.cover === 'ore' || surface?.cover === 'stall') {
    return depot(box, x, z, y, surface.cover === 'stall', seed, detailed);
  }
  if (biome === 'obsidian_sanctum' && surface?.cover === 'pier') {
    return basalt(box, x, z, y, surface.ceiling ?? y + 3.5, detailed);
  }
  if (surface?.cover === 'rock' || surface?.cover === 'cap') {
    return outcrop(box, x, z, y, surface.cover === 'cap', seed, detailed, stone);
  }
  if (surface?.cover === 'grave') return headstone(box, x, z, y, detailed, seed);
  if (surface?.cover) return monument(box, x, z, y, surface.cover === 'pier', detailed, surface.ceiling, (a, b) => {
    const tile = tileAt(a, b);
    return tile !== undefined && tile !== 'wall';
  });
  // 높은 벽의 윗부분과 모서리도 거리와 무관하게 같은 석재로 이어진다.
  box(x, y + (height - base) / 2, z, 1, height + base, 1, stone + 2 * 0x060605);
  // 외곽에 길과 닿는 면이 없는 벽에는 바닥과 띠를 덧대지 않는다.
  /** 조회된 이웃이 벽이 아닌 경우에만 맞닿은 면을 꾸민다. */
  const open = (a: number, b: number) => {
    const tile = tileAt(a, b);
    return tile !== undefined && tile !== 'wall';
  };
  if (field && !faces.some(/** 외곽 벽의 어느 면이라도 장식할지 판별한다. */ ([dx, dz]) => open(x + dx, z + dz))) return;
  box(x, y + .08, z, 1.08, .16, 1.08, palette?.sill ?? 0x48434c);
  box(x, y + 1.54, z, 1.09, .12, 1.09, palette?.band ?? 0x78695b);
  for (const [dx, dz] of faces) {
    if (!open(x + dx, z + dz)) continue;
    const torch = (x + z * 2) % 4 === 0;
    if (torch) lamp(box, x, y, z, dx, dz, fungal, detailed, flames);
    if (!detailed) continue;
    if (field) {
      const end = open(x - dz, z - dx) && open(x + dz, z + dx);
      relief(/** 면의 수평 오프셋을 월드 축에 맞추고 천장을 넘는 부조를 잘라 그린다. */ (u, h, width, length, depth, tint, lit) => {
        // 천장이 낮은 바깥 회랑에서는 위쪽 무늬를 천장에 맞춘다.
        const size = Math.min(length, height - h + length / 2);
        if (size <= 0) return;
        box(x + (dx ? dx * (.5 + depth / 2) : u), y + h + (size - length) / 2,
          z + (dz ? dz * (.5 + depth / 2) : u), dx ? depth : width, size, dz ? depth : width, tint, lit);
      }, field, dx ? z : x, seed, torch, end);
    }
    // 교전 배경은 돌결을 유지하고 눈높이 아래 세 단만 크게 나눈다.
    const rows = field === 'court' || field === 'gallery' ? 3 : 6;
    const course = 1.8 / rows;
    for (let j = 0; j < rows; j++) {
      const split = j % 2 ? .31 : .64;
      for (const side of [-1, 1]) {
        const shade = stone + ((seed + j * 3 + side) % (rows === 3 ? 2 : 5)) * 0x060605;
        const width = side < 0 ? split : 1 - split;
        const offset = side * (1 - width) / 2;
        box(x + (dx ? dx * .5 : offset), y + (j + .5) * course, z + (dz ? dz * .5 : offset),
          dx ? .038 : width - .013, course - .014, dz ? .04 : width - .013, shade);
      }
    }
  }
}
