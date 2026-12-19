import { core } from '../engine/stature.ts';
import type { View } from './crypt.ts';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit?: boolean, local?: boolean) => void;

/** 흉갑·팔·얼굴은 논리 몸체의 로컬 좌표다. 굽힌 팔은 회복 중에만 내려온다. */
export function armor(box: Box, enemy: Pick<View['visibleEnemies'][number], 'phase' | 'impactAt' | 'strike' | 'recovering'>, now: number, reduced: boolean) {
  const dark = 0x252138, brass = 0xd69b52, plate = 0x51516c;
  const fire = enemy.phase === 3 ? 0x65fff4 : 0xff8434;
  /** 수호자의 장갑 부품과 빛을 몸체 좌표계에 고정한다. */
  function part(x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) {
    box(x, y, z, w, h, d, color, lit, true);
  }
  const wind = enemy.impactAt === undefined ? 0 : Math.max(0, 1 - (enemy.impactAt - now) / 1100);
  part(0, .54, -.04, .39, .39, .29, dark);
  part(0, .79, -.04, .47, .26, .31, plate);
  part(0, .47, -.04, .45, .075, .34, brass);
  part(0, .47, .14, .095, .095, .035, dark);
  part(0, .47, .16, .05, .05, .015, fire, true);
  part(0, 1.08, .094, .31, .31, .31, dark);
  part(0, 1.18, .094, .37, .11, .36, plate);
  part(0, 1.14, .27, .037, .19, .036, brass);
  part(0, 1.205, .27, .153, .045, .046, brass);
  part(0, 1.01, .246, .21, .09, .055, brass);
  for (const x of [-.06, 0, .06]) part(x, .987, .274, .028, .074, .02, dark);
  for (const side of [-1, 1]) {
    part(side * .13, .2, 0, .15, .4, .22, plate);
    part(side * .13, .17, .12, .11, .19, .04, dark);
    part(side * .13, .07, .05, .19, .14, .31, dark);
    part(side * .174, 1.23, .066, .06, .14, .09, brass);
    part(side * .14, 1.048, .237, .043, .14, .043, plate);
    part(side * .135, .56, .117, .11, .04, .04, plate);
    part(side * .158, .287, .122, .104, .041, .042, brass);
    part(side * .081, 1.106, .255, .096, .035, .042, fire, true);
    part(side * .28, .86, -.04, .2, .2, .35, brass);
    part(side * .283, .863, .14, .145, .129, .021, dark);
    part(side * .283, .863, .157, .081, .041, .027, fire, true);
    part(side * .31, .685, 0, .15, .34, .2, dark);
    const raised = enemy.strike ? reduced ? .8 : wind : 0;
    const low = enemy.recovering ? .25 : .47;
    const swing = enemy.strike === 'sweep' && !reduced ? Math.sin(wind * Math.PI) : 0;
    const x = side * (.31 - .22 * swing);
    const y = low + raised * .38;
    part(x, y, .14 + .15 * swing, .17, .26, .22, plate);
    part(x, y - .07, .21 + .15 * swing, .19, .09, .2, enemy.strike ? fire : brass, Boolean(enemy.strike));
    if (enemy.phase < 3) {
      part(side * .105, .745, .14, enemy.phase === 1 ? .21 : .168, .25, .06, dark);
      part(side * .16, .78, .177, .055, .18, .032, brass);
    }
  }
  if (enemy.phase === 3) {
    part(0, core.height, core.forward, core.radius * 1.7, core.radius * 1.7, .09, 0x1da8c1, true);
    part(0, core.height, core.forward + .05, .13, .13, .04, 0xfff8cc, true);
  }
}

/** 먼 윤곽과 가까운 비행 몸체는 같은 날개를 쓴다. */
export function wings(box: Box, time: number, reduced: boolean) {
  const wing = reduced ? 0 : Math.sin(time / 110) * .13;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      box(side * (.31 + i * .12), .88 + i * (.06 + wing), -.1, .15, .37 - i * .08, .09, 0x3a3467, false, true);
      box(side * (.31 + i * .12), 1.06 + i * (.02 + wing), -.1, .15, .06, .09, 0x7ce9fa, true, true);
    }
  }
}

/** 깃 끝과 판막을 독립적으로 접는다. 동작 감소 때도 예고·착지 자세는 정지 형태로 남는다. */
export function wingBody(box: Box, enemy: Pick<View['visibleEnemies'][number], 'form' | 'lift' | 'recovering' | 'warning'>,
  now: number, reduced: boolean, folding: boolean) {
  const bird = enemy.form === 'raven', insect = enemy.form === 'wasp';
  const stone = enemy.form === 'stone';
  const skin = bird ? 0x20203b : insect ? 0xe39c34 : stone ? 0x757d89 : 0x4a506a;
  const trim = bird ? 0x4d518a : insect ? 0x422d39 : stone ? 0x444756 : 0x29283f;
  const glow = bird ? 0x9df8ff : insect ? 0xff5825 : 0xffb657;
  const beat = reduced ? 0 : Math.sin(now / (insect ? 42 : 145));
  const folded = folding || (!insect && (enemy.lift ?? 0) < .12);
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) =>
    box(x, y, z, w, h, d, color, lit, true);
  const shoulder = insect ? .45 : bird ? .61 : .88;
  const face = insect ? .37 : bird ? .74 : 1;
  const tilt = enemy.recovering ? -.12 : 0;
  part(0, shoulder - .1, -.04, .48, insect ? .34 : .5, .52, skin);
  part(0, face + tilt, .19, .38, .32, .36, skin);
  if (bird) {
    part(0, .7 + tilt, .44, .19, .13, .26, 0xc69b52);
    part(0, .645 + tilt, .54, .135, .12, .105, 0xf3bc5b);
    part(0, .4, -.39, .32, .13, .34, trim);
  } else if (insect) {
    for (let i = 0; i < 3; i++) part(0, .32, -.17 - .13 * i, .38 - i * .06, .32 - i * .05, .15, i === 1 ? skin : trim);
    part(0, .19, enemy.warning ? .46 : .25, .07, .085, .4, 0xffde92);
  } else {
    part(0, .8, .18, .5, .23, .19, trim);
    part(0, .92 + tilt, .39, .26, .12, .16, 0x8e91a0);
  }
  for (const side of [-1, 1]) {
    part(side * .115, face + .02 + tilt, .38, .075, .057, .045, glow, true);
    if (!bird && !insect) {
      part(side * .15, 1.18 + tilt, .13, .09, .2, .14, trim);
      part(side * .285, .64 + tilt, .14, .15, .45, .18, skin);
      part(side * .29, .43 + tilt, .21, .17, .13, .23, trim);
    }
    if (!insect) {
      part(side * .14, bird ? .2 : .28, -.02, .145, bird ? .28 : .44, .19, trim);
      part(side * .14, .075, .09, .18, .13, .32, bird ? 0xb9874b : skin);
    }
    for (let i = 0; i < 4; i++) {
      const span = folded ? .26 + i * .03 : .31 + i * (insect ? .11 : .17);
      const y = shoulder + (folded ? .14 - i * .09 : i * (.055 + beat * .095));
      const z = -.12 - i * (folded ? .11 : .055);
      part(side * span, y, z, folded ? .11 : .19, insect ? .055 : .14, .47 - i * .055, insect ? 0xc2ebed : trim);
      if (bird && !folded) part(side * span, y + .045, z + .17, .18, .065, .12, 0x8879bd);
      if (!insect) part(side * span, y - .06, z - .16, .13, .15, .32, i % 2 ? skin : trim);
    }
  }
}
