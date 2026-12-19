import type { View } from './crypt.ts';
import { traits } from './threats.ts';

type Block = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, lit?: boolean, local?: boolean) => void;

/** 시야에 들어온 장비의 빛은 두 번째 턱에서도 보이게 한다. 별의 높이는 충돌·가시성 판정에 쓰지 않는다. */
export function prizeLight(box: Block, x: number, level: number, z: number, weapon: boolean) {
  const color = weapon ? 0xffba47 : 0x83e4ff;
  const core = weapon ? 0xfff5c0 : 0xe2fffc;
  for (const side of [-1, 1]) {
    box(x + side * .23, level + .6, z, .026, 1.2, .026, color, true);
    box(x, level + .04, z + side * .23, .48, .025, .03, color, true);
    box(x + side * .23, level + .04, z, .03, .025, .48, color, true);
    for (let i = 0; i < 3; i++) {
      box(x + side * (.19 - .05 * i), level + 1.34 + i * .21, z, .036, .09, .036, color, true);
    }
  }
  box(x, level + 2.04, z, .2, .032, .03, color, true);
  box(x, level + 2.04, z, .03, .032, .2, color, true);
  box(x, level + 2.04, z, .035, .28, .035, color, true);
  box(x, level + 2.04, z, .087, .087, .087, core, true);
}

/** 장식은 모델 기준 좌표이며 실제 위치·점유와 독립이다. */
export function ornaments(box: Block, enemy: View['visibleEnemies'][number], time: number, preparing: boolean) {
  const { eliteTrait: trait, silhouette, phase, regeneration } = enemy;
  const cycle = time / 850;
  if (enemy.rank === 'captain') {
    box(.27, 1, -.18, .045, 1.13, .045, 0xffdb7e, true, true);
    const golden = enemy.tier === 'boss';
    box(.44, 1.44, -.18, .34, .24, .055, golden ? 0xffae24 : 0xe33432, true, true);
    if (golden) box(.42, 1.18, -.18, .3, .16, .055, 0xffae24, true, true);
    box(.44, 1.44, -.14, .07, .13, .025, 0xffefbf, true, true);
    for (const side of [-1, 1]) box(.28 * side, .85, 0, .23, .22, .42, 0xe8ad47, false, true);
  }
  if (enemy.order === '명령 수행') box(0, 1.4, 0, .23, .06, .06, 0xffb831, true, true);
  if (trait) {
    const color = traits[trait].tint;
    for (const side of [-1, 1]) {
      box(side * 0.21, 1.23, 0, 0.065, 0.24, 0.09, 0xac5eff, true, true);
      for (let n = 0; n < 4; n++) {
        const t = (n / 4 + cycle) % 1;
        const x = side * (0.36 + Math.sin(t * 6.28) * 0.04);
        const y = 0.22 + t;
        if (trait === 'regenerating') {
          box(x, y, 0, 0.087, 0.026, 0.03, color, true, true);
          box(x, y, 0, 0.026, 0.087, 0.03, color, true, true);
        } else if (trait === 'berserk') {
          box(x, y, 0, 0.049, 0.08 + 0.09 * Math.abs(Math.sin(n + cycle * 4)), 0.05, color, true, true);
        } else if (trait === 'venomous') {
          box(x, 1.45 - y, 0, 0.062, 0.073, 0.062, color, true, true);
          box(x, 1.5 - y, 0, 0.024, 0.048, 0.024, color, true, true);
        } else {
          box(side * 0.37, n * 0.23 + 0.36, 0, 0.11, 0.025, 0.05, color, true, true);
          box(side * 0.42, n * 0.23 + 0.4, 0, 0.025, 0.1, 0.05, color, true, true);
        }
      }
    }
  }
  if (silhouette === 'queen') {
    box(0, 1.15, 0, 0.69, 0.115, 0.63, 0xe874ff, true, true);
    box(0, 1.23, 0, 0.61, 0.13, 0.55, 0x94288b, false, true);
    box(0, 1.31, 0, 0.41, 0.065, 0.38, 0xa83a89, false, true);
    for (const i of [-1, 0, 1]) {
      box(i * 0.19, 1.24, 0.28, 0.074, 0.064, 0.025, 0xffbfdf, true, true);
      if (regeneration === 'active') {
        box(i * 0.26, 0.18 + (cycle + (i + 1) / 3) % 1, 0.21, 0.05, 0.06, 0.05, 0x5effb2, true, true);
      }
    }
  }
  if (silhouette === 'guardian') {
    box(0, 0.68, 0.14, 0.42, 0.33, 0.1, 0x847a66, false, true);
    if (phase >= 2) for (let i = 0; i < 4; i++) {
      box(i % 2 * 0.055, 0.8 - i * 0.08, 0.2, 0.06, 0.09, 0.02, 0xff792e, true, true);
    }
  }
  for (const side of [-1, 1]) {
    if (silhouette === 'overlord') {
      box(side * 0.21, 1.19, 0, 0.08, 0.31, 0.12, 0xe19656, false, true);
      box(side * 0.3, 0.76, 0, 0.15, 0.19, 0.28, 0x82292a, false, true);
    }
    if (enemy.protected) {
      box(side * 0.26, 0.65, 0.24, 0.038, 0.49, 0.03, 0x71ceff, true, true);
      box(side * 0.21, 0.41, 0.24, 0.14, 0.035, 0.03, 0x71ceff, true, true);
    }
    if (preparing) box(side * 0.28, 0.97, 0.14, 0.115, 0.32, 0.13, 0xff5338, true, true);
  }
}

