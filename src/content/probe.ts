import { courtHeroes } from './heroes.ts';
import { ScenarioDefinitionSchema, SkillDefinitionSchema, type ContentPack } from './schema.ts';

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
  const court = ScenarioDefinitionSchema.parse({
    ...scene, id: 'bell_court', adventureCourse: 'court', name: '02 종탑의 중정 · 탈출 검증',
    description: '동쪽 계단과 서쪽 회랑으로 종탑을 찾아 종을 울리고 북문으로 탈출하세요.',
    relicName: '종탑의 종',
  });
  const pulse = ScenarioDefinitionSchema.parse({
    ...scene, id: 'pulse_probe', adventureCourse: 'pulse', name: '검증용 마력 회피장',
    description: '지면 충격파를 뛰어넘고 마력구를 옆으로 피한 후 인장을 회수하세요.',
  });
  const bridge = ScenarioDefinitionSchema.parse({
    ...scene, id: 'broken_gate', adventureCourse: 'bridge', name: '01 부서진 성문',
    description: '중앙 대로 또는 서쪽 굽은 길을 지나 도개교를 내리고 북쪽으로 건너세요.', relicName: '도개교 손잡이',
  });
  const market = ScenarioDefinitionSchema.parse({
    ...scene, id: 'ash_market', adventureCourse: 'market', name: '04 잿빛 시장',
    description: '지붕이나 골목을 지나 북쪽에서 인장을 되찾고 출발한 문으로 돌아오세요.', relicName: '상단의 인장',
  });
  const route = ScenarioDefinitionSchema.parse({
    ...bridge, id: 'stroll_route', adventureCourse: 'route', name: '지옥 마실 · 세 전장 검증', totalFloors: 3,
    description: '도개교를 건너 중정에서 종을 울리고 시장의 인장을 되찾아 돌아오세요.',
  });
  const scenarios = new Map(base.scenarios);
  for (const entry of [scene, ledge, court, pulse, bridge, market, route]) {
    if (scenarios.has(entry.id)) throw new Error('검증 장면 ID 중복');
    scenarios.set(entry.id, entry);
  }
  const skills = new Map(base.skills);
  const ember = SkillDefinitionSchema.parse({
    ...skills.get('firebolt'), id: 'ember', name: '불씨', description: '마나 없이 조준한 곳에 작은 불씨를 날립니다.',
    cost: { stamina: 0, mana: 0 }, cooldown: 0,
    effects: [{ type: 'damage', damageType: 'fire', flatDamage: 1, powerMultiplier: .7 }],
  });
  if (skills.has(ember.id)) throw new Error('검증 기술 ID 중복');
  skills.set(ember.id, ember);
  const pack = { ...base, version: base.version + '-probe.7', scenarios, skills };
  return { ...pack, courtHeroes: courtHeroes(pack) };
}
