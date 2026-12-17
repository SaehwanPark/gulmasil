import { plaza } from '../application/village.ts';
import type { View } from './crypt.ts';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, lit?: boolean) => void;

/** 광장의 간판·화로와 일곱 깃대는 저장하는 물체가 아니라 공개된 시설·관문의 상태를 표시한다. */
export function drawVillage(view: View, box: Box) {
  const wood = 0x654029, gold = 0xffcd76;
  for (const x of [plaza.shop, plaza.forge]) {
    const shop = x === plaza.shop;
    const z = plaza.doorway + .55;
    const accent = shop ? 0x28977d : 0xa83e28;
    for (const side of [-1, 1]) {
      box(x + side * .61, .95, z, .19, 1.9, .2, wood);
      box(x + side * .91, 1.22, z, .18, .3, .19, gold, true);
      box(x + side * .91, 1.4, z, .26, .07, .24, wood);
      box(x + side * 1.57, 1.1, z, .88, .75, .1, wood);
      for (const offset of [-.17, .17]) {
        box(x + side * 1.57 + offset, 1.1, z + .055, .26, .57, .06,
          !shop && view.forgeSpent ? 0x383238 : gold, true);
      }
    }
    box(x, 1.99, z, 1.6, .48, .23, wood);
    for (let i = -4; i <= 4; i++) {
      box(x + i * .49, 2.37, z, .49, .19, .83, shop && i % 2 ? 0xffe4af : accent);
      box(x + i * .49, 2.2, z + .38, .49, .19, .08, shop && i % 2 ? 0xffe4af : accent);
    }
    if (shop) {
      for (const coin of [-.18, .18]) box(x + coin, 1.96, z + .14, .22, .25, .08, gold, true);
    } else {
      box(x, 1.9, z + .14, .07, .31, .08, gold, true);
      box(x, 2.02, z + .14, .4, .13, .08, gold, true);
    }
  }
  const gate = view.visiblePortals.find(/** 봉인 수로 개방 여부를 표시할 관문을 찾는다. */ p => p.requiredSealCount);
  const locked = gate && view.collectedSeals.length < (gate.requiredSealCount ?? 0);
  box(10, 1, 9.56, 1.31, 2, .08, locked ? 0x33252d : 0x182847);
  for (const dx of [-.72, .72]) box(10 + dx, 1, 9.62, .14, 2.1, .16, wood);
  if (locked) {
    for (const dx of [-.36, -.12, .12, .36]) box(10 + dx, 1, 9.66, .09, 2, .1, 0x858798);
  }
  if (!locked) box(10, 1.1, 9.65, .54, 1.45, .05, 0x5ad1ed, true);
  box(10, 2.06, 9.62, 1.6, .22, .32, wood);
  view.visiblePortals.filter(
    /** 깃대로 진행을 알릴 단계별 관문만 고른다. */
    p => p.stage).forEach(
    /** 공개 순서대로 깃대를 세우고 정복한 단계에만 깃발을 단다. */
    (portal, i) => {
      const x = 10 + (i - 3) * .67;
      box(x, 2.62, 9.69, .035, .93, .05, gold);
      box(x, 3.12, 9.69, .09, .09, .09, gold, true);
      if (portal.conquered) {
        box(x + .22, 2.81, 9.7, .43, .59, .05, 0xb02646, true);
        box(x + .22, 2.81, 9.74, .16, .18, .04, gold, true);
      }
    });
}
