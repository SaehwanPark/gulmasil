import { it, expect } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import { findPath } from '../src/engine/pathfinding.ts';
import { frequencies } from '../src/adventure/feel.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { createExperimentalClock } from '../src/application/experimentalClock.ts';

const content = getNodeContentPack();

it('모험 생성 지점에 연결된 경로가 있고 등장 적과 소환수에 검증된 실루엣과 음향 재질이 있다',
  /** 여러 시드의 모험에서 필수 지점 접근성과 실제로 등장하거나 소환되는 적의 연출 정의를 대조한다. */
  () => {
    const seen = new Set<string>();
    const biomes = new Set<string>();
    for (const scenario of content.scenarios.values()) {
      // 직접 조립한 전장은 court.contract의 실제 목표·탈출 경로로 검사한다.
      if (!scenario.adventure || scenario.adventureCourse) continue;
      for (let seed = 0; seed < 5; seed++) {
        const game = createNewRun('audit-' + seed, content, undefined, scenario.id);
        for (const floor of game.floors) {
          biomes.add(floor.biome);
          const map = floor.map;
          const goals = [map.exitPos, map.stairsDownPos, map.stairsUpPos, floor.relicPos, floor.shop?.pos, floor.forge?.pos, ...(floor.portals ?? []).map(
            /** 층마다 생성된 모든 관문을 도달성 검사에 넣는다. */
            p => p.pos),
            ...floor.encounters.map(
              /** 조우가 고립되는 배치를 찾기 위해 좌표를 추린다. */
              e => e.pos), ...floor.groundItems.map(
              /** 생성된 바닥 물품도 시작점에서 닿는지 검사한다. */
              g => g.pos), ...floor.enemies.map(
              /** 적의 초기 배치 칸을 통행 검사에 포함한다. */
              e => e.pos)];
          for (const goal of goals) {
            if (!goal) continue;
            const path = findPath(map.startPos, goal, map.width, map.height,
              /** 동적 점유를 제외하고 벽으로 끊긴 지형만 찾는다. */
              p => map.tiles[p.y]?.[p.x] !== 'wall');
            expect(path, [scenario.id, game.seed, floor.depth, goal.x, goal.y].join('/')).not.toBeNull();
          }
          for (const enemy of floor.enemies) seen.add(enemy.kind);
        }
      }
      for (const zone of [...(scenario.zones ?? []), ...(scenario.graph?.nodes ?? [])]) {
        for (const kind of zone.enemyPool ?? []) seen.add(kind);
        if (zone.bossEnemyId) seen.add(zone.bossEnemyId);
      }
    }
    expect(biomes).toEqual(new Set(['crypt', 'fungal_cavern', 'obsidian_sanctum']));
    for (const kind of seen) {
      const def = content.enemies.get(kind);
      if (!def?.silhouette || !def.role) throw new Error('모험 모델 또는 역할 누락 ' + kind);
      expect(frequencies[def.material ?? 'organic']).toBeGreaterThan(0);
      if (def.summonEnemyId) seen.add(def.summonEnemyId);
    }
  });

it('적 실루엣 추가 직전 모험 저장의 게임플레이와 논리 시각을 그대로 복원한다',
  /** 실루엣 정보가 없던 저장을 읽어 게임 판정과 시계 규칙이 유지되는지 본다. */
  () => {
    const game = createNewRun('audit-0', content, undefined, 'deep_campaign');
    const old = createExperimentalClock({ ...game, contentVersion: '1.1.3.2.2.1' }, 1);
    const restored = decodeAdventure(encodeAdventure({ ...old, rules: 1 }, 0, 0), content);
    expect(restored?.state).toEqual({ ...old, game, rules: 1, paused: true });
  });