/** 비인간형은 독립된 몸체를 그린다. 직업 장식과 수호자는 공통 몸체를 이어서 그린다. */
export function creature(box: Block, shape: View['visibleEnemies'][number]['silhouette'], thrust = 0, swing = 0, raised = false): boolean {
  /** 생물의 몸체 변환을 공유하는 부품을 필요에 따라 발광시킨다. */
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, glow = false) =>
    box(x, y, z, w, h, d, tint, glow, true);
  /** 얼굴 중심의 좌우에 같은 색으로 빛나는 눈을 배치한다. */
  const eyes = (y: number, z: number, tint: number) => {
    for (const side of [-1, 1]) part(side * 0.09, y, z, 0.07, 0.046, 0.04, tint, true);
  };
  switch (shape) {
    case 'beetle':
      part(0, .41, -.08, .62, .47, .76, 0x3c5264);
      part(0, .62, -.08, .51, .17, .57, 0x627b86);
      part(0, .48, -.46, .39, .29, .1, 0xff8250, true);
      part(0, .7, -.19, .095, .05, .37, 0xe67442);
      part(0, .43, .31, .75, .55, .16, 0x293845);
      part(0, .69, .34, .77, .08, .14, 0xd3ae6a);
      part(0, .54, .41, .08, .4, .11, 0xe5c089);
      for (const side of [-1, 1]) {
        part(.28 * side, .32, .49, .1, .14, .31, 0xb6c7ca);
        part(.19 * side, .45, .41, .12, .06, .055, 0xff9037, true);
        for (let i = 0; i < 3; i++) {
          const z = (i - 1) * .26 + side * (i === 1 ? -1 : 1) * swing * .08;
          part(side * .34, .23, z, .23, .12, .13, 0x647f86);
          part(side * .42, .12, z, .09, .24, .1, 0x2c3644);
        }
      }
      return true;
    case 'spider':
      part(0, .34, -.13, .39, .37, .42, 0x452948);
      part(0, .38, -.18, .42, .1, .12, 0xbd4260);
      part(0, .26, .18, .32, .24, .25, 0x362838);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const step = side * swing * (i % 2 ? 1 : -1);
          const z = i * .16 - .25 + step * .055;
          const lift = raised && i === 3 ? .26 : 0;
          part(side * .26, .28 + lift / 2, z, .23, .07, .07, 0x693957);
          part(side * .38, .14 + lift + step * .05, z, .065, .28, .07, 0x412c46);
        }
        part(side * .07, .16, .32, .04, .13, .05, 0xeedcbb);
      }
      eyes(.3, .31, 0xff5134);
      return true;
    case 'cap':
      part(0, .32, 0, .28, .64, .28, 0xd9d0ae);
      part(0, .68, 0, .76, .16, .72, 0x66307e);
      part(0, .82, 0, .57, .15, .54, 0xa05db2);
      part(0, .93, 0, .32, .09, .34, 0x93ef94, true);
      for (const x of [-.22, .08, .25]) part(x, .7, .36, .08, .07, .04, 0xcbffa7, true);
      eyes(.45, .15, 0x451d48);
      return true;
    case 'ooze':
      part(0, .14, 0, .74, .27, .7, 0x168574);
      part(0, .39, 0, .56, .26, .55, 0x39bd90);
      part(-.06, .56, 0, .33, .09, .38, 0x67ddae);
      part(.18, .45, .28, .08, .06, .03, 0xd4ffe9, true);
      eyes(.33, .28, 0xd7ff93);
      return true;
    case 'beast':
      part(0, .46, 0, .53, .4, .69, 0x513a69);
      part(0, .58, .3, .36, .29, .25, 0x74508d);
      for (const side of [-1, 1]) {
        for (const z of [-.21, .21]) {
          const step = side * Math.sign(z) * swing;
          part(side * .19, .17 + step * .05, z + step * .1, .14, .35, .15, 0x453355);
        }
        part(side * .16, .8, -.14, .22, .3, .32, 0x76c786);
        part(side * .19, .93, -.1, .1, .12, .13, 0xb9fe8b, true);
        part(side * .16, .52, .43, .055, .19, .05, 0xeee6c0);
      }
      eyes(.62, .43, 0xff7459);
      return true;
    case 'spirit':
    case 'flame': {
      const fire = shape === 'flame';
      const tint = fire ? 0xff712e : 0x58b6cd;
      for (let n = 0; n < 6; n++) {
        const w = .13 + Math.sin(n * .5) * .3;
        part(Math.sin(n * 2) * .04, .2 + n * .16, 0, w, .17, w, fire ? 0xc64025 : 0x423865);
      }
      for (const side of [-1, 1]) {
        part(side * .28, .72, 0, .093, .41, .13, tint, true);
        part(side * .13, 1.06, 0, .1, side > 0 ? .38 : .22, .14, tint, true);
      }
      part(0, .67, .21, .13, .18, .05, tint, true);
      eyes(.96, .2, 0xffecae);
      return true;
    }
    case 'archer': {
      const lift = thrust * .15, push = thrust * .27;
      part(.36, .64 + lift, .26 + push, .045, .62, .05, 0xdba75f);
      for (const y of [.29, .99]) part(.36, y + lift, .18 + push, .05, .11, .19, 0xbc763a);
      part(.36, .64 + lift, .09 + push, .017, .68, .017, 0xeed9b4);
      return false;
    }
    case 'mage':
      part(.32, .62, .18, .066, 1.22, .06, 0x936347);
      part(.32, 1.26, .18, .14, .19, .14, 0xbc75ff, true);
      part(0, 1.24, 0, .55, .07, .55, 0x643f88);
      part(0, 1.34, 0, .22, .16, .22, 0x744b92);
      return false;
    case 'shield':
      part(raised ? -.24 : -.18, raised ? .71 : .59, .26, .44, .65, .09, 0x748399);
      part(raised ? -.24 : -.18, raised ? .71 : .59, .32, .13, .57, .045, 0xb8a16a);
      return false;
    case 'queen':
      // 갓 아래의 밝은 주름과 벌어진 균사 뿌리로 멀리서도 윤곽을 구별한다.
      part(0, .94, 0, .32, .37, .31, 0x38254d);
      part(0, .62, 0, .24, .48, .25, 0xa589b5);
      part(0, .53, .13, .09, .25, .03, 0x79e6df, true);
      for (const side of [-1, 1]) {
        part(side * .2, 1.06, 0, .15, .08, .39, 0xcf81f3, true);
        part(side * .19, .77, 0, .24, .11, .32, 0x8943bb);
        part(side * .27, .64, 0, .105, .24, .11, 0xc5a8df);
        part(side * .32, .49, .04, .14, .13, .15, 0x5fbfb1, true);
        for (let i = 0; i < 4; i++) {
          part(side * (.09 + i * .063), .39 - i * .105, 0, .21, .15, .34, 0x683687 + i * 0x0c0910);
          part(side * (.09 + i * .063), .39 - i * .105, .18, .036, .06, .032, 0xd398ff, true);
        }
      }
      eyes(.96, .16, 0x81ffec);
      return true;
    case 'overlord':
      part(0, .7, -.19, .64, .98, .08, 0x6f192b);
      part(0, 1.05, 0, .39, .41, .36, 0x363347);
      part(0, 1.17, .19, .43, .06, .06, 0xc28046);
      part(0, 1.03, .19, .055, .26, .065, 0x986547);
      part(0, .65, 0, .44, .49, .32, 0x494157);
      part(0, .68, .18, .095, .22, .06, 0xff772d, true);
      for (const side of [-1, 1]) {
        part(side * .27, 1.3, 0, .08, .15, .1, 0xffbb54, true);
        part(side * .31, .86, 0, .21, .13, .34, 0xc57a39);
        part(side * .32, .55, 0, .145, .32, .21, 0x692634);
        part(side * .32, .45, .02, .17, .08, .23, 0xff8227, true);
        part(side * .13, .22, side * swing * .07, .18, .45, .24, 0x373349);
        part(side * .13, .09 + side * swing * .05, .035 + side * swing * .14, .21, .18, .32, 0x794344);
        for (let i = 0; i < 3; i++) {
          part(side * (.1 + .032 * i), .56 + i * .107, .17, .15, .055, .05, 0xd99248);
        }
      }
      eyes(1.075, .19, 0xff952f);
      return true;
    case 'soldier':
    case 'guardian':
    case undefined:
      return false;
  }
}

