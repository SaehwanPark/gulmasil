import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import type { BiomeKind, TileKind } from '../src/engine/index.ts';
import {
  DCSS_TEXTURE_PATHS,
  deterministicTileVariant,
  resolveActorTextureKey,
  resolveFeatureTextureKey,
  resolveFloorTextureKey,
  resolveItemTextureKey,
  resolveWallTextureKey,
} from '../src/renderer/visualRegistry.ts';

describe('DCSS 시각 레지스트리 및 애셋 무결성 계약 (#13)', /** 타일 원본 파일과 콘텐츠별 시각 키의 연결을 확인한다. */ () => {
  it('등록된 모든 DCSS 텍스처 경로가 public/ 아래에 실제로 존재하고 32×32 PNG이다',
    /** 등록 경로의 실제 PNG를 읽어 가로·세로가 각각 32픽셀인지 확인한다. */
    () => {
      for (const [key, relPath] of Object.entries(DCSS_TEXTURE_PATHS)) {
        const cleaned = relPath.replace(/^\.\//, '');
        const fullPath = resolve(process.cwd(), 'public', cleaned);
        expect(existsSync(fullPath), `${key} -> ${fullPath}`).toBe(true);
        const buf = readFileSync(fullPath);
        expect(buf.readUInt32BE(16), `${key} width`).toBe(32);
        expect(buf.readUInt32BE(20), `${key} height`).toBe(32);
      }
    });

  it('모든 바이옴, 지형, 직업, 적, 아이템 콘텐츠 ID가 유효한 텍스처 키로 매핑된다',
    /** 정의에 쓰이는 모든 바이옴·타일과 개체에 표현 키가 있어야 한다. */
    () => {
      const content = getNodeContentPack();
      const biomes: BiomeKind[] = ['crypt', 'fungal_cavern', 'obsidian_sanctum'];
      for (const b of biomes) {
        expect(DCSS_TEXTURE_PATHS[resolveWallTextureKey(b)]).toBeDefined();
        expect(
          DCSS_TEXTURE_PATHS[resolveFloorTextureKey(b, 'seed-0', 1, 3, 4)],
        ).toBeDefined();
      }

      const features: TileKind[] = [
        'stairs_down',
        'stairs_up',
        'stairs_exit',
        'fire_trap',
        'poison_cloud',
        'spike_trap',
      ];
      for (const f of features) {
        const key = resolveFeatureTextureKey(f);
        expect(key).not.toBeNull();
        if (key) expect(DCSS_TEXTURE_PATHS[key]).toBeDefined();
      }

      for (const cls of content.classes.values()) {
        expect(
          DCSS_TEXTURE_PATHS[resolveActorTextureKey('player', cls.id)],
        ).toBeDefined();
      }
      for (const enemy of content.enemies.values()) {
        expect(
          DCSS_TEXTURE_PATHS[resolveActorTextureKey(enemy.id)],
        ).toBeDefined();
      }
      for (const item of content.items.values()) {
        expect(
          DCSS_TEXTURE_PATHS[resolveItemTextureKey(item.id, item.kind)],
        ).toBeDefined();
      }

      // 미등록 ID fallback 검증
      expect(
        DCSS_TEXTURE_PATHS[resolveActorTextureKey('unknown_monster')],
      ).toBeDefined();
      expect(
        DCSS_TEXTURE_PATHS[resolveItemTextureKey('unknown_item', 'weapon')],
      ).toBeDefined();
    });

  it('바닥 변형 해시는 동일 좌표/시드/층에서 결정적이다', /** 동일한 시드·층·좌표에서 바닥 변형 선택이 반복돼야 한다. */ () => {
    const a = deterministicTileVariant('seed-a', 1, 5, 7);
    const b = deterministicTileVariant('seed-a', 1, 5, 7);
    expect(a).toBe(b);
  });
});
