import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { stringify } from 'yaml';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { buildContentPack } from '../src/content/schema.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { journal } from '../src/application/journal.ts';

/** 단서 시나리오와 결합할 기본 정의 한 종류를 UTF-8로 읽는다. */
const base = (name: string) => readFileSync(new URL('../content/base/' + name + '.yaml', import.meta.url), 'utf8');
const destinations = ['channel', 'cache'];
const sites = destinations.map(/** 두 곁길마다 숲 입구와 레버 해결 조건을 지정한다. */ destination => ({
  entrance: 'forest', destination, rumor: '서쪽 물길', report: '물레방아 아래',
  solution: { node: destination, encounter: 'lever', choice: 'read' },
}));
const sources = ['rumor', 'report'].map(
  /** 광산의 소문과 문서가 두 목적지를 가리키도록 한다. */
  kind => ({ node: 'mine', encounter: kind, choice: 'read', kind, destinations }));
const nodes = ['mine', 'forest', ...destinations].map(/** 출구가 있는 숲과 단서·레버가 있는 지역을 만든다. */ id => ({
  id, name: id, isExit: id === 'forest', enemyBudget: 0, hazardBudget: 0,
  encounterIds: id === 'mine' ? ['rumor', 'report'] : id === 'forest' ? [] : ['lever'],
}));
/**
 * 왕복 여부와 단서 목적지를 바꾼 네 지역 팩을 조립한다.
 * @throws 왕복할 수 없는 단서라면 콘텐츠 검증이 실패한다.
 */
function load(oneWay = false, targets = destinations) {
  const edges = ['forest', ...destinations].map(/** 광산에서 숲을 거쳐 두 곁길로 갈 경계를 만든다. */ id => ({
    id, fromNodeId: id === 'forest' ? 'mine' : 'forest', toNodeId: id, label: id, bidirectional: !oneWay || id !== 'forest',
  }));
  const graph = { startNodeId: 'mine', nodes, edges, clues: { sites, sources: sources.map(
    /** 두 출처에 실험할 목적지 목록을 적용한다. */
    s => ({ ...s, destinations: targets })) } };
  const scenario = { id: 'probe', classic: false, adventure: true, name: '시험', description: '지도',
    totalFloors: 4, relicFloor: 4, relicName: '지도', relicRequired: false, encounterIds: [], graph };
  const encounters = ['report', 'rumor', 'lever'].map(/** 소문·문서·레버에 비용 없는 조사 선택을 둔다. */ id => ({
    id, name: id, description: id, targetFloor: 1,
    choices: [{ id: 'read', label: '조사', hpCost: 0, staminaCost: 0, xpReward: 0 }],
  }));
  return buildContentPack({ statusesYaml: base('statuses'), skillsYaml: base('skills'), enemiesYaml: base('enemies'),
    classesYaml: base('classes'), itemsYaml: base('items'), scenariosYaml: stringify({ version: 6, scenarios: [scenario], encounters }) });
}

const pack = load();
const clues = pack.scenarios.get('probe')?.graph?.clues;
if (!clues) throw new Error('단서 누락');

it('편도 경계와 없는 곁길로 보내는 단서를 거부한다', /** 귀환이 불가능하거나 존재하지 않는 곁길을 단서가 지시해선 안 된다. */ () => {
  expect(/** 숲에서 광산으로 돌아갈 수 없게 만든다. */ () => load(true)).toThrow('왕복');
  expect(/** 정의에 없는 곁길을 단서에 연결한다. */ () => load(false, ['missing'])).toThrow('왕복');
});

