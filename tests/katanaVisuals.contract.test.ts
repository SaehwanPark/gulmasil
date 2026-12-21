import { describe, expect, it } from 'vitest';
import { labMix, guardStopMs } from '../src/adventure/feel.ts';
import { katanaScabbardModel, weaponModel, weaponShape } from '../src/adventure/models.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';

const content = getNodeContentPack();

describe('검사 확장 4/6: 카타나 3D 모델·칼집·연출 상수·저자극 설정', () => {
  it('모든 카타나 아이템의 weaponShape는 katana이며 칼날·칼집 부품 수가 InstancedMesh 상한(128) 이내다', () => {
    const katanas = [...content.items.values()].filter(item => item.weaponType === 'katana');
    expect(katanas.length).toBeGreaterThanOrEqual(7);
    for (const def of katanas) {
      const item = { defId: def.id, weaponType: def.weaponType, kind: def.kind };
      expect(weaponShape(item)).toBe('katana');
      const bladeParts: unknown[] = [];
      weaponModel((x, y, z, w, h, d, tint) => bladeParts.push([x, y, z, w, h, d, tint]), item);
      const scabbardParts: unknown[] = [];
      katanaScabbardModel((x, y, z, w, h, d, tint) => scabbardParts.push([x, y, z, w, h, d, tint]), item);
      expect(bladeParts.length).toBeGreaterThanOrEqual(15);
      expect(scabbardParts.length).toBeGreaterThanOrEqual(7);
      // 왼손 칼집 + 오른손 그립/카타나 합계 < 128 상한
      expect(bladeParts.length + scabbardParts.length + 4).toBeLessThanOrEqual(128);
    }
  });

  it('저자극(reduced) 모드에서 흔들림/불꽃/히트스톱이 억제되고 쳐내기·저스트 디펜스 히트스톱 상수가 유지된다', () => {
    expect(guardStopMs.deflect).toBe(95);
    expect(guardStopMs.shield).toBe(110);
    const reduced = labMix(true);
    expect(reduced.off).toContain('shake');
    expect(reduced.off).toContain('sparks');
    expect(reduced.off).toContain('stop');
    expect(reduced.level).toBe(0.35);
    const full = labMix(false);
    expect(full.off).toEqual([]);
    expect(full.level).toBe(1);
  });
});
