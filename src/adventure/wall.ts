import { Vector3 } from 'three';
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

/** 월드 좌표로 그린다. 공개된 각 면을 독립적으로 처리해 다른 면이 드러나도 등불이 옮겨가지 않는다. */
export function drawWall(box: Box, tileAt: (x: number, z: number) => TileKind | undefined,
  biome: BiomeKind, x: number, z: number, surface: Surface | null | undefined,
  seed: number, detailed: boolean, flames: Vector3[]) {
  const y = surface?.level ?? 0;
  const height = surface ? (surface.ceiling ?? y + 3) - y : 1.8;
  const base = surface ? 4 : 0;
  const fungal = biome === 'fungal_cavern';
  const stone = fungal ? 0x36305a : biome === 'obsidian_sanctum' ? 0x392f37 : 0x746d74;
  // 높은 벽의 윗부분과 모서리도 거리와 무관하게 같은 석재로 이어진다.
  box(x, y + (height - base) / 2, z, 1, height + base, 1, stone + 2 * 0x060605);
  box(x, y + .08, z, 1.08, .16, 1.08, 0x48434c);
  box(x, y + 1.54, z, 1.09, .12, 1.09, 0x78695b);
  for (const [dx, dz] of faces) {
    const adjacent = tileAt(x + dx, z + dz);
    if (!adjacent || adjacent === 'wall') continue;
    if ((x + z * 2) % 4 === 0) lamp(box, x, y, z, dx, dz, fungal, detailed, flames);
    if (!detailed) continue;
    for (let j = 0; j < 6; j++) {
      const split = j % 2 ? .31 : .64;
      for (const side of [-1, 1]) {
        const shade = stone + ((seed + j * 3 + side) % 5) * 0x060605;
        const width = side < 0 ? split : 1 - split;
        const offset = side * (1 - width) / 2;
        box(x + (dx ? dx * .5 : offset), y + j * .3 + .15, z + (dz ? dz * .5 : offset),
          dx ? .038 : width - .013, .286, dz ? .04 : width - .013, shade);
      }
    }
  }
}
