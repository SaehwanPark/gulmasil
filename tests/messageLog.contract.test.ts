import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getBrowserContentPack } from '../src/content/browserPack.ts';
import {
  buildSurroundingsSummary,
  deriveDiscoveryMessages,
  formatPlayerEvent,
} from '../src/ui/messageLog.ts';

describe('플레이어 메시지 로그·발견·현재 시야 요약 계약 (#26)',
  /** 현재 시야와 이전 발견 여부가 로그에 반영되는지 확인한다. */
  () => {
    it('일상 이동(moved)과 시야 밖 액터 이벤트는 플레이어 로그에서 제외한다',
      /** 이동 잡음과 숨은 행위자를 제외하고 공개된 사건만 적어야 한다. */
      () => {
        const visibleActors = new Set<string>(['player', 'goblin-vis']);

        expect(
          formatPlayerEvent(
            { type: 'moved', actorId: 'player', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } },
            visibleActors,
          ),
        ).toBeNull();

        expect(
          formatPlayerEvent(
            {
              type: 'terrain_triggered',
              actorId: 'orc-hidden',
              actorName: '숨은 오크',
              terrain: 'fire_trap',
              damage: 4,
            },
            visibleActors,
          ),
        ).toBeNull();

        const visHit = formatPlayerEvent(
          {
            type: 'attacked',
            attackerId: 'goblin-vis',
            attackerName: '고블린',
            targetId: 'player',
            targetName: '전사',
            damage: 3,
            targetHpAfter: 17,
            isRanged: false,
          },
          visibleActors,
        );
        expect(visHit?.tone).toBe('danger');
        expect(visHit?.text).toContain('고블린');
      });

    it('explored이지만 현재 시야(visible) 밖인 아이템/유물은 발견 메시지 및 주변 시야 요약에 누출하지 않는다',
      /** 탐색한 곳도 시야 밖이라면 물품과 유물이 발견·주변 요약에 나오지 않아야 한다. */
      () => {
        const content = getBrowserContentPack();
        const session = new GameSession('fov-leak-test', content, undefined, 'crypt_relic', 'warrior');
        const obs = session.observe();
        const p = obs.player.pos;

        const allHiddenVisible = obs.visible.map(
          /** 탐색 기억을 남긴 채 현재 시야를 행별로 지운다. */
          (row) => row.map(
            /** 해당 칸을 관찰 대상에서 제외한다. */
            () => false));
        if (allHiddenVisible[p.y]) {
          allHiddenVisible[p.y]![p.x] = true;
        }

        const outOfFovPos = {
          x: Math.min(obs.mapWidth - 1, p.x + 5),
          y: p.y,
        };

        const obsWithExploredOnly = {
          ...obs,
          visible: allHiddenVisible,
          visibleEnemies: [],
          visibleRelicPos: outOfFovPos,
          visibleGroundItems: [
            {
              pos: outOfFovPos,
              item: {
                id: 'secret-potion',
                defId: 'healing_potion',
                name: '숨겨진 물약',
                kind: 'consumable' as const,
                description: '테스트',
                healAmount: 5,
              },
            },
          ],
        };

        const known = new Set<string>();
        const discoveries = deriveDiscoveryMessages(obs, obsWithExploredOnly, known);
        expect(discoveries).toEqual([]);

        const summary = buildSurroundingsSummary(obsWithExploredOnly);
        expect(summary).not.toContain('숨겨진 물약');
        expect(summary).not.toContain(obs.relicName);
      });

    it('적 첫 발견과 재등장은 구분하고 계속 보이는 적을 매 턴 반복하지 않는다',
      /** 처음 본 적과 다시 본 적만 알리고 계속 보이는 동안에는 반복하지 않아야 한다. */
      () => {
        const content = getBrowserContentPack();
        const session = new GameSession('discovery-test', content, undefined, 'crypt_relic', 'warrior');
        const base = session.observe();
        const p = base.player.pos;

        const enemy = {
          ...base.player,
          id: 'goblin-1',
          kind: 'goblin' as const,
          name: '고블린',
          pos: { x: p.x + 2, y: p.y },
          hp: 10,
          maxHp: 10,
          attack: 3,
          statuses: [],
        };

        const withoutEnemy = { ...base, visibleEnemies: [] };
        const withEnemy = { ...base, visibleEnemies: [enemy] };

        const known = new Set<string>();
        const firstSeen = deriveDiscoveryMessages(withoutEnemy, withEnemy, known);
        expect(firstSeen.some(/** 최초 발견 문구가 발행됐는지 본다. */ (m) => m.text.includes('발견했습니다'))).toBe(true);

        // 계속 보이는 상태에서는 반복하지 않음
        const stillSeen = deriveDiscoveryMessages(withEnemy, withEnemy, known);
        expect(stillSeen).toEqual([]);

        // 시야에서 사라졌다가 다시 나타나면 재등장 메시지
        const reappeared = deriveDiscoveryMessages(withoutEnemy, withEnemy, known);
        expect(reappeared.some(
          /** 한동안 가려진 뒤 재등장을 알리는 문구를 찾는다. */
          (m) => m.text.includes('다시 시야에 나타났습니다'))).toBe(true);
      });
  });
