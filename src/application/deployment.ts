import type { FloorState } from '../engine/types.ts';
import { gauntletSites } from './gauntletSites.ts';
import { relicSites } from './relicSites.ts';
import { demonGate, demonThrone } from './demonSites.ts';
import { gildedGate, giantCourt } from './gildedSites.ts';
import { spiritCamp, spiritHall } from './spiritSites.ts';
import { flameBank, flameShrine, viperMarsh, viperNest } from './hazardCitadels.ts';
import { boneSanctum, ironBastion, ironForge, stormSpire } from './citadelSites.ts';
import { cemetery, firstBurial } from './burialSites.ts';
import { cloister, vault, wake } from './cryptSites.ts';
import { hollow, nursery, rift, spring } from './cavernSites.ts';
import { causeway, crossing, furnace, highAltar } from './sanctumSites.ts';
import { goldMine, undercity } from './goldSites.ts';
import { kingsVault, labyrinth } from './strongroomSites.ts';
import { treasury } from './treasurySites.ts';
import { kingdomFork } from './kingdomSites.ts';
import { kingdomCrossing } from './kingdomCrossing.ts';
import { kingdomCrown } from './kingdomCrown.ts';
import type { SitePlan } from './site.ts';

/** 원정 시작과 후속 지역 생성에서 같은 배포 경계를 사용한다. 저장된 보행면은 재생성하지 않는다. */
export function planFor(scenario: string, floor: FloorState, rules: number): SitePlan | undefined {
  if (rules >= 83 && scenario === 'deep_gauntlet') return gauntletSites[floor.depth - 1];
  if (rules >= 82 && scenario === 'crypt_relic') return relicSites[floor.depth - 1];
  if (rules >= 67 && scenario === 'forgotten_kingdom' && floor.nodeId) {
    return kingdomFork.get(floor.nodeId) ?? (rules >= 68 ? kingdomCrossing.get(floor.nodeId) : undefined)
      ?? (rules >= 69 ? kingdomCrown.get(floor.nodeId) : undefined);
  }
  if (rules >= 64 && scenario === 'golden_abyss') {
    if (floor.depth <= 4) return goldMine[floor.depth - 1];
    if (floor.depth <= 8) return undercity[floor.depth - 5];
    if (rules >= 66 && floor.depth >= 17) return treasury[floor.depth - 17];
    if (rules >= 65) return floor.depth <= 12 ? labyrinth[floor.depth - 9] : kingsVault[floor.depth - 13];
  }
  if (scenario === 'seven_citadels') {
    if (rules >= 60 && floor.nodeId === 'sc_bone_1') return cemetery;
    if (rules >= 74 && floor.nodeId === 'sc_steel_1') return ironBastion;
    if (rules >= 74 && floor.nodeId === 'sc_steel_2') return ironForge;
    if (rules >= 76 && floor.nodeId === 'sc_storm_2') return stormSpire;
    if (rules >= 77 && floor.nodeId === 'sc_viper_1') return viperMarsh;
    if (rules >= 77 && floor.nodeId === 'sc_viper_2') return viperNest;
    if (rules >= 78 && floor.nodeId === 'sc_flame_1') return flameBank;
    if (rules >= 78 && floor.nodeId === 'sc_flame_2') return flameShrine;
    if (rules >= 79 && floor.nodeId === 'sc_wraith_1') return spiritCamp;
    if (rules >= 79 && floor.nodeId === 'sc_wraith_2') return spiritHall;
    if (rules >= 80 && floor.nodeId === 'sc_gold_1') return gildedGate;
    if (rules >= 80 && floor.nodeId === 'sc_gold_2') return giantCourt;
    if (rules >= 81 && floor.nodeId === 'sc_demon_gate') return demonGate;
    if (rules >= 81 && floor.nodeId === 'sc_demon_throne') return demonThrone;
    if (rules >= 73 && floor.nodeId === 'sc_bone_2') return boneSanctum;
  }
  if (rules >= 59 && scenario === 'deep_campaign') {
    if (floor.depth === 1) return firstBurial;
    if (rules >= 63 && floor.depth >= 9) return [causeway, furnace, crossing, highAltar][floor.depth - 9];
    if (rules >= 62 && floor.depth >= 5) return [spring, rift, nursery, hollow][floor.depth - 5];
    if (rules >= 61) return [cloister, vault, wake][floor.depth - 2];
  }
}
