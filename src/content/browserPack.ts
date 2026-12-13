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

/** 브라우저(Vite 번들)용 검증된 기본 콘텐츠 팩을 반환합니다. */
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