interface IdentifiedPose {
  enemy: View['visibleEnemies'][number];
  swing: number;
  bounce: number;
  thrust: number;
  ranged: boolean;
  detail: number;
}

/** 발바닥을 원점으로 삼는다. 식별 전에는 공통 겉모양만 쓰고 얼굴과 버클, 공격 자세는 남기지 않는다. */
export function humanoid(box: Block, pose?: IdentifiedPose) {
  const { enemy, swing = 0, bounce = 0, thrust = 0, ranged, detail = 0 } = pose ?? {};
  const skin = !enemy || enemy.material === 'organic' ? 0x91a361 : 0xd3c9b4;
  const cloth = enemy?.isBoss ? 0x5a2564 : enemy?.eliteTrait ? 0x8954af : 0x754343;
  const helmet = enemy?.material === 'metal' ? 0x848898 : 0x50444b;
  box(0, 0.63, 0, 0.38, 0.49, 0.27, cloth, false, true);
  box(0, 0.48, 0, 0.4, 0.087, 0.3, 0x372732, false, true);
  if (enemy) box(0, 0.48, 0.15, 0.083 * detail, 0.082 * detail, 0.03, 0xdda345, false, true);
  box(0, 1.04, 0, 0.36, 0.34, 0.36, skin, false, true);
  box(0, 1.19, 0, 0.41, 0.13, 0.4, helmet, false, true);
  box(0, 1.27, 0, 0.29, 0.065, 0.31, helmet, false, true);
  if (enemy) box(0, 0.95, 0.18, 0.19 * detail, 0.045 * detail, 0.02, 0x332334, false, true);
  for (const side of [-1, 1]) {
    const reach = side * swing * 0.15;
    const lift = Math.max(0, side * swing) * 0.12 - bounce * 0.045;
    box(side * 0.11, 0.2 + lift / 2, reach * 0.5, 0.14, 0.4 - lift, 0.17, 0x463941, false, true);
    box(side * 0.11, 0.08 + lift, 0.023 + reach, 0.17, 0.16, 0.23, 0x332631, false, true);
    const extension = side > 0 ? thrust : 0;
    box(side * 0.25, 0.64 + extension * 0.14, 0.03 - reach + extension * 0.17,
      0.11, 0.4 - extension * 0.25, 0.14 + extension * 0.29, skin, false, true);
    if (extension > 0) {
      box(0.25, 0.78, 0.12 + extension * 0.32, 0.15, 0.16, 0.16, skin, false, true);
      if (ranged) box(0.29, 0.78, 0.22 + extension * 0.35, 0.06 * extension, 0.06 * extension, 0.5, 0xffb76a, true, true);
    }
    box(side * 0.25, 0.8, 0, 0.17, 0.16, 0.24, helmet, false, true);
    box(side * 0.085, 1.06, 0.182, 0.12, 0.088, 0.02, 0x291d29, false, true);
    if (!enemy) continue;
    box(side * 0.08, 1.06, 0.2, 0.057 * detail, 0.038 * detail, 0.02, 0xff5432, true, true);
    box(side * 0.065 * detail, 0.95, 0.195, 0.033 * detail, 0.05 * detail, 0.02, 0xffecbd, false, true);
  }
}

