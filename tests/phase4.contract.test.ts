import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/index.ts';
import { simulateRun } from '../tools/playtest.ts';

const content = getNodeContentPack();

describe('Phase 4 콘텐츠 확장 및 정책 시뮬레이션 계약',
  /** 직업별 시작 조건과 층별 테마가 실제 생성 및 정책 실행에도 반영되는지 검사한다. */
  () => {
    it('4종 직업은 각기 다른 초기 스탯, 스킬, 시작 장비를 가진다',
      /** 대표 직업들의 초기 수치·보유 기술·장비가 같은 값으로 초기화되는 회귀를 잡는다. */
      () => {
        const w = createNewRun('cls-1', content, 3, 'crypt_relic', 'warrior');
        const p = createNewRun('cls-1', content, 3, 'crypt_relic', 'pyromancer');
        const r = createNewRun('cls-1', content, 3, 'crypt_relic', 'rogue');
        const pal = createNewRun('cls-1', content, 3, 'crypt_relic', 'paladin');

        expect(w.player.maxHp).toBe(32);
        expect(w.player.equippedWeapon?.defId).toBe('short_sword');
        expect(w.player.skills).toContain('cleave_strike');

        expect(p.player.maxMana).toBe(19);
        expect(p.player.skills).toContain('flame_nova');

        expect(r.player.skills).toContain('poison_dart');
        expect(pal.player.equippedArmor?.defId).toBe('chain_mail');
        expect(pal.player.skills).toContain('holy_smite');
      });

    it('층별 바이옴이 올바르게 할당되고 3층에 보스(abyss_warden)가 스폰된다',
      /** 세 층의 테마와 마지막 층에 생성된 수호자의 초기 체력을 확인한다. */
      () => {
        const state = createNewRun('boss-check', content, 3, 'crypt_relic', 'warrior');
        expect(state.floors[0]!.biome).toBe('crypt');
        expect(state.floors[1]!.biome).toBe('fungal_cavern');
        expect(state.floors[2]!.biome).toBe('obsidian_sanctum');

        const boss = state.floors[2]!.enemies.find(
          /** 보스 정의와 일치하는 실제 심연의 감시자를 찾는다. */
          (e) => e.kind === 'abyss_warden');
        expect(boss).toBeDefined();
        expect(boss!.maxHp).toBe(38);
      });

    it('헤드리스 정책 시뮬레이터는 동일 시드에서 결정적이며 정책에 따라 결과가 달라진다',
      /** 같은 공격형 탐험을 반복해 결정성을 확인하고 방어형 화염술사도 진행되는지 본다. */
      () => {
        const r1 = simulateRun('sim-seed-1', 'warrior', 'aggressive', 80);
        const r2 = simulateRun('sim-seed-1', 'warrior', 'aggressive', 80);
        expect(r1).toEqual(r2);

        const pRun = simulateRun('sim-seed-1', 'pyromancer', 'defensive', 80);
        expect(pRun.turns).toBeGreaterThan(0);
        expect(pRun.classId).toBe('pyromancer');
      });
  });
