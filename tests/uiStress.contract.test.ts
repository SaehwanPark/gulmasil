import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/application/session.ts';
import { getBrowserContentPack } from '../src/content/browserPack.ts';
import {
  computeCameraOffset,
  getCameraTileBounds,
  screenToTile,
} from '../src/renderer/camera.ts';
import { getValidTargetCandidates } from '../src/ui/inputMode.ts';
import {
  buildSurroundingsSummary,
  MAX_LOG_MESSAGES,
} from '../src/ui/messageLog.ts';

describe('UI/UX 콘텐츠 확장 스트레스 게이트 (#27)',
  /** 큰 지도와 밀집한 적·긴 이름에서 화면 정보의 크기와 순서를 검증한다. */
  () => {
    it('맵 양 축 2배 크기에서도 카메라 오프셋·역변환·타일 범위 계산이 정확하다',
      /** 양 축을 늘린 지도에서 초점 칸과 보이는 범위, 역변환 결과를 비교한다. */
      () => {
        const mapWidth = 96;
        const mapHeight = 64;
        const focus = { x: 70, y: 48 };
        const offset = computeCameraOffset({
          focusTile: focus,
          mapWidth,
          mapHeight,
          viewportWidth: 1280,
          viewportHeight: 720,
          tileSize: 32,
        });
        const bounds = getCameraTileBounds(offset, 1280, 720, 1, 32, mapWidth, mapHeight);
        expect(bounds.minX).toBeGreaterThanOrEqual(0);
        expect(bounds.maxX).toBeLessThan(mapWidth);
        expect(focus.x).toBeGreaterThanOrEqual(bounds.minX);
        expect(focus.x).toBeLessThanOrEqual(bounds.maxX);
        expect(focus.y).toBeGreaterThanOrEqual(bounds.minY);
        expect(focus.y).toBeLessThanOrEqual(bounds.maxY);

        const screenX = (focus.x + 0.5) * 32 + offset.x;
        const screenY = (focus.y + 0.5) * 32 + offset.y;
        expect(screenToTile(screenX, screenY, offset, 1, 32, mapWidth, mapHeight)).toEqual(
          focus,
        );
      });

    it('다수 적(12명)·긴 한글 이름·다수 아이템 환경에서도 시야 요약은 축약되고 타겟 후보는 결정적이다',
      /** 적 열둘과 긴 이름이 있어도 요약 길이와 표적 순서, 로그 상한을 지켜야 한다. */
      () => {
        const content = getBrowserContentPack();
        const session = new GameSession('stress-test', content, undefined, 'crypt_relic', 'pyromancer');
        const base = session.observe();
        const p = base.player.pos;

        const allVisible = base.visible.map(
          /** 밀집한 적 모두가 보일 시야 격자를 만든다. */
          (r) => r.map(
            /** 후보 칸 전체를 보이는 상태로 설정한다. */
            () => true));
        const enemies = Array.from({ length: 12 }, /** 서로 구분되는 긴 이름의 적을 차례로 배치한다. */ (_, idx) => ({
          ...base.player,
          id: `stress-enemy-${idx}`,
          kind: 'orc' as const,
          name: `고대의 붉은 심연 화염을 두른 오크 대족장 ${idx + 1}호`,
          pos: {
            x: Math.min(base.mapWidth - 1, p.x + 1 + (idx % 4)),
            y: Math.min(base.mapHeight - 1, p.y + Math.floor(idx / 4)),
          },
          hp: 20,
          maxHp: 20,
          attack: 5,
          statuses: [],
        }));

        const stressObs = {
          ...base,
          visible: allVisible,
          visibleEnemies: enemies,
        };

        const summary = buildSurroundingsSummary(stressObs);
        expect(summary).toContain('주변 시야:');
        expect(summary).toContain('적 +10명');

        const rangedSkill = stressObs.skills.find(/** 여러 후보가 사거리 안에 들어오는 기술을 고른다. */ (s) => s.range >= 3);
        expect(rangedSkill).toBeDefined();
        const candidates = getValidTargetCandidates(stressObs, rangedSkill!);
        expect(candidates.length).toBeGreaterThan(0);
        for (let i = 1; i < candidates.length; i += 1) {
          expect(candidates[i]!.distance).toBeGreaterThanOrEqual(
            candidates[i - 1]!.distance,
          );
        }
        expect(MAX_LOG_MESSAGES).toBe(300);
      });
  });
