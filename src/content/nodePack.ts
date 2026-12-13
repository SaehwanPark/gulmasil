import { withStroll } from './strollPack.ts';
import { withAdventureProbe } from './probe.ts';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentPack, type ContentPack } from './schema.ts';

let cachedPack: ContentPack | null = null;

/** Node(CLI, MCP, 테스트) 환경에서 content/base/*.yaml을 읽어 검증된 ContentPack을 반환합니다. */
export function getNodeContentPack(): ContentPack {
  if (!cachedPack) {
    const base = withStroll(loadNodePack());
    cachedPack = process.env.VITE_GULMASIL_PROBE === '1' ? withAdventureProbe(base) : base;
  }
  return cachedPack;
}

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
