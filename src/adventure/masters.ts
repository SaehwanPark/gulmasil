import type { BowStage } from '../application/longbow.ts';
import { patterns } from '../application/barrage.ts';
import { cutWidth } from '../application/draw.ts';
import { forms } from '../engine/stature.ts';
import type { Coord } from '../engine/types.ts';
import type { View } from './crypt.ts';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit?: boolean, local?: boolean) => void;
type Enemy = View['visibleEnemies'][number];

/** 한 전장에 한 결투자만 있다. 실제로 관찰한 마지막 출발점부터 지나간 거리만 짧게 남긴다. */
export function bladeTrail() {
  let start: Coord | undefined;
  return (box: Box, view: View, time: number) => {
    const enemy = view.visibleEnemies.find(e => e.form === 'duelist');
    const left = (enemy?.openingUntil ?? time) - time;
    if (!enemy || (!enemy.cut && left < forms.duelist.recovery - 800)) {
      start = undefined;
      return;
    }
    const { pos, cut, facing } = enemy;
    if (facing === undefined) return;
    const dx = Math.sin(facing), dz = -Math.cos(facing);
    const ready = cut && !cut.cutting;
    if (ready) start = pos;
    const length = ready ? cut.length : start ? Math.hypot(pos.x - start.x, pos.y - start.y) : 0;
    const direction = ready ? 1 : -1;
    for (let i = 1; i * .15 <= length; i++) {
      const x = pos.x + dx * i * .15 * direction, z = pos.y + dz * i * .15 * direction;
      if (!view.visible[Math.round(z)]?.[Math.round(x)] || view.tiles[Math.round(z)]?.[Math.round(x)] === 'wall') break;
      if (ready) {
        box(x, .025, z, .09, .045, .09, 0xff8a28, true);
        if (i % 3 === 0) for (const edge of [-cutWidth, cutWidth]) {
          box(x + dz * edge, .025, z - dx * edge, .075, .04, .075, 0xffda82, true);
        }
      } else {
        box(x, .032, z, .1, .055, .1, 0x8aeafa, true);
        if (i % 2) box(x, .55 + i * .009, z, .065, .033, .065, 0xe4fcff, true);
      }
    }
  };
}

/** 먼 윤곽에서도 같은 장궁을 그린다. 고정 중에는 촉이 번뜩이고 재장전 중에는 활을 눕혀 화살통으로 손을 돌린다. */
export function goldstring(box: Box, stage: BowStage | undefined, time: number, reduced: boolean) {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) =>
    box(x, y, z, w, h, d, color, lit, true);
  const locked = stage === 'lock', drawn = locked || stage === 'draw', loading = stage === 'reload';
  const ink = 0x202035, red = 0xc03524, brass = 0xffbb46, pale = 0xffefb0;
  const dip = loading ? .1 : 0;
  for (const s of [-1, 1]) {
    part(s * .128, .23, s * .067, .19, .43, .23, ink);
    part(s * .15, .088, .042 + s * .067, .205, .15, .33, 0x593128);
    part(s * .137, .3, s * .067, .198, .05, .244, brass);
    part(s * .21, .66 - dip, .025, .145, .34, .26, red);
  }
  part(0, .63 - dip / 2, 0, .38, .55 - dip, .335, ink);
  part(0, .445, 0, .439, .085, .37, brass);
  part(0, .856 - dip, 0, .52, .103, .391, red);
  part(0, .98 - dip, 0, .32, .215, .32, 0x95392b);
  part(0, 1.105 - dip, .014, .323, .29, .312, ink);
  for (const side of [-1, 1]) {
    part(side * .072, 1.112 - dip, .177, .065, .04, .04, pale, !loading);
    part(side * .197, 1.098 - dip, .055, .053, .179, .128, brass);
    part(side * .177, .779 - dip, .14, .091, .179, .095, 0x783522);
  }
  part(0, .747 - dip, .181, .123, .123, .049, brass);
  part(0, .747 - dip, .211, .058, .058, .031, red);
  part(0, 1.188 - dip, .01, .42, .07, .372, brass);
  part(0, 1.258 - dip, .01, .24, .086, .22, red);
  part(-.224, .727 - dip, -.176, .193, .525, .22, 0x723921);
  for (let i = 0; i < 3; i++) {
    const x = -.26 - i * .061;
    part(x, 1.046 - dip, -.181, .024, .32, .026, brass);
    part(x, 1.202 - dip - i * .045, -.181, .053, .15, .057, red, true);
  }
  // 좌우 팔과 활시위를 같은 손잡이·당김점에 잇는다.
  const grip = drawn ? .925 : loading ? .555 : .78;
  const spread = drawn ? .29 : .38;
  const string = locked ? -.139 : drawn ? .05 : .236;
  part(spread, grip - .012, .266, .126, .128, .455, 0x864124);
  part(spread, grip, .463, .15, .15, .13, brass);
  part(loading ? -.307 : -.205, loading ? 1.014 : drawn ? .919 : .583, loading ? -.095 : .157, .142, .139, .36, brass);
  if (drawn) part(.038, .937, .219, .47, .11, .114, 0x8d3929);
  const tilt = drawn ? .26 : loading ? 1.36 : .63;
  for (let i = -12; i <= 12; i++) {
    const t = i / 12, reach = Math.abs(t);
    const x = spread + .81 * t * Math.sin(tilt);
    const y = grip + .81 * t * Math.cos(tilt);
    const tip = reach === 1;
    part(x, y, .49 - .25 * t * t, .075, .084, .075, tip ? pale : brass, drawn || tip);
    part(x + Math.max(0, 1 - reach) * (drawn ? -.213 : 0), y, string + reach * (.24 - string),
      .032, .071, .038, pale, drawn);
  }
  if (!drawn) return;
  const glint = locked ? reduced ? .35 : .35 + .046 * Math.sin(time / 70) : .104;
  part(.25, grip, .31, .046, .046, .71, pale, true);
  part(.25, grip, .666, .135, .135, .135, locked ? 0xff6b21 : 0x9b5631, locked);
  part(.25, grip, .741, glint, .047, .043, 0xfffcda, true);
  part(.25, grip, .741, .047, glint, .043, 0xfffcda, true);
}

