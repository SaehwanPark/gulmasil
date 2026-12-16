import type { View } from './crypt.ts';

type Block = (x: number, y: number, z: number, width: number, height: number, depth: number, tint: number, lit?: boolean) => void;

/** 종과 북문의 같은 금빛 마름모가 목표 쌍이다. 모델의 높이는 절대 고도로 전달한다. */
export function drawCourt(view: View, block: Block) {
  for (const { kind, x, y: z, level } of view.court ?? []) {
    const stone = 0x64708c, brass = 0xffbb45, copper = 0x3e998b;
    if (kind === 'statue') {
      block(x, level + .08, z, .74, .16, .7, stone);
      block(x, level + .29, z, .36, .33, .35, 0x9597a8);
      block(x, level + .54, z, .28, .2, .3, 0xc2c4cb);
      block(x - .24, level + .34, z, .18, .4, .16, copper);
      continue;
    }
    const span = kind === 'bell' ? .88 : 1.4;
    for (const side of [-1, 1]) {
      const col = x + side * span;
      // 충돌 없는 장식 기둥이 종을 울린 직후 서쪽 퇴로와 추격대를 가리지 않게 한다.
      if (Math.hypot(view.position.x - col, view.position.y - z) < 1.45) continue;
      block(col, level + 1.8, z, .35, 3.6, .58, stone);
      block(col, level + 3.68, z, .52, .28, .75, copper);
      block(col, level + 2.1, z + .31, .1, .56, .06, brass, true);
    }
    block(x, level + 3.5, z, 2 * span, .3, .65, stone);
    if (kind === 'bell') {
      for (let i = 0; i < 4; i++) block(x, level + 3.85 + i * .26, z, 2.8 - .6 * i, .27, 2.2 - .5 * i, copper);
      block(x, level + 3.12, z, .22, .5, .22, 0x795331);
      block(x, level + 2.63, z, .84, .72, .84, brass, true);
      block(x, level + 2.23, z, 1.2, .17, 1.2, 0xe88737, true);
      block(x, level + 2.03, z, .26, .26, .26, brass);
    } else if (!view.relicCollected) {
      for (let i = -3; i <= 3; i++) block(x + i * .36, level + 1.65, z - .5, .14, 3.3, .18, 0x343144);
      block(x, level + 1.4, z - .39, 2.65, .22, .16, copper);
    }
    for (const i of [-1, 0, 1]) block(x, level + 3.53 + i * .16, z + .36, i ? .16 : .48, .16, .08, brass, true);
  }
}
