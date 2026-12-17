import { z } from 'zod';

/** 렌더링, 수평 충돌, 피격 원기둥이 함께 쓰는 지옥 마실의 몸체 배율. */
export const stature = z.enum(['specter', 'shrine', 'gallery', 'heart']);
export type Stature = z.infer<typeof stature>;
export const size = { specter: 1, shrine: 2.7, gallery: 2.6, heart: 5.2 } as const;
export const formSchema = z.enum(['hound', 'weaver', 'beetle']);
export type Form = z.infer<typeof formSchema>;
/** 논리 칸 단위의 지상 피격 원기둥과 공격 시간(ms). */
export const forms = {
  weaver: { radius: .35, height: .56, windup: 950, recovery: 950 },
  beetle: { radius: .39, height: .82, windup: 1100, recovery: 1550 },
  hound: { radius: .32, height: .74, windup: 820, recovery: 1050 },
} as const;
export const core = { height: .75, radius: .14, forward: .24 };
