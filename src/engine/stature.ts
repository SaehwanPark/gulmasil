import { z } from 'zod';

/** 렌더링, 수평 충돌, 피격 원기둥이 함께 쓰는 지옥 마실의 몸체 배율. */
export const stature = z.enum(['specter', 'shrine', 'gallery', 'heart']);
export type Stature = z.infer<typeof stature>;
export const size = { specter: 1, shrine: 2.7, gallery: 2.6, heart: 5.2 } as const;
export const formSchema = z.enum(['longbow', 'mage', 'duelist', 'wyvern', 'hound', 'weaver', 'beetle', 'stone', 'winged', 'wasp', 'raven']);
export type Form = z.infer<typeof formSchema>;
/** 논리 칸 단위의 지상 피격 원기둥과 공격 시간(ms). */
export const forms = {
  longbow: { radius: .25, height: 1.3, windup: 600, recovery: 3200 },
  mage: { radius: .25, height: 1.3, windup: 400, recovery: 3000 },
  duelist: { radius: .25, height: 1.3, windup: 800, recovery: 2500 },
  wyvern: { radius: .86, height: 2.1, windup: 950, recovery: 2400 },
  stone: { radius: .32, height: 1.27, windup: 780, recovery: 1150 },
  winged: { radius: .33, height: 1.25, windup: 1250, recovery: 1550 },
  wasp: { radius: .28, height: .7, windup: 850, recovery: 1200 },
  raven: { radius: .32, height: .95, windup: 1350, recovery: 1700 },
  weaver: { radius: .35, height: .56, windup: 950, recovery: 950 },
  beetle: { radius: .39, height: .82, windup: 1100, recovery: 1550 },
  hound: { radius: .32, height: .74, windup: 820, recovery: 1050 },
} as const;
export const core = { height: .75, radius: .14, forward: .24 };

/** 이동과 공격은 별도 축이다. 체공 상한 뒤에는 땅에서 쉬며 다시 날 수 있다. */
const wingSchema = z.strictObject({
  motion: z.enum(['step', 'orbit', 'hover', 'high']),
  attack: z.enum(['claw', 'pair', 'sting', 'dive']),
  lift: z.number().positive().max(5),
  airborneMs: z.int().min(1500).max(8000),
  groundedMs: z.int().min(1000).max(4000),
  range: z.number().min(1).max(7),
});
export type Wing = z.infer<typeof wingSchema>;
const wings: Partial<Record<Form, Wing>> = {
  stone: wingSchema.parse({ motion: 'step', attack: 'claw', lift: .62, airborneMs: 1600, groundedMs: 1200, range: 1.7 }),
  winged: wingSchema.parse({ motion: 'orbit', attack: 'pair', lift: 1.65, airborneMs: 3800, groundedMs: 1600, range: 4 }),
  wasp: wingSchema.parse({ motion: 'hover', attack: 'sting', lift: .92, airborneMs: 5500, groundedMs: 1200, range: 1.8 }),
  raven: wingSchema.parse({ motion: 'high', attack: 'dive', lift: 3.1, airborneMs: 4200, groundedMs: 1700, range: 5 }),
};

/** 기존 망령의 hover·dive 규칙과 별개인 신규 비행형만 조회한다. */
export function wingOf(actor: { form?: Form | undefined }) {
  return actor.form && wings[actor.form];
}
