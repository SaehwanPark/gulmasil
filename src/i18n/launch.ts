import type { Language } from './language.ts';

type Entry = { name: string; description: string };
export const heroes: ReadonlyMap<string, Entry> = new Map([
  ['warrior', { name: 'Shield Warrior', description: 'Use high health and defense to push enemies back and break their formation in melee.' }],
  ['ranger', { name: 'Ranger', description: 'Take a good position and pick off distant enemies with your bow.' }],
  ['pyromancer', { name: 'Pyromancer', description: 'Spend your abundant mana on fire spells to stop enemies before they reach you.' }],
  ['rogue', { name: 'Poisoner', description: 'Stay mobile and wear enemies down with poison darts and status effects.' }],
  ['paladin', { name: 'Paladin', description: 'A versatile warrior whose holy strikes deal damage and restore health.' }],
  ['swordsman', { name: 'Swordsman', description: 'A wandering white-steel bladesman wielding a katana with dashes, sky slashes and deflects.' }],
  ['goblin_archer', { name: 'Goblin Archer', description: 'Shoot on the move and use Piercing Shot when pursuers line up.' }],
  ['orc', { name: 'Orc Warrior', description: 'Swing your mace in a wide arc and push enemies back with your shield. Throw it at distant targets.' }],
  ['fire_elemental', { name: 'Fire Elemental', description: 'Launch embers for free and cast Flame Burst where enemies will gather.' }],
]);

export const fieldCopy: ReadonlyMap<string, Entry> = new Map([
  ['warrior', { name: 'Shield Warrior', description: 'Sweep with your mace, shove with your shield or throw it at distant foes.' }],
  ['ranger', { name: 'Ranger', description: 'Shoot on the move and pierce a line of pursuers.' }],
  ['pyromancer', { name: 'Pyromancer', description: 'Fire free embers and burst flames where enemies gather.' }],
  ['rogue', { name: 'Poisoner', description: 'Poison a crowd with a flask, retreat with darts or ambush a poisoned foe.' }],
  ['paladin', { name: 'Paladin', description: 'Land holy strikes to heal and throw your shield at distant enemies.' }],
  ['swordsman', { name: 'Swordsman', description: 'Fight with a katana using iaido dashes, sky slashes and blade deflects.' }],
]);

export const fields: ReadonlyMap<string, readonly [string, string]> = new Map([
  ['practice_01', ['Broken Gate', 'Drawbridge lever']],
  ['practice_02', ['Bell Tower Courtyard', 'Tower bell']],
  ['practice_03', ['Three-Way Prison', 'Two cell bolts']],
  ['practice_04', ['Ash Market', 'Merchant seal']],
  ['practice_05', ['Unstable Mine', 'Open the haul road']],
  ['practice_06', ['Seven Doors', 'Central seal']],
  ['practice_07', ['Sinking Shrine', 'Shrine guardian']],
  ['practice_08', ['Gallery of Wraiths', 'Diving wraith']],
  ['practice_09', ['Inverted Fortress', 'Both mechanisms']],
  ['practice_10', ['Heart of the Abyss', 'Power core']],
]);

export const scenarios: ReadonlyMap<string, Entry> = new Map([
  ['crypt_relic', { name: 'Abyssal Crypt · The Ancient Relic', description: 'Recover the Chalice of the Abyss sealed on floor 3 and return to the exit stairs alive.' }],
  ['deep_gauntlet', { name: 'Abyssal Gauntlet', description: 'Fight through two floors, recover the Seal of the Abyss and escape in this short adventure.' }],
  ['deep_campaign', { name: 'Deep Campaign', description: 'Defeat the bosses of the Forgotten Crypt (1–4), Spore Caverns (5–8) and Obsidian Shrine (9–12) and escape.' }],
  ['golden_abyss', { name: 'Golden Abyss · Legendary Treasury', description: 'Pursue treasure and forge a unique build across 20 floors in five regions.' }],
  ['forgotten_kingdom', { name: 'Forgotten Kingdom · Forked Paths', description: 'Explore branching paths and secret detours that lead to the citadel of the fallen king.' }],
  ['seven_citadels', { name: 'Seven Citadels of the Demon King', description: 'Conquer any four of the seven lords’ citadels and use their seals to storm the Demon King’s castle.' }],
  ['mist_march', { name: 'March Beyond the Mist', description: 'Break a seal in the silver mine, royal crypt or ruined citadel. Cross the northern fort or mountain pass, defeat the lord and escape.' }],
  ['hell_stroll', { name: 'Hell Stroll', description: 'Lower the drawbridge, enter the citadel and defeat the last guardian. Escape with the power core.' }],
  ...Array.from(fields,
    /** 전편에서 쓰는 전장명과 목표를 연습용 영문 안내로 연결한다. */
    ([id, [name, goal]]) => [id, { name: 'Practice · ' + name, description: goal + ' · Practice with starting equipment.' }] as const),
]);

/** Preserve the original definition and its identifiers for launch, sorting and replay. */
export function localized<T extends Entry & { id: string }>(language: Language, table: ReadonlyMap<string, Entry>, source: T) {
  return language === 'en' ? table.get(source.id) ?? source : source;
}
