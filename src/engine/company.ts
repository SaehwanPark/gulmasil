import { z } from 'zod';

/** 전장 한 곳 안에서만 유효한 지휘 범위. 부대 ID와 순찰 원점은 관찰에 포함하지 않는다. */
export const companySchema = z.strictObject({
  band: z.string().min(1).max(48),
  rank: z.enum(['scout', 'soldier', 'shield', 'bow', 'hex', 'captain']),
  home: z.strictObject({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() }),
});
export type Company = z.infer<typeof companySchema>;