/** 대각선 발을 한 쌍으로 움직인다. 동작 감소에서도 머리 높이와 벌어진 턱으로 단계를 읽는다. */
export function hound(box: Block, enemy: View['visibleEnemies'][number] | undefined, reduced: boolean, detail: number) {
  const t = enemy?.stepProgress ?? 1;
  const leap = enemy?.recovering && t < 1;
  const stride = reduced ? 0 : Math.sin(t * 2 * Math.PI);
  const crouch = enemy?.warning ? .15 : enemy?.recovering && !leap ? .085 : 0;
  const back = .4 - crouch * .45;
  const head = .5 - crouch * 1.5 + (leap ? .06 : 0);
  const fur = 0x91472c, mane = 0x4f3032, muzzle = 0xffc586;
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, glow = false) =>
    box(x, y, z, w, h, d, tint, glow, true);
  part(0, back, -.05, .34, .29, .68, fur);
  part(0, back + .02, .16, .4, .36, .24, mane);
  part(0, back + .15, -.09, .21, .055, .46, mane);
  part(0, back, -.45, .095, .13, .23, mane);
  part(0, back + .07, -.58, .085, .11, .13, muzzle);
  part(0, head, .33, .32, .27, .26, fur);
  part(0, head - .035, .5, .19, .11, .2, muzzle);
  part(0, head, .596, .14, .075, .065, 0x281f28);
  part(0, head - (enemy?.warning || leap ? .19 : .12), .49, .16, .055, .19, mane);
  for (const side of [-1, 1]) {
    part(side * .115, head + .155, .27, .085, enemy?.warning ? .07 : .17, .1, mane);
    if (enemy) {
      const eye = enemy.warning ? 1 : detail;
      part(side * .102, head + .045, .465, .064 * eye, .04 * eye, .04, enemy.warning ? 0xff401b : 0xffdc72, true);
      part(side * .075, head - .11, .55, .035 * detail, .07 * detail, .04, 0xffefce);
    }
    for (const end of [-1, 1]) {
      const phase = leap ? end : stride * side * end;
      const z = end * .23 + .1 * phase;
      const paw = .055 + (leap ? .1 : .07 * Math.max(0, phase));
      part(side * .127, back - .09, z - .05 * phase, .13, .22, .15, fur);
      part(side * .127, (back + paw - .11) / 2, z, .085, back - paw - .1, .095, mane);
      part(side * .127, paw, z + .025, .106, .085, .14, muzzle);
    }
  }
}
