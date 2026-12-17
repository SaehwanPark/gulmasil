import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { buildRunRecord } from '../src/engine/records.ts';
import { deserializeSave, serializeSave } from '../src/engine/save.ts';
import { createNewRun, stepGame } from '../src/engine/step.ts';
import { resolveActorTextureKey, resolveItemTextureKey } from '../src/renderer/visualRegistry.ts';

describe('캠페인 B1: 황금의 심연 5구역 20층 완결 계약 (#79)',
  /** 스무 층 캠페인의 구역별 수문장과 최종 승리 기록을 검증한다. */
  () => {
    const pack = getNodeContentPack();

    it('golden_abyss 5구역 20층·보스·고유 장비·시각 매핑이 정상 구성된다',
      /** 다섯 구역의 보스와 전용 콘텐츠의 시각 표현을 대조한다. */
      () => {
        const scenario = pack.scenarios.get('golden_abyss');
        expect(scenario).toBeDefined();
        expect(scenario?.totalFloors).toBe(20);
        expect(scenario?.zones).toHaveLength(5);

        const run = createNewRun('ga-b1-1', pack, undefined, 'golden_abyss', 'warrior');
        expect(run.floors).toHaveLength(20);
        expect(run.floors[3]?.enemies.some(
          /** 광산 수호자의 보스 지정을 확인한다. */
          (e) => e.isBoss && e.kind === 'ga_mine_guardian')).toBe(true);
        expect(run.floors[7]?.enemies.some(
          /** 대상단을 습격하는 우두머리를 찾는다. */
          (e) => e.isBoss && e.kind === 'ga_caravan_raider_chief')).toBe(true);
        expect(run.floors[11]?.enemies.some(
          /** 금고지기가 관문을 지키는지 본다. */
          (e) => e.isBoss && e.kind === 'ga_vault_keeper')).toBe(true);
        expect(run.floors[15]?.enemies.some(
          /** 왕실 수호자가 보스로 배치됐는지 본다. */
          (e) => e.isBoss && e.kind === 'ga_royal_sentinel')).toBe(true);
        expect(run.floors[19]?.enemies.some(
          /** 최종 보물왕을 일반 적과 구별한다. */
          (e) => e.isBoss && e.kind === 'ga_treasure_king')).toBe(true);
        expect(run.floors[19]?.map.exitPos).toBeDefined();

        // 모든 B1 적/아이템이 검증된 CC0 텍스처 키로 매핑되는지 확인
        for (const enemyId of [
          'ga_gold_raider',
          'ga_vault_sentry',
          'ga_mine_guardian',
          'ga_caravan_raider_chief',
          'ga_vault_keeper',
          'ga_royal_sentinel',
          'ga_treasure_king',
        ]) {
          expect(resolveActorTextureKey(enemyId, 'warrior')).toBeTruthy();
        }
        for (const itemId of [
          'ga_sun_staff',
          'ga_mana_cycle_staff',
          'ga_storm_longbow',
          'ga_giant_axe',
          'ga_midas_dagger',
          'ga_immortal_plate',
          'ga_merchant_cloak',
          'ga_arcane_vestment',
        ]) {
          const def = pack.items.get(itemId)!;
          expect(resolveItemTextureKey(def.id, def.kind)).toBeTruthy();
        }
      });

    it('5직업 모두 golden_abyss 시작·저장/복원·기록 생성이 정상 동작한다',
      /** 직업별 시작을 확인한 뒤 화염술사 저장과 최종 출구의 승리 기록을 검사한다. */
      () => {
        for (const classId of ['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin']) {
          const session = new GameSession(`ga-${classId}`, pack, undefined, 'golden_abyss', classId);
          const obs = session.observe();
          expect(obs.totalFloors).toBe(20);
          expect(obs.status).toBe('playing');
        }

        const state = createNewRun('ga-save-1', pack, undefined, 'golden_abyss', 'pyromancer');
        const loaded = deserializeSave(serializeSave(state));
        expect(loaded.ok).toBe(true);

        const boss = state.floors[19]!.enemies.find(/** 처치 목록에 추가할 20층 보스를 찾는다. */ (e) => e.isBoss)!;
        const atExit = {
          ...state,
          currentFloor: 20,
          defeatedBossIds: [boss.id],
          player: { ...state.player, pos: { ...state.floors[19]!.map.exitPos! } },
          floors: state.floors.map(/** 최종 층만 전투가 끝난 상태로 교체한다. */ (f, idx) =>
            idx === 19 ? { ...f, enemies: f.enemies.filter(/** 일반 적을 남기고 보스만 제거한다. */ (e) => !e.isBoss) } : f,
          ),
        };
        const escaped = stepGame(atExit, { type: 'use_exit' }, pack);
        expect(escaped.ok).toBe(true);
        if (!escaped.ok) throw new Error(escaped.message);
        expect(escaped.state.status).toBe('victory');

        const rec = buildRunRecord(escaped.state, pack, '2026-12-09T00:00:00Z');
        expect(rec?.rankingGroup).toBe('golden_abyss:combat-v2:rewards-v2:forge-v1');
        expect(rec?.outcome).toBe('victory');
      });
  });
