import { expect, it } from 'vitest';
import { itinerary, parseChronicle, recordVisit, sceneAt, type Chronicle } from '../src/application/chronicle.ts';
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
    { ...blank, discoveries: [['deep_campaign', 'bell', '']] },
    { ...blank, discoveries: [['deep_campaign', 'area', '13']] },
    { ...blank, discoveries: [['forgotten_kingdom', 'area', 'sc_hub']] },
  ]) expect(parseChronicle(data, pack, 'classic')).toBeUndefined();
});

/** 각 필수 장면은 어느 언어에서도 내용이 있어야 한다. */
function expectTranslated(book: Chronicle) {
  for (const entry of book.discoveries) {
    expect(sceneLine(entry, 'ko'), entry.join('/')).toBeTruthy();
    expect(sceneLine(entry, 'en'), entry.join('/')).toBeTruthy();
  }
}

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
    expectTranslated(escaped);
  }
});

it('해울의 필수 경로마다 교역과 왕도의 조약이 남고 곁길은 실제 방문할 때만 추가된다',
  /** 방향 간선으로 성채에 도착하는 단순 경로를 열거하고 비밀 지역은 별도 대조한다. */
  () => {
    const id = 'forgotten_kingdom';
    const graph = pack.scenarios.get(id)?.graph;
    if (!graph) throw new Error('해울 지도 누락');
    const { nodes, edges, startNodeId } = graph;
    const view = { ...win, status: 'playing', classId: 'warrior', gateSealed: true, relicCollected: false } as const;
    /** 되돌아가는 길을 제외하고, 실제 출구에 닿은 경로만 남긴다. */
    function routes(node: string, before: string[]): string[][] {
      if (before.includes(node)) return [];
      const path = [...before, node];
      if (nodes.some(/** 성채에 도착하면 탐색을 마친다. */ entry => entry.id === node && entry.isExit)) return [path];
      return edges.flatMap(/** 진행 중인 노드에서 나가는 관문을 따라간다. */
        edge => edge.fromNodeId === node ? routes(edge.toNodeId, path) : []);
    }
    const paths = routes(startNodeId, []);
    expect(paths).toHaveLength(8);
    for (const path of paths) {
      let book = blank;
      for (const currentNodeId of path) book = recordVisit(book, pack, 'adventure', id, { ...view, currentNodeId });
      const areas = book.discoveries.flatMap(/** 해당 원정에서 실제로 읽을 수 있는 곳만 비교한다. */
        ([, kind, place]) => kind === 'area' ? [place] : []);
      expect(areas).toEqual(path);
      expect(areas.filter(/** 둘 중 한 길에서만 교역 증거를 발견한다. */
        place => place === 'fk_mine_1' || place === 'fk_crypt_1')).toHaveLength(1);
      expect(areas).toContain('fk_royal_gate');
      expect(areas).not.toContain('fk_secret_vault');
      expect(areas).not.toContain('fk_sunken_temple');
      expect(book.discoveries).not.toContainEqual([id, 'finding', '']);
      const king = { ...view, currentNodeId: 'fk_kings_citadel', gateSealed: false };
      book = recordVisit(book, pack, 'adventure', id, king);
      expect(book.discoveries).toContainEqual([id, 'finding', '']);
      expectTranslated(recordVisit(book, pack, 'adventure', id, { ...king, status: 'victory' }));
    }
    for (const currentNodeId of ['fk_secret_vault', 'fk_sunken_temple']) {
      const side = recordVisit(blank, pack, 'classic', id, { ...view, currentNodeId });
      expect(side.discoveries).toContainEqual([id, 'area', currentNodeId]);
      expectTranslated(side);
    }
  });

/** 거점에서 정한 순서를 유지해 서로 다른 네 성채를 고르는 조합을 한 번씩 만든다. */
function fourCitadels(entrances: string[], taken: string[] = []): string[][] {
  if (taken.length === 4) return [taken];
  return entrances.flatMap(/** 남은 입구 중 이번에 고른 입구 뒤에서만 이어 간다. */
    (id, index) => fourCitadels(entrances.slice(index + 1), [...taken, id]));
}

