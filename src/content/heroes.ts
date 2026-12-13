import { practiceStage } from './stroll.ts';
import { ClassDefinitionSchema, type ClassDefinition, type ContentPack } from './schema.ts';

/** 원래 직업 목록은 클래식과 공유하므로 전장 전용 구성은 해당 시나리오에서만 찾는다. */
export function hasStrollHeroes(id: string | undefined) {
  return id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route' || id === 'bell_court' || id === 'broken_gate' || id === 'ash_market';
}

export function onlyStrollHeroes(pack: ContentPack, id: string | undefined) {
  return Boolean(practiceStage(id)) || id === 'hell_stroll' && pack.version.endsWith('-stroll.1');
}

export function heroFor(pack: ContentPack, scenarioId: string | undefined, id: string) {
  if (onlyStrollHeroes(pack, scenarioId)) return pack.courtHeroes?.get(id);
  return pack.classes.get(id) ?? (hasStrollHeroes(scenarioId) ? pack.courtHeroes?.get(id) : undefined);
}

/** 기존 장비·기술 ID를 검증한 뒤 시작 능력치와 성장표를 공유한다. */
export function courtHeroes(pack: ContentPack) {
  const heroes = new Map<string, ClassDefinition>();
  function add(base: string, id: string, name: string, description: string, skillIds: string[]) {
    const parent = pack.classes.get(base);
    if (!parent || pack.classes.has(id) || heroes.has(id)) throw new Error('중정 캐릭터 정의 오류 ' + id);
    const startingItemIds = parent.startingItemIds.map(item => item === 'short_sword' ? 'iron_mace' : item);
    for (const skill of skillIds) if (!pack.skills.has(skill)) throw new Error(id + ' 기술 누락 ' + skill);
    for (const item of startingItemIds) if (!pack.items.has(item)) throw new Error(id + ' 장비 누락 ' + item);
    heroes.set(id, ClassDefinitionSchema.parse({ ...parent, id, name, description, skillIds, startingItemIds }));
  }
  add('ranger', 'goblin_archer', '고블린 궁수', '이동하며 활을 쏘고 줄지어 쫓아오는 적에게 관통 사격을 가합니다.',
    ['piercing_shot', 'crippling_shot', 'hunter_focus']);
  add('warrior', 'orc', '오크 전사', '철퇴로 넓게 휘두르고 방패로 밀쳐냅니다. 거리가 벌어지면 방패를 던집니다.',
    ['shield_bash', 'shield_throw', 'iron_guard']);
  add('pyromancer', 'fire_elemental', '화염 정령', '마나 없이 불씨를 쏘고 적이 몰릴 곳에 화염 작렬을 터뜨립니다.',
    ['ember', 'flame_nova']);
  return heroes;
}