/** 갑옷 대신 긴 도포와 머리 위의 법구를 그린다. 마지막 발 직후 외곽 고리를 없애고 법구를 바닥에 둔다. */
export function jadeMage(box: Box, enemy: Enemy, time: number, reduced: boolean) {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) =>
    box(x, y, z, w, h, d, color, lit, true);
  const { barrier, recovering } = enemy;
  const jade = 0x0b796f, deep = 0x142e43, gold = 0xffc566, ice = 0x53fff2;
  const bend = recovering ? .19 : 0;
  const lift = barrier ? .24 : 0;
  part(0, .24, 0, .48, .45, .34, deep);
  part(0, .075, 0, .51, .06, .36, gold);
  part(0, .65 - bend / 2, 0, .37, .53 - bend, .29, jade);
  part(0, .54 - bend / 2, 0, .405, .084, .325, gold);
  part(0, .325, .175, .166, .52, .05, jade);
  part(0, .325, .21, .035, .49, .025, gold);
  part(0, .899 - bend, .018, .46, .11, .35, gold);
  part(0, 1.069 - bend, bend / 2, .34, .32, .3, deep);
  part(0, 1.203 - bend, bend / 2, .41, .075, .35, jade);
  part(0, 1.26 - bend, bend / 2, .23, .08, .23, gold);
  part(0, 1.17 - bend, .19 + bend / 2, .07, .12, .042, barrier ? ice : gold, Boolean(barrier));
  for (const s of [-1, 1]) {
    part(s * .069, 1.075 - bend, .16 + bend / 2, .062, .03, .04, recovering ? 0x877e69 : ice, !recovering);
    part(s * .187, 1.025 - bend, .105, .05, .285, .12, jade);
    part(s * .245, .736 - bend + lift * .4, .02, .155, .28, .243, deep);
    part(s * .28, .594 - bend + lift, .14, .165, .26, .223, jade);
    part(s * .28, .624 - bend + lift, .265, .17, .096, .068, gold);
    part(s * .28, .635 - bend + lift, .338, .1, .093, .11, 0xb07b53);
  }
  const drift = reduced ? 0 : .04 * Math.sin(time / 210);
  for (let i = 0; i < patterns.salvo.shots; i++) {
    const x = (i - 1.5) * .233;
    const y = recovering ? .103 : barrier ? 1.66 - Math.abs(x) * .45 + drift : .88 + Math.abs(x);
    const z = recovering ? .29 : barrier ? 0 : -.21;
    const charged = barrier && i < barrier.remaining;
    const color = charged ? barrier.locked && i === barrier.remaining - 1 ? 0xffb228 : ice : 0x625263;
    part(x, y, z, .145, .145, .145, color, Boolean(charged));
    part(x, y, z, .086, .216, .086, charged ? 0xfffee0 : gold, Boolean(charged));
    part(x, y, z, .19, .035, .18, gold);
  }
  if (!barrier) return;
  // 열린 틈으로 시전자와 뒤쪽의 탄을 볼 수 있게 외곽선과 마름모만 그린다.
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, x = Math.cos(a) * .47, z = Math.sin(a) * .47;
    part(x, .126, z, .117, .053, .117, ice, true);
    part(x, 1.322, z, .107, .04, .107, ice, true);
    if (i % 4 !== 2) continue;
    part(x, .714, z, .045, 1.15, .045, 0x22bac4, true);
    part(x, .714, z, .103, .177, .103, barrier.locked ? 0xffb228 : ice, true);
    part(x, .714, z, .155, .076, .155, 0xecfffc, true);
  }
}