/** 가방을 채우고 발밑의 측량도를 읽어 600ms까지의 입력과 전후 상태를 돌려준다. */
function read(seed: string) {
  const game = createNewRun(seed, pack, undefined, 'probe');
  const floor = getCurrentFloorState(game);
  const item = game.player.inventory[0];
  const encounter = floor.encounters.find(/** 시작 칸에 옮길 측량도를 찾는다. */ e => e.defId === 'report');
  if (!item || !encounter) throw new Error('측량도 또는 초기 물품 누락');
  const inventory = Array.from({ length: 12 },
    /** 초기 물품을 서로 구분되는 열두 개로 복제한다. */
    (_, i) => ({ ...item, id: 'bag-' + i }));
  const initial = createExperimentalClock({ ...game, player: { ...game.player, inventory },
    floors: [{ ...floor, encounters: [{ ...encounter, pos: game.player.pos }] }] });
  const inputs = clockTrace.parse([
    { command: 'submit', at: 0, intent: { kind: 'field', action: { type: 'interact', choiceId: 'read' } } },
    { command: 'advance', at: 600 },
  ]);
  const result = replayClock(initial, inputs, pack);
  if (!result.ok) throw new Error(result.reason);
  return { initial, inputs, state: result.state };
}

it('만석에서 읽은 지도는 새 지역 생성과 물품 교환 없이 복원되며 시드별 목적지가 다르다',
  /** 여덟 시드에서 단서 목적지의 변화와 가방·층 보존, 저장과 재생 일치를 검사한다. */
  () => {
    const targets = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const { initial, inputs, state } = read('map-' + i);
      const before = structuredClone(state);
      const view = observeExperimentalClock(state, pack).observation;
      expect(view.journal).toMatchObject([{ status: 'report', hint: '물레방아 아래' }]);
      expect(view.journal?.[0]).not.toHaveProperty('entrance');
      expect(view.encounterHere).toBeNull();
      expect(state.game.player.inventory).toEqual(initial.game.player.inventory);
      expect(state.lootIds).toBeUndefined();
      expect(state.game.floors).toHaveLength(1);
      const restored = decodeAdventure(encodeAdventure(state, 0, 0), pack);
      if (!restored) throw new Error('복원 실패');
      expect(observeExperimentalClock(restored.state, pack).observation.journal).toEqual(view.journal);
      expect(replayClock(initial, inputs, pack)).toMatchObject({ ok: true, state });
      expect(state).toEqual(before);
      for (const fact of view.journal ?? []) targets.add(fact.destination);
    }
    expect(targets).toEqual(new Set(destinations));
  });

it('먼저 확인한 입구와 해결 기록은 나중에 소문과 문서를 더해도 하나로 남는다',
  /** 소문에서 발견·해결로 이어진 기록이 출처를 합쳐도 후퇴하지 않아야 한다. */
  () => {
    const { state } = read('map-0');
    const mine = getCurrentFloorState(state.game);
    const entry = mine.encounters[0];
    const gate = mine.portals?.[0];
    if (!entry || !gate) throw new Error('입구 누락');
    const data = { ...clues, sources: clues.sources.map(
      /** 두 출처가 같은 수로를 가리키도록 고정한다. */
      s => ({ ...s, destinations: ['channel'] })) };
    const forest = { ...mine, nodeId: 'forest', portals: [{ ...gate, targetNodeId: 'channel', pos: state.game.player.pos }] };
    const rumor = { ...mine, encounters: [{ ...entry, defId: 'rumor', name: '주민' }] };
    const both = { ...mine, encounters: [...mine.encounters, ...rumor.encounters] };
    const channel = { ...mine, nodeId: 'channel', encounters: [{ ...entry, defId: 'lever' }] };
    expect(journal({ ...state.game, floors: [rumor] }, data)).toMatchObject([{ status: 'rumor', hint: '서쪽 물길' }]);
    expect(journal({ ...state.game, floors: [forest] }, data)).toMatchObject([{ status: 'found', entrance: state.game.player.pos }]);
    expect(journal({ ...state.game, floors: [forest, channel, both] }, data)).toMatchObject([
      { status: 'solved', sources: [{ source: '주민' }, { source: 'report' }] },
    ]);
  });