it('일곱 군주의 사연은 선택한 성채에서만 열리고 네 인장 조합마다 전쟁의 결말이 남는다',
  /** 양쪽 모드에서 실제 지도에 있는 일곱 입구와 마왕의 옥좌를 대조한다. */
  () => {
    const id = 'seven_citadels';
    const graph = pack.scenarios.get(id)?.graph;
    if (!graph) throw new Error('성채 지도 누락');
    const entrances = graph.edges.flatMap(/** 거점에서 인장 없이 갈 수 있는 성채만 고른다. */
      edge => edge.fromNodeId === graph.startNodeId && !edge.requiredSealCount ? [edge.toNodeId] : []);
    const routes = fourCitadels(entrances);
    expect(routes).toHaveLength(35);
    for (const lang of ['ko', 'en'] as const) {
      const motives = entrances.map(/** 각 성채에서 보이는 군주의 사연이다. */ place => sceneLine([id, 'area', place], lang));
      expect(new Set(motives).size).toBe(7);
    }
    const view = { ...win, status: 'playing', classId: 'warrior', gateSealed: true, relicCollected: false } as const;
    for (const mode of ['adventure', 'classic'] as const) {
      for (const route of routes) {
        let book = blank;
        for (const currentNodeId of route) book = recordVisit(book, pack, mode, id, { ...view, currentNodeId });
        const throne = { ...view, currentNodeId: 'sc_demon_throne' };
        book = recordVisit(book, pack, mode, id, throne);
        expect(book.discoveries).not.toContainEqual([id, 'finding', '']);
        book = recordVisit(book, pack, mode, id, { ...throne, gateSealed: false });
        expect(book.victories).toEqual([]);
        book = recordVisit(book, pack, mode, id, { ...throne, status: 'victory', gateSealed: false });
        const found = book.discoveries.flatMap(/** 가지 않은 세 곳은 목록에 없어야 한다. */
          ([, , place]) => entrances.includes(place) ? [place] : []);
        expect(found).toEqual(route);
        expect(book.discoveries).toContainEqual([id, 'finding', '']);
        expect(book.discoveries).toContainEqual([id, 'ending', '']);
        expectTranslated(book);
      }
    }
  });

it('열 전장 중 종탑에서만 진격의 종이 울리고 회수 뒤 사망해도 실제 탈출 전에는 결말이 없다',
  /** 전장마다 같은 상호작용 표시를 쓰는 장치와 마력원을 구분한다. */
  () => {
    const id = 'hell_stroll';
    const total = pack.scenarios.get(id)?.totalFloors;
    if (!total) throw new Error('지옥 마실 누락');
    const view = { ...win, classId: 'warrior', status: 'playing', relicCollected: false } as const;
    let book = blank;
    for (let currentFloor = 1; currentFloor <= total; currentFloor++) {
      const arrival = { ...view, currentFloor, gateSealed: currentFloor === total };
      book = recordVisit(book, pack, 'adventure', id, arrival);
      expect(book.discoveries).toContainEqual([id, 'area', String(currentFloor)]);
      if (currentFloor >= total) break;
      const used = { ...arrival, relicCollected: true };
      expect(sceneAt(pack, id, used)[1]).toBe(currentFloor === 2 ? 'bell' : 'area');
      book = recordVisit(book, pack, 'adventure', id, used);
    }
    expect(book.discoveries).not.toContainEqual([id, 'finding', '']);
    book = recordVisit(book, pack, 'adventure', id, view);
    expect(book.discoveries).toContainEqual([id, 'finding', '']);
    expect(book.discoveries).not.toContainEqual([id, 'return', '']);
    const carried = { ...view, relicCollected: true };
    book = recordVisit(book, pack, 'adventure', id, carried);
    const fallen = recordVisit(book, pack, 'adventure', id, { ...carried, status: 'defeat' });
    expect(fallen.discoveries).toContainEqual([id, 'return', '']);
    expect(fallen.discoveries).not.toContainEqual([id, 'ending', '']);
    expect(fallen.victories).toEqual([]);
    const escaped = recordVisit(fallen, pack, 'adventure', id, { ...carried, status: 'victory' });
    expect(escaped.discoveries).toContainEqual([id, 'ending', '']);
    expect(parseChronicle(escaped, pack, 'adventure')).toEqual(escaped);
    expectTranslated(escaped);
  });