/** 발도 전에는 양손이 칼집 입구에 모인다. 납도 중에는 등을 향해도 뽑힌 검과 내려간 어깨가 보인다. */
export function duelist(box: Box, enemy: Enemy, time: number, reduced: boolean) {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit = false) =>
    box(x, y, z, w, h, d, color, lit, true);
  const ink = 0x181829, robe = 0x39476d, plate = 0xe3ecf5, red = 0xdb3826, brass = 0xffb740;
  const low = enemy.cut ? .18 : enemy.recovering ? .105 : 0;
  const front = enemy.cut ? .14 : 0;
  const stride = reduced ? 0 : Math.sin((enemy.stepProgress ?? 0) * Math.PI) * .14;
  const grip = enemy.cut && !enemy.cut.cutting;
  const out = enemy.cut?.cutting || enemy.recovering;
  const drawn = !out ? 0 : reduced || !enemy.openingUntil ? 1 : Math.min(1, (enemy.openingUntil - time) / 1450);
  for (const side of [-1, 1]) {
    const z = side * (stride + low);
    part(side * .12, .22, z, .17, .38, .2, robe);
    part(side * .12, .08, z + .04, .17, .16, .28, ink);
    part(side * .12, .16, z, .18, .04, .21, brass);
    part(side * .118, .42 - low * .4, 0, .22, .26 - low * .45, .34, robe);
    part(side * .12, .31 - low * .2, 0, .23, .044, .345, plate);
    part(side * .225, .79 - low, front, .146, .19, .33, plate);
    part(side * .23, .75 - low, front, .15, .048, .34, ink);
    part(side * .24, .65 - low, front + .065, .12, .22, .18, robe);
  }
  part(0, .706 - low, front, .34, .35, .27, plate);
  part(0, .66 - low, front, .36, .048, .28, robe);
  part(0, .535 - low, 0, .425, .098, .35, red);
  part(.09, .47 - low, -.19, .08, .24, .05, red);
  part(0, .9 - low, front, .36, .095, .31, red);
  part(0, 1.058 - low, front, .29, .29, .285, ink);
  part(0, 1.09 - low, front + .145, .265, .093, .034, 0xe2a569);
  part(0, 1.16 - low, front, .34, .047, .34, plate);
  part(0, 1.24 - low, front - .05, .1, .12, .118, ink);
  part(0, 1.227 - low, front - .05, .11, .036, .126, brass);
  for (const side of [-1, 1]) part(side * .065, 1.086 - low, front + .168, .064, .03, .016, grip ? brass : ink, Boolean(grip));
  const h = .58 - low + (grip ? .14 : 0);
  const hand = .148 - .68 * drawn;
  // 칼집 끝을 바깥으로 내밀어 정면에서도 길이와 방향을 구별한다.
  for (let i = 0; i < 9; i++) {
    part(.253 + .041 * i, h - .022 * i, .18 - .09 * i, .11, .085, .13, i === 8 || i === 5 ? brass : ink);
  }
  part(.253, h, .28, .114, .104, .12, brass);
  part(.25, h, .204, .128, .135, .16, plate);
  part(-.22, h, .22, .136, .126, .244, plate);
  if (grip) part(-.074, h, .32, .28, .123, .135, robe);
  if (out) {
    part((hand - .18) / 2, h, .292, Math.abs(hand + .18) + .12, .108, .108, plate);
    const tip = .253 + Math.max(0, drawn - .75) * .96;
    part((hand + tip) / 2, h, .374, tip - hand, .06, .05, 0x62d8fc, true);
    part((hand + tip) / 2, h + .039, .374, tip - hand, .022, .04, 0xffffff, true);
  }
  part(hand - .144, h, .36, .305, .068, .07, ink);
  part(hand - .305, h, .36, .046, .079, .082, brass);
  part(hand - .09, h, .363, .112, .115, .11, 0xc8926d);
  part(hand, h, .35, .043, .195, .135, brass, Boolean(grip));
  if (grip) {
    part(hand + .055, h, .43, .143, .055, .027, 0xfffaaf, true);
    part(hand, h + .105, .43, .028, .075, .028, 0xfffaaf, true);
  }
}
