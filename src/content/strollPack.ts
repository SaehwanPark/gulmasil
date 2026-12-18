import { masters } from './masters.ts';
import { validPatrol } from './patrol.ts';
import { practices } from './stroll.ts';
import { courtHeroes } from './heroes.ts';
import { EncounterDefinitionSchema, ScenarioDefinitionSchema, SkillDefinitionSchema, type ContentPack } from './schema.ts';

/** 정식 팩과 검증 팩이 같은 장치·기술·전장 정의를 사용한다. */
export function withStroll(base: ContentPack): ContentPack {
  for (const post of ['court', 'gallery'] as const) {
    if (!validPatrol(post, base.enemies)) throw new Error('혼합 전장에 필요한 일반 적 누락 ' + post);
  }
  for (const { kind, form } of masters) {
    if (base.enemies.get(kind)?.adventureForm !== form) throw new Error('지옥 마실 달인 정의 누락 ' + kind);
  }
  const stroll = ScenarioDefinitionSchema.parse({
    id: 'hell_stroll', adventureCourse: 'stroll', name: '지옥 마실', totalFloors: 10,
    classic: false, adventure: true, relicFloor: 1, relicName: '도개교 손잡이', encounterIds: [],
    description: '도개교를 내려 성채에 진입하고 마지막 수호자를 쓰러뜨린 뒤 마력원을 들고 탈출하세요.',
  });
  const encounters = new Map(base.encounters);
  for (const [id, name, description, targetFloor, label] of [
    ['fort_lock', '요새 장치', '양쪽 장치를 켜면 입구 위 계단이 올라갑니다.', 9, '장치 켜기'],
    ['cell_bolt', '감방 빗장', '세 빗장 중 두 곳을 열면 중앙문이 열립니다.', 3, '빗장 풀기'],
    ['mine_winch', '운반로 손잡이', '북쪽 운반로를 조용히 엽니다.', 5, '손잡이 돌리기'],
    ['mine_crystal', '마력 결정', '체력 2를 들여 운반로와 서쪽 지름길을 함께 엽니다.', 5, '결정 터뜨리기'],
  ] as const) {
    if (encounters.has(id)) throw new Error('전장 장치 중복 ' + id);
    encounters.set(id, EncounterDefinitionSchema.parse({ id, name, description, targetFloor,
      choices: [{ id, label, hpCost: id === 'mine_crystal' ? 2 : 0, staminaCost: 0, xpReward: 0 }] }));
  }
  const training = practices.map(
    /** 전편의 공통 설정으로 각 연습 전장을 만들고 단일 전장 시나리오로 검증한다. */
    stage => ScenarioDefinitionSchema.parse({
      ...stroll, id: stage.id, name: '연습 · ' + stage.name, description: stage.goal + ' · 기본 장비로 연습합니다.',
      totalFloors: 1, relicName: stage.goal,
    }));
  const scenarios = new Map(base.scenarios);
  for (const entry of [stroll, ...training]) {
    if (scenarios.has(entry.id)) throw new Error('전장 ID 중복');
    scenarios.set(entry.id, entry);
  }
  const skills = new Map(base.skills);
  const ember = SkillDefinitionSchema.parse({
    ...skills.get('firebolt'), id: 'ember', name: '불씨', description: '마나 없이 조준한 곳에 작은 불씨를 날립니다.',
    cost: { stamina: 0, mana: 0 }, cooldown: 0,
    effects: [{ type: 'damage', damageType: 'fire', flatDamage: 1, powerMultiplier: .7 }],
  });
  if (skills.has(ember.id)) throw new Error('전장 기술 ID 중복');
  skills.set(ember.id, ember);
  const pack = { ...base, version: base.version + '-stroll.1', scenarios, skills, encounters };
  return { ...pack, courtHeroes: courtHeroes(pack) };
}
