import { z } from 'zod';

const header = z.object({
  scenarioId: z.string(), classId: z.string(), seed: z.string(), runId: z.string(),
});
const envelope = z.object({ mode: z.literal('adventure'), game: z.string() });

/** 시작 화면의 분류용 일부 필드만 읽는다. 실제 복원은 모드별 전체 검증을 통과해야 한다. */
export function saveInfo(raw: string | null | undefined, mode: 'classic' | 'adventure') {
  if (!raw) return;
  try {
    const data: unknown = JSON.parse(raw);
    const game: unknown = mode === 'adventure' ? JSON.parse(envelope.parse(data).game) : data;
    return header.parse(game);
  } catch { return undefined; }
}
