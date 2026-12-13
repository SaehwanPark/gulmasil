import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentPack, type ContentPack } from './schema.ts';

let cachedPack: ContentPack | null = null;

/** Node(CLI, MCP, 테스트) 환경에서 content/base/*.yaml을 읽어 검증된 ContentPack을 반환합니다. */
export function getNodeContentPack(): ContentPack {
  if (!cachedPack) cachedPack = loadNodePack(process.env.VITE_MARCH_PREVIEW === '1');
  return cachedPack;
}

/** 검증 팩을 기본 팩 캐시와 분리해 불러온다. */
export function loadNodePack(preview: boolean): ContentPack {
  const here = dirname(fileURLToPath(import.meta.url));
  const baseDir = resolve(here, '../../content/base');
  return buildContentPack({
    statusesYaml: readFileSync(resolve(baseDir, 'statuses.yaml'), 'utf8'),
    skillsYaml: readFileSync(resolve(baseDir, 'skills.yaml'), 'utf8'),
    enemiesYaml: readFileSync(resolve(baseDir, 'enemies.yaml'), 'utf8'),
    itemsYaml: readFileSync(resolve(baseDir, 'items.yaml'), 'utf8'),
    previewYaml: preview
      ? readFileSync(resolve(baseDir, '../preview/march.yaml'), 'utf8') : undefined,
    scenariosYaml: readFileSync(resolve(baseDir, 'scenarios.yaml'), 'utf8'),
    classesYaml: readFileSync(resolve(baseDir, 'classes.yaml'), 'utf8'),
  });
}
