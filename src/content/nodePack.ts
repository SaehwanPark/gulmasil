import { withStroll } from './strollPack.ts';
import { withAdventureProbe } from './probe.ts';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentPack, type ContentPack } from './schema.ts';

let cachedPack: ContentPack | null = null;

/** CLI·MCP·테스트 프로세스의 첫 조회 때 진단 환경 변수를 반영해 팩을 검증하고 이후 같은 팩을 반환한다. */
export function getNodeContentPack(): ContentPack {
  if (!cachedPack) {
    const base = withStroll(loadNodePack());
    cachedPack = process.env.VITE_GULMASIL_PROBE === '1' ? withAdventureProbe(base) : base;
  }
  return cachedPack;
}

/**
 * 모듈 위치를 기준으로 기본 YAML 파일들을 동기적으로 읽어 공통 검증에 넘긴다.
 * @throws 파일을 읽지 못하거나 콘텐츠 검증에 실패한 경우.
 */
function loadNodePack(): ContentPack {
  const here = dirname(fileURLToPath(import.meta.url));
  const baseDir = resolve(here, '../../content/base');
  return buildContentPack({
    statusesYaml: readFileSync(resolve(baseDir, 'statuses.yaml'), 'utf8'),
    skillsYaml: readFileSync(resolve(baseDir, 'skills.yaml'), 'utf8'),
    enemiesYaml: readFileSync(resolve(baseDir, 'enemies.yaml'), 'utf8'),
    itemsYaml: readFileSync(resolve(baseDir, 'items.yaml'), 'utf8'),
    scenariosYaml: readFileSync(resolve(baseDir, 'scenarios.yaml'), 'utf8'),
    classesYaml: readFileSync(resolve(baseDir, 'classes.yaml'), 'utf8'),
  });
}
