import { practiceStage } from './stroll.ts';
import { ClassDefinitionSchema, type ClassDefinition, type ContentPack } from './schema.ts';

/** 원래 직업 목록은 클래식과 공유하므로 전장 전용 구성은 해당 시나리오에서만 찾는다. */
export function hasStrollHeroes(id: string | undefined) {
  return id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route' || id === 'bell_court' || id === 'broken_gate' || id === 'ash_market';
}

/** 정식 전편과 연습은 전장 장비를 쓴다. 실험 팩의 기존 직업 구성은 보존한다. */
export function usesFieldKit(pack: ContentPack, id: string | undefined) {
  return Boolean(practiceStage(id)) || id === 'hell_stroll' && !pack.version.includes('-probe.');
}

/** 시나리오에서 허용되는 직업 정의만 조회한다. 모험 전용 직업은 클래식에서 숨긴다. */
export function heroFor(
  pack: ContentPack,
  scenarioId: string | undefined,
  id: string,
  mode: 'classic' | 'adventure' = 'adventure',
) {
  if (mode === 'classic') return pack.classes.get(id);
  if (usesFieldKit(pack, scenarioId)) return pack.courtHeroes?.get(id);
  return pack.classes.get(id) ??
    ((hasStrollHeroes(scenarioId) || id === 'swordsman') ? pack.courtHeroes?.get(id) : undefined);
}

/** 기존 장비·기술 ID를 검증한 뒤 시작 능력치와 성장표를 공유한다. */
export function courtHeroes(pack: ContentPack) {
  const heroes = new Map<string, ClassDefinition>();
  /**
   * 기존 직업의 성장표에 전장용 장비와 기술을 연결해 목록에 등록한다.
   * @throws 원본·장비·기술 누락 또는 직업 ID 충돌 시.
   */
  function add(base: string, id: string, name: string, description: string, skillIds: string[]) {
    const parent = pack.classes.get(base);
    if (!parent || base !== id && pack.classes.has(id) || heroes.has(id)) throw new Error('중정 캐릭터 정의 오류 ' + id);
    const startingItemIds = parent.startingItemIds.map(
      /** 원본의 짧은 검만 철퇴로 대체하고 다른 시작 물품은 보존한다. */
      item => item === 'short_sword' ? 'iron_mace' : item);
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
  // 이전 종족 ID는 명시적인 링크·저장·리플레이에서만 조회한다.
  for (const [base, legacy] of [['warrior', 'orc'], ['ranger', 'goblin_archer'], ['pyromancer', 'fire_elemental']] as const) {
    const kit = heroes.get(legacy);
    const parent = pack.classes.get(base);
    if (!kit || !parent) throw new Error('전장 직업 누락 ' + base);
    add(base, base, parent.name, kit.description, [...kit.skillIds]);
  }
  add('rogue', 'rogue', '독살자', '독병으로 무리를 중독시키고 독침으로 견제하거나 급소 기습으로 마무리합니다.',
    ['acid_flask', 'poison_dart', 'shadow_ambush']);
  add('paladin', 'paladin', '성기사', '신성한 일격으로 맞서며 체력을 되찾고 먼 적에게 방패를 던집니다.',
    ['holy_smite', 'shield_throw', 'iron_guard']);
  const swordsmanDef = {
    id: 'swordsman',
    name: '검사',
    description: '백철 유파의 낭인 검사로, 카타나를 다루며 발도 돌진·대공 검기·쳐내기로 싸웁니다.',
    maxHp: 22,
    maxStamina: 10,
    maxMana: 5,
    attack: 1,
    defense: 1,
    stats: { str: 8, dex: 8, int: 3 },
    statGrowth: { str: 1, dex: 2, int: 0 },
    skillIds: ['iaido_dash', 'sky_slash', 'katana_deflect'],
    startingItemIds: ['healing_potion', 'practice_katana', 'leather_armor'],
    skillProgression: [
      { level: 2, choices: ['heavy_draw', 'rapid_flurry'] },
      { level: 4, choices: ['crescent_wave', 'mirror_stance'] },
      { level: 7, choices: ['storm_flurry', 'sky_pierce'] },
      { level: 10, choices: ['final_iaido', 'blade_tempest'] },
    ],
  };
  for (const skill of swordsmanDef.skillIds) if (!pack.skills.has(skill)) throw new Error('swordsman 기술 누락 ' + skill);
  for (const item of swordsmanDef.startingItemIds) if (!pack.items.has(item)) throw new Error('swordsman 장비 누락 ' + item);
  heroes.set('swordsman', ClassDefinitionSchema.parse(swordsmanDef));
  return heroes;
}
