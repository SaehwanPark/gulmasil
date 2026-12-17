import type { View } from './crypt.ts';

type Posture = View['visibleEnemies'][number]['wyvern'];
type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit?: boolean, local?: boolean) => void;

/** 흉곽 중심 로컬 +Z가 정면이다. 날개를 접어도 피격 부위인 목과 꼬리는 몸통 밖에 남는다. */
export function wyvern(box: Box, posture: Posture, lift: number, now: number, reduced: boolean) {
  const phase = posture?.phase;
  const t = posture?.progress ?? 0;
  const hot = phase === 'rise' || phase === 'glide';
  const rest = phase === 'rest';
  const open = Math.min(1, lift / 1.7);
  const beat = reduced ? 0 : Math.sin(now / 145) * open * (phase === 'glide' ? .1 : .38);
  const jaw = phase === 'bite' ? .07 + .25 * t : hot ? .21 : phase === 'land' ? .36 * (1 - t) : .03;
  const dark = 0x382538, scale = 0x942e31, copper = 0xd66330, horn = 0xffd38c;
  const ember = hot ? 0xffeb86 : phase === 'bite' ? 0xff2e12 : 0xff8f27;
  function part(x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) {
    box(x, y, z, w, h, d, color, lit, true);
  }
  // 뒷다리 두 개와 앞날개 한 쌍. 가슴과 목 아래의 밝은 비늘은 공중 조준점이다.
  part(0, .98, -.09, 1.24, .93, 1.39, dark);
  part(0, 1.21, -.08, 1.29, .64, 1.25, scale);
  part(0, .78, .14, .88, .58, 1.19, copper);
  for (let i = 0; i < 3; i++) {
    part(0, .81 + i * .22, .56 + i * .2, .73 - .08 * i, .32, .52, i === 2 ? copper : 0xf39f4c);
    part(0, 1.14 + i * .19, .52 + i * .19, .86 - i * .1, .56, .52, scale);
  }
  for (let i = 0; i < 6; i++) {
    const reach = i * .23;
    const y = .98 - i * .105;
    part(0, y, -.61 - reach, .79 - .11 * i, .66 - .077 * i, .4, i % 2 ? dark : scale);
    part(0, y + .38 - .04 * i, -.65 - reach, .12, .21, .17, copper);
  }
  for (let i = 0; i < 4; i++) part(0, 1.59, .37 - i * .28, .16, .32, .24, copper);
  // 납작한 주둥이와 두 줄의 이빨 사이가 이륙 때 밝아지고 물기 전에 벌어진다.
  part(0, 1.67, 1.32, .82, .55, .68, dark);
  part(0, 1.72, 1.57, .64, .32, .67, scale);
  part(0, 1.49 - jaw, 1.59, .56, .14, .54, copper);
  part(0, 1.53 - jaw / 2, 1.58, .46, .07 + jaw, .42, ember, true);
  for (const side of [-1, 1]) {
    part(side * .31, 1.83, 1.43, .26, .16, .55, copper);
    part(side * .35, 1.71, 1.52, .15, .075, .38, ember, true);
    part(side * .19, 1.78, 1.89, .09, .085, .08, dark);
    part(side * .31, 1.95, 1.14, .18, .33, .21, horn);
    part(side * .38, 2.09, 1.02, .13, .16, .24, horn);
    for (const z of [1.54, 1.74]) part(side * .254, 1.53, z, .065, .18, .083, horn);
    for (let i = 0; i < 3; i++) part(side * (.39 - i * .035), .86 + i * .19, .75 + i * .18, .084, .096, .16, ember, hot);
    const tuck = open * .34;
    part(side * .52, .63, -.24, .42, .69, .64, scale);
    part(side * .53, .33 + tuck / 2, -.23, .26, .55 - tuck, .28, dark);
    part(side * .53, .12 + tuck, -.11, .33, .22, .48, scale);
    for (const toe of [-.08, .08]) part(side * .53 + toe, .07 + tuck, .14, .084, .13, .2, horn);
    // 날개뼈가 어깨에서 바깥으로 펴지며 막은 몸통 뒤로 접힌다.
    for (let i = 0; i < 7; i++) {
      const f = i / 6;
      const x = .61 + f * (.28 + 1.9 * open);
      const z = .28 - f * (1.47 - .96 * open);
      const y = 1.35 + Math.sin(f * Math.PI) * .39 + f * (open * .76 + beat - (rest ? .53 : .27));
      const w = .21 + .18 * open;
      const depth = (.23 + open * 1.08) * (1 - f * .6);
      part(side * x, y, z, w, .2, .29, i === 6 ? horn : dark);
      part(side * x, y - .15, z - depth / 2, w, .12 + (1 - open) * .38, depth,
        i % 3 === 0 ? copper : i % 2 ? scale : 0xc44329);
      if (i % 3 === 0) part(side * x, y - .1, z - depth, .12, .13, .23, dark);
    }
  }
}

/** 구슬 모양의 경계, 착지 고리와 잔불은 엔진이 공개한 선분에만 그린다. */
export function breath(box: Box, fire: NonNullable<View['fire']>, now: number, reduced: boolean) {
  const { landing, yaw, radius, live } = fire;
  if (landing) {
    for (let i = 0; i < 20; i++) {
      const angle = Math.PI * i / 10;
      box(landing.x + .92 * Math.cos(angle), .043, landing.y + .92 * Math.sin(angle), .18, .03, .18, 0x7de6ed, true);
    }
  }
  for (const [i, p] of fire.points.entries()) {
    for (const side of [-1, 1]) {
      box(p.x + side * radius * Math.cos(yaw), .04, p.y + side * radius * Math.sin(yaw),
        .16, live ? .11 : .065, .16, live ? 0xff5626 : 0xffc348, true);
    }
    if (!live) {
      if (i % 2 === 0) box(p.x, .046, p.y, .21, .04, .21, 0xff5730, true);
      continue;
    }
    const h = .25 + (reduced ? .05 : .09 * Math.sin(now / 83 + i * 7));
    box(p.x, .055, p.y, .78, .09, .78, 0xdf3313, true);
    box(p.x, h / 2, p.y, .29, h, .3, 0xffb525, true);
  }
}

/** 직격 직후 입에서 보이는 불길로 이어지는 분출. 이미 발사된 피해와 잔불을 구분한다. */
export function jet(box: Box, fire: NonNullable<View['fire']>, enemy: View['visibleEnemies'][number]) {
  const x = enemy.pos.x + Math.sin(fire.yaw) * 1.78;
  const z = enemy.pos.y - Math.cos(fire.yaw) * 1.78;
  const target = fire.points[Math.min(10, fire.points.length - 1)];
  if (!target) return;
  for (let i = 0; i < 16; i++) {
    const t = i / 16, w = .23 + t * .46;
    box(x + (target.x - x) * t, (1.4 + (enemy.lift ?? 0)) * (1 - t), z + (target.y - z) * t,
      w, .38, w, i % 3 === 1 ? 0xff5b11 : 0xffc632, true);
  }
}
