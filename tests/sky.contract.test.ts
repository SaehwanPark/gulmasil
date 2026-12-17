import { expect, it } from 'vitest';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { projectilePath } from '../src/application/projectile.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { pass } from './fixtures/pass.ts';

const pack = getNodeContentPack();

it('고개에서 성채 탑만 보이며 골짜기와 실내에서 가려진다',
  /** 능선에서 탑을 봐도 그 칸과 관문·적은 드러나지 않으며 계곡과 실내에선 탑도 가려져야 한다. */
  () => {
    const ridge = observeExperimentalClock(pass(10), pack).observation;
    expect(ridge.keep).toEqual({ x: 10, y: 3, level: 0 });
    expect(ridge.tiles[3]?.[10]).toBe('unknown');
    expect(ridge.visiblePortals).toEqual([]);
    expect(ridge.visibleEnemies).toEqual([]);
    const path = projectilePath(ridge, { kind: 'aim', attack: 'shoot', yaw: 0 });
    expect(path?.distance).toBeLessThan(19);
    expect(observeExperimentalClock(pass(5), pack).observation.keep).toBeUndefined();
    expect(observeExperimentalClock(pass(10, true), pack).observation.keep).toBeUndefined();
  });
