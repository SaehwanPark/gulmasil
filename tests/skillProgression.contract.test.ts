import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  createNewRun,
  deserializeSave,
  serializeSave,
  stepGame,
  type GameState,
} from '../src/engine/index.ts';

const content = getNodeContentPack();

describe('Campaign C: 레벨별 스킬 학습 · 4슬롯 장착 계약', /** 성장으로 얻은 학습 기회와 전투 중 장착 제한을 구분한다. */ () => {
  it('다중 레벨업 시 학습 후보를 누락 없이 적재하고, 보류 후 0턴 학습 및 자동 장착한다',
    /** 여러 레벨의 선택 기회를 보류했다가 턴 소비 없이 배우고 장착할 수 있는지 본다. */
    () => {
      const base = createNewRun('skill-prog', content, undefined, 'crypt_relic', 'warrior');
      const floor = base.floors[0]!;
      // 한 번에 Lv1 -> Lv4까지 도달하는 경험치를 가진 적 배치
      const xpPinata = {
        ...floor.enemies[0]!,
        id: 'xp-dummy',
        kind: 'goblin' as const,
        name: '경험치 고블린',
        pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
        hp: 1,
        maxHp: 1,
        xpValue: 200,
      };
      const rigged: GameState = {
        ...base,
        floors: [
          {
            ...floor,
            map: {
              ...floor.map,
              tiles: floor.map.tiles.map(/** 성장에 쓸 적을 인접 칸에 놓을 지형을 준비한다. */ (row, y) =>
                row.map(/** 플레이어 옆 한 칸을 열어 확실히 교전할 수 있게 한다. */ (t, x) =>
                  y === base.player.pos.y && x === base.player.pos.x + 1
                    ? 'floor'
                    : t,
                ),
              ),
            },
            enemies: [xpPinata],
          },
          ...base.floors.slice(1),
        ],
      };

      const killRes = stepGame(rigged, { type: 'move', dir: 'e' }, content);
      expect(killRes.ok).toBe(true);
      if (!killRes.ok) return;

      expect(killRes.state.player.level).toBeGreaterThanOrEqual(4);
      expect(killRes.state.player.pendingSkillChoices?.length).toBe(2);

      // 1턴 대기해도 학습 기회는 보류되어 유지됨
      const waitRes = stepGame(killRes.state, { type: 'wait' }, content);
      expect(waitRes.ok).toBe(true);
      if (!waitRes.ok) return;
      expect(waitRes.state.player.pendingSkillChoices?.length).toBe(2);

      // 첫 번째 학습 (0턴, 4번째 슬롯 자동 장착)
      const turnBefore = waitRes.state.turn;
      const learn1 = stepGame(
        waitRes.state,
        { type: 'learn_skill', skillId: 'whirlwind' },
        content,
      );
      expect(learn1.ok).toBe(true);
      if (!learn1.ok) return;
      expect(learn1.state.turn).toBe(turnBefore);
      expect(learn1.state.player.learnedSkills).toContain('whirlwind');
      expect(learn1.state.player.skills).toHaveLength(4);
      expect(learn1.state.player.pendingSkillChoices?.length).toBe(1);

      // 중복 학습 거부
      const dupLearn = stepGame(
        learn1.state,
        { type: 'learn_skill', skillId: 'whirlwind' },
        content,
      );
      expect(dupLearn.ok).toBe(false);
      if (!dupLearn.ok) {
        expect(dupLearn.reason).toBe('skill_already_learned');
      }

      // 두 번째 학습 (4슬롯이 이미 가득 찼으므로 learnedSkills에만 추가되고 활성 4슬롯은 유지)
      const learn2 = stepGame(
        learn1.state,
        { type: 'learn_skill', skillId: 'war_cry' },
        content,
      );
      expect(learn2.ok).toBe(true);
      if (!learn2.ok) return;
      expect(learn2.state.player.learnedSkills).toContain('war_cry');
      expect(learn2.state.player.skills).toHaveLength(4);
      expect(learn2.state.player.pendingSkillChoices).toHaveLength(0);

      // 저장 및 복원 왕복
      const loaded = deserializeSave(serializeSave(learn2.state));
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.state.player.learnedSkills).toEqual(
          learn2.state.player.learnedSkills,
        );
      }
    });

  it('전투 중 교체 거부, 쿨다운 중 교체 거부, 5번째 슬롯 거부 및 안전 교체를 검증한다',
    /** 가시 위협·재사용 대기·범위 밖 슬롯을 각각 검사한 뒤 안전한 교체를 대조한다. */
    () => {
      const base = createNewRun('skill-swap', content);
      const floor = base.floors[0]!;
      const learnedState: GameState = {
        ...base,
        player: {
          ...base.player,
          learnedSkills: [...base.player.skills, 'firebolt'],
        },
      };

      // 5번째 슬롯(index 4) 거부
      const badSlot = stepGame(
        learnedState,
        { type: 'equip_skill', skillId: 'firebolt', slotIndex: 4 },
        content,
      );
      expect(badSlot.ok).toBe(false);
      if (!badSlot.ok) expect(badSlot.reason).toBe('invalid_command');

      // 시야 내 적이 있으면 교체 거부
      const visibleEnemy = {
        ...floor.enemies[0]!,
        id: 'spotter',
        pos: { x: base.player.pos.x + 1, y: base.player.pos.y },
      };
      const inDanger: GameState = {
        ...learnedState,
        visible: learnedState.visible.map(/** 위험 때문에 교체할 수 없는 시야를 따로 구성한다. */ (row, y) =>
          row.map(/** 다른 칸은 그대로 두고 적의 위치만 보이게 한다. */ (v, x) =>
            y === visibleEnemy.pos.y && x === visibleEnemy.pos.x ? true : v,
          ),
        ),
        floors: [
          { ...floor, enemies: [visibleEnemy] },
          ...learnedState.floors.slice(1),
        ],
      };
      const dangerSwap = stepGame(
        inDanger,
        { type: 'equip_skill', skillId: 'firebolt', slotIndex: 0 },
        content,
      );
      expect(dangerSwap.ok).toBe(false);
      if (!dangerSwap.ok) expect(dangerSwap.reason).toBe('cannot_rest_in_danger');

      // 안전 상태에서 쿨다운 중인 스킬 교체 거부
      const safeCooldown: GameState = {
        ...learnedState,
        floors: [{ ...floor, enemies: [] }, ...learnedState.floors.slice(1)],
        player: {
          ...learnedState.player,
          cooldowns: { [learnedState.player.skills[0]!]: 2 },
        },
      };
      const cdSwap = stepGame(
        safeCooldown,
        { type: 'equip_skill', skillId: 'firebolt', slotIndex: 0 },
        content,
      );
      expect(cdSwap.ok).toBe(false);
      if (!cdSwap.ok) expect(cdSwap.reason).toBe('skill_on_cooldown');

      // 안전 + 쿨다운 0 상태에서는 0턴 교체 성공
      const safeOk = stepGame(
        {
          ...safeCooldown,
          player: { ...safeCooldown.player, cooldowns: {} },
        },
        { type: 'equip_skill', skillId: 'firebolt', slotIndex: 0 },
        content,
      );
      expect(safeOk.ok).toBe(true);
      if (safeOk.ok) {
        expect(safeOk.state.turn).toBe(0);
        expect(safeOk.state.player.skills[0]).toBe('firebolt');
      }
    });

  it('4개 직업 모두 최소 1회 레벨업 스킬 학습 경로를 가진다',
    /** 콘텐츠의 직업마다 성장으로 배울 수 있는 기술 정의가 있는지 검사한다. */
    () => {
      for (const cls of content.classes.values()) {
        expect(cls.skillProgression?.length).toBeGreaterThanOrEqual(1);
        const session = new GameSession('cls-check', content, undefined, 'crypt_relic', cls.id);
        expect(session.observe().learnedSkills.length).toBe(cls.skillIds.length);
      }
    });
});
