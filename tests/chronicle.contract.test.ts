import { expect, it } from 'vitest';
import { itinerary, parseChronicle, recordVisit, type Chronicle } from '../src/application/chronicle.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { sceneLine } from '../src/i18n/scenes.ts';

const pack = getNodeContentPack();
const blank: Chronicle = { lastClass: null, victories: [], discoveries: [] };
const win = { currentNodeId: null, currentFloor: 10, classId: 'orc', status: 'victory', gateSealed: false, relicCollected: true } as const;

it('마지막 화 직행·재로드·패배는 앞 화나 다른 직업의 승리를 만들지 않는다', /** 완주 기록과 화별 발견을 별도로 검사한다. */ () => {
  const first = recordVisit(blank, pack, 'adventure', 'hell_stroll', win);
  expect(first.victories).toEqual([['hell_stroll', 'orc']]);
  expect(first.lastClass).toBeNull();
  expect(recordVisit(first, pack, 'adventure', 'hell_stroll', win)).toEqual(first);
  const later = recordVisit(first, pack, 'adventure', 'hell_stroll', { ...win, status: 'defeat', classId: 'rogue' });
  expect(later.victories).toEqual(first.victories);
  expect(later.lastClass).toBe('rogue');
  expect(later.discoveries).toContainEqual(['hell_stroll', 'return', '']);
  expect(recordVisit(later, pack, 'adventure', 'hell_stroll', { ...win, classId: 'rogue' }).victories)
    .toEqual([['hell_stroll', 'orc'], ['hell_stroll', 'rogue']]);
  expect(itinerary(pack, 'classic')).toEqual(['deep_campaign', 'golden_abyss', 'forgotten_kingdom', 'seven_citadels']);
  expect(itinerary(pack, 'adventure')).toHaveLength(6);
  for (const id of ['practice_10', 'crypt_relic', 'deep_gauntlet']) {
    expect(recordVisit(blank, pack, 'adventure', id, { ...win, classId: 'warrior' })).toEqual(blank);
  }
});

it('잘못된 연대기 직업·화·장소와 모드 밖 기록은 거부한다', /** 구조가 맞아도 지원하지 않는 조합을 분리한다. */ () => {
  expect(parseChronicle(blank, pack, 'classic')).toEqual(blank);
  for (const data of [
    null, { ...blank, lastClass: 'unknown' }, { ...blank, victories: [['deep_campaign', 'orc']] },
    { ...blank, victories: [['hell_stroll', 'warrior']] }, { ...blank, victories: [['practice_01', 'warrior']] },
    { ...blank, discoveries: [['deep_campaign', 'area', '13']] },
    { ...blank, discoveries: [['forgotten_kingdom', 'area', 'sc_hub']] },
  ]) expect(parseChronicle(data, pack, 'classic')).toBeUndefined();
});

it('보고의 다섯 구역과 보물왕 뒤 금고는 장비와 무관하게 기록된다', /** 실제 구역 경계에서 두 언어의 발견을 확인한다. */ () => {
  const id = 'golden_abyss';
  const zones = pack.scenarios.get(id)?.zones ?? [];
  expect(zones).toHaveLength(5);
  const view = { ...win, classId: 'warrior', status: 'playing', relicCollected: false } as const;
  for (const mode of ['classic', 'adventure'] as const) {
    let book = blank;
    for (const zone of zones) {
      const currentFloor = zone.floorRange[0];
      book = recordVisit(book, pack, mode, id, { ...view, currentFloor });
      expect(book.discoveries).toContainEqual([id, 'area', String(currentFloor)]);
    }
    const last = { ...view, currentFloor: 20 };
    const sealed = recordVisit(book, pack, mode, id, { ...last, gateSealed: true });
    expect(sealed.discoveries).not.toContainEqual([id, 'finding', '']);
    const safe = recordVisit(sealed, pack, mode, id, last);
    expect(safe.discoveries).toContainEqual([id, 'finding', '']);
    expect(safe.victories).toEqual([]);
    const escaped = recordVisit(safe, pack, mode, id, { ...last, status: 'victory' });
    expect(escaped.discoveries).toContainEqual([id, 'ending', '']);
    for (const entry of escaped.discoveries) {
      expect(sceneLine(entry, 'ko')).toBeTruthy();
      expect(sceneLine(entry, 'en')).toBeTruthy();
    }
  }
});
