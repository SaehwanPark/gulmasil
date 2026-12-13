import { practices } from './stroll.ts';
import { courtHeroes } from './heroes.ts';
import { EncounterDefinitionSchema, ScenarioDefinitionSchema, SkillDefinitionSchema, type ContentPack } from './schema.ts';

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
  const depths = ScenarioDefinitionSchema.parse({
    ...route, id: 'stroll_depths', adventureCourse: 'depths', name: '지옥 마실 · 전반부 검증', totalFloors: 6,
    description: '성문, 중정, 감옥과 시장을 거쳐 광산 운반로를 열고 일곱 문을 통과하세요.',
  });
  const stroll = ScenarioDefinitionSchema.parse({
    ...depths, id: 'hell_stroll', adventureCourse: 'stroll', name: '지옥 마실 · 전편 검증', totalFloors: 10,
    description: '빼앗긴 마력원을 되찾으러 성채에 들어갑니다. 마지막 수호자를 쓰러뜨린 뒤 마력원을 들고 살아서 돌아오세요.',
  });
  const encounters = new Map(base.encounters);
  for (const [id, name, description, targetFloor, label] of [
    ['fort_lock', '요새 장치', '양쪽 장치를 켜면 입구 위 계단이 올라갑니다.', 9, '장치 켜기'],
    ['cell_bolt', '감방 빗장', '세 빗장 중 두 곳을 열면 중앙문이 열립니다.', 3, '빗장 풀기'],
    ['mine_winch', '운반로 손잡이', '북쪽 운반로를 조용히 엽니다.', 5, '손잡이 돌리기'],
    ['mine_crystal', '마력 결정', '체력 2를 들여 운반로와 서쪽 지름길을 함께 엽니다.', 5, '결정 터뜨리기'],
  ] as const) {
    if (encounters.has(id)) throw new Error('검증 장치 중복 ' + id);
    encounters.set(id, EncounterDefinitionSchema.parse({ id, name, description, targetFloor,
      choices: [{ id, label, hpCost: id === 'mine_crystal' ? 2 : 0, staminaCost: 0, xpReward: 0 }] }));
  }
  const training = practices.map(stage => ScenarioDefinitionSchema.parse({
    ...stroll, id: stage.id, name: '연습 · ' + stage.name, description: stage.goal + ' · 기본 장비로 연습합니다.',
    totalFloors: 1, relicName: stage.goal,
  }));
  const scenarios = new Map(base.scenarios);
  for (const entry of [scene, ledge, court, pulse, bridge, market, route, depths, stroll, ...training]) {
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
  const pack = { ...base, version: base.version + '-probe.10', scenarios, skills, encounters };
  return { ...pack, courtHeroes: courtHeroes(pack) };
}
