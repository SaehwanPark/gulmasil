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

/** 자신이 실제로 읽거나 마지막으로 쓴 원문만 확인 없이 교체한다. 다른 탭의 후속 저장도 보호한다. */
export function allowSave(current: string | null, owned: string | null, warning: string) {
  return current === null || current === owned || window.confirm(warning);
}
