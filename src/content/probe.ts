import { ScenarioDefinitionSchema, type ContentPack } from './schema.ts';

/** 검증용 빌드와 Node 프로세스에서만 선택한다. URL과 저장 내용으로 켤 수 없다. */
export function withAdventureProbe(base: ContentPack): ContentPack {
  const scene = ScenarioDefinitionSchema.parse({
    id: 'adventure_probe', name: '검증용 유물 회수', description: '한 층에서 유물을 회수하고 탈출합니다.',
    classic: false, adventure: true, totalFloors: 1, relicFloor: 1, relicName: '검증용 인장', encounterIds: [],
  });
  if (base.scenarios.has(scene.id)) throw new Error('검증 장면 ID 중복');
  return { ...base, version: base.version + '-probe.1', scenarios: new Map(base.scenarios).set(scene.id, scene) };
}
