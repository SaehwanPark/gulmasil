import { ScenarioDefinitionSchema, type ContentPack } from './schema.ts';

/** 검증용 빌드와 Node 프로세스에서만 선택한다. URL과 저장 내용으로 켤 수 없다. */
export function withAdventureProbe(base: ContentPack): ContentPack {
  const scene = ScenarioDefinitionSchema.parse({
    id: 'adventure_probe', name: '검증용 유물 회수', description: '한 층에서 유물을 회수하고 탈출합니다.',
    classic: false, adventure: true, totalFloors: 1, relicFloor: 1, relicName: '검증용 인장', encounterIds: [],
  });
  const ledge = ScenarioDefinitionSchema.parse({
    ...scene, id: 'ledge_probe', adventureCourse: 'ledge', name: '검증용 낙하 마당',
    description: '북쪽 마당의 인장을 회수하고 동쪽 계단으로 돌아오세요. 바로 아래에는 가시가 있습니다.',
  });
  const scenarios = new Map(base.scenarios);
  for (const entry of [scene, ledge]) {
    if (scenarios.has(entry.id)) throw new Error('검증 장면 ID 중복');
    scenarios.set(entry.id, entry);
  }
  return { ...base, version: base.version + '-probe.2', scenarios };
}
