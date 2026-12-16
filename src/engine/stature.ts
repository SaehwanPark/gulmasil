import { z } from 'zod';

/** 렌더링, 수평 충돌, 피격 원기둥이 함께 쓰는 지옥 마실의 몸체 배율. */
export const stature = z.enum(['specter', 'shrine', 'gallery', 'heart']);
export type Stature = z.infer<typeof stature>;
export const size = { specter: 1, shrine: 2.7, gallery: 2.6, heart: 5.2 } as const;
export const core = { height: .75, radius: .14, forward: .24 };
