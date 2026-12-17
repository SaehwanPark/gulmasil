import { probeBuild } from '../platform/build.ts';
import { withStroll } from './strollPack.ts';
import { withAdventureProbe } from './probe.ts';
import classesYaml from '../../content/base/classes.yaml?raw';
import enemiesYaml from '../../content/base/enemies.yaml?raw';
import itemsYaml from '../../content/base/items.yaml?raw';
import scenariosYaml from '../../content/base/scenarios.yaml?raw';
import skillsYaml from '../../content/base/skills.yaml?raw';
import statusesYaml from '../../content/base/statuses.yaml?raw';
import { buildContentPack, type ContentPack } from './schema.ts';

let cachedPack: ContentPack | null = null;

/** 번들에 담긴 정의를 최초 조회 때만 검증해 공유한다. 실험 전장은 진단 빌드에만 추가한다. */
export function getBrowserContentPack(): ContentPack {
  if (!cachedPack) {
    const base = withStroll(buildContentPack({
      statusesYaml,
      skillsYaml,
      enemiesYaml,
      itemsYaml,
      scenariosYaml,
      classesYaml,
    }));
    cachedPack = probeBuild ? withAdventureProbe(base) : base;
  }
  return cachedPack;
}
