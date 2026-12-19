import { loadBaseRaw } from './nodeRaw.ts';
import { withStroll } from './strollPack.ts';
import { withAdventureProbe } from './probe.ts';
import { buildContentPack, type ContentPack } from './schema.ts';

let cachedPack: ContentPack | null = null;

/** CLI·MCP·테스트 프로세스의 첫 조회 때 진단 환경 변수를 반영해 팩을 검증하고 이후 같은 팩을 반환한다. */
export function getNodeContentPack(): ContentPack {
  if (!cachedPack) {
    const base = withStroll(buildContentPack(loadBaseRaw()));
    cachedPack = process.env.VITE_GULMASIL_PROBE === '1' ? withAdventureProbe(base) : base;
  }
  return cachedPack;
}
