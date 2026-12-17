import type { GameStatus } from '../engine/types.ts';
import { z } from 'zod';
import type { ContentPack } from '../content/schema.ts';
import { full } from '../content/stroll.ts';
import { heroFor } from '../content/heroes.ts';
import type { Launch } from './launch.ts';
import { episode, episodes, type Episode } from './episodes.ts';
import { supportsMode } from './scenarioAccess.ts';

export type Mode = Launch['mode'];

/** 클래식도 원래 화 번호를 사용한다. 미지원 화는 다음 목적지와 분모에서 제외한다. */
export function itinerary(pack: ContentPack, mode: Mode) {
  return episodes.filter(/** 실제 팩이 해당 모드에서 제공하는 화만 남긴다. */ id => supportsMode(pack.scenarios.get(id), mode));
}

const episodeId = z.enum(episodes);
const credit = z.tuple([episodeId, z.string().min(1)]);
const entry = z.tuple([episodeId, z.enum(['opening', 'finding', 'bell', 'return', 'ending', 'area']), z.string()]);
const schema = z.strictObject({
  lastClass: z.string().nullable(),
  victories: z.array(credit).max(48),
  discoveries: z.array(entry).max(256),
});
export type Chronicle = z.infer<typeof schema>;
export type Discovery = z.infer<typeof entry>;

/** 직업과 지역의 실재 여부까지 확인한다. 손상된 기록은 빈 기록으로 덮지 않는다. */
export function parseChronicle(raw: unknown, pack: ContentPack, mode: Mode): Chronicle | undefined {
  const result = schema.safeParse(raw);
  if (!result.success) return;
  const data = result.data;
  const ids = itinerary(pack, mode);
  const pairs = new Set<string>();
  if (data.lastClass !== null && !pack.classes.has(data.lastClass)) return;
  for (const [id, hero] of data.victories) {
    const key = id + '/' + hero;
    if (!ids.includes(id) || !heroFor(pack, id, hero) || pairs.has(key)) return;
    pairs.add(key);
  }
  for (const [id, scene, place] of data.discoveries) {
    if (!ids.includes(id)) return;
    if (scene === 'ending' && !data.victories.some(/** 결말에는 실제 완주 기록이 필요하다. */ ([won]) => won === id)) return;
    if ((scene === 'return' || scene === 'bell') && id !== 'hell_stroll') return;
    if (scene !== 'area') {
      if (place !== '') return;
      continue;
    }
    const sc = pack.scenarios.get(id);
    if (!sc) return;
    if (sc.graph ? !sc.graph.nodes.some(/** 방문할 수 있는 지역 ID만 허용한다. */ node => node.id === place)
      : !Number.isInteger(Number(place)) || String(Number(place)) !== place || Number(place) < 1 || Number(place) > sc.totalFloors) return;
  }
  return data;
}

/** 같은 화·직업의 승리는 한 번만 집계한다. 다른 원정의 전투 상태를 저장하지 않는다. */
export function addVictory(book: Chronicle, id: Episode, hero: string): Chronicle {
  if (book.victories.some(/** 동일 직업으로 이미 완주한 화인지 확인한다. */ ([other, who]) => other === id && who === hero)) return book;
  return { ...book, victories: [...book.victories, [id, hero]] };
}

/** 장면을 다시 보거나 이전 저장을 복원해도 이미 얻은 발견은 유지한다. */
export function remember(book: Chronicle, discovery: Discovery): Chronicle {
  const [id, scene, place] = discovery;
  if (book.discoveries.some(/** 같은 화 안에서 장면과 장소가 모두 같아야 같은 발견이다. */
    ([other, kind, key]) => other === id && scene === kind && place === key)) return book;
  return { ...book, discoveries: [...book.discoveries, discovery] };
}

export interface JourneyView {
  readonly classId: string;
  readonly currentFloor: number;
  readonly currentNodeId: string | null;
  readonly gateSealed: boolean;
  readonly relicCollected: boolean;
  readonly status: GameStatus;
}

/** 관문이 열린 마지막 장소와 실제 탈출을 구분한다. 숨은 위치나 적 상태를 읽지 않는다. */
export function sceneAt(pack: ContentPack, id: Episode, view: JourneyView): Discovery {
  const sc = pack.scenarios.get(id);
  const last = sc?.graph ? sc.graph.nodes.some(
    /** 현재 도착한 지역이 출구 지역인지 확인한다. */
    node => node.id === view.currentNodeId && node.isExit) : view.currentFloor === sc?.totalFloors;
  if (view.status === 'victory') return [id, 'ending', ''];
  // 전장마다 다른 장치에 같은 회수 표시를 쓴다. 종탑에서만 종을 울린 기록을 연다.
  if (id === 'hell_stroll' && full[view.currentFloor - 1]?.course === 'court' && view.relicCollected) {
    return [id, 'bell', ''];
  }
  if (last && !view.gateSealed) {
    if (id === 'hell_stroll' && view.relicCollected) return [id, 'return', ''];
    return [id, 'finding', ''];
  }
  return [id, 'area', view.currentNodeId ?? String(view.currentFloor)];
}

/** 한 화면에서 처음 확인한 사실만 누적한다. 중간 화 직행은 앞 화의 기록을 만들지 않는다. */
export function recordVisit(book: Chronicle, pack: ContentPack, mode: Mode, scenario: string, view: JourneyView) {
  const id = episode(scenario);
  if (!id || !itinerary(pack, mode).includes(id) || !heroFor(pack, id, view.classId)) return book;
  const lastClass = pack.classes.has(view.classId) ? view.classId : book.lastClass;
  const current = lastClass === book.lastClass ? book : { ...book, lastClass };
  const opened = remember(current, [id, 'opening', '']);
  const discovered = remember(opened, sceneAt(pack, id, view));
  return view.status === 'victory' ? addVictory(discovered, id, view.classId) : discovered;
}
