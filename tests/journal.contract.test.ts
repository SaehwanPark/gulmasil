import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { stringify } from 'yaml';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { clockTrace, replayClock } from '../src/application/clockReplay.ts';
import { createExperimentalClock, observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { buildContentPack } from '../src/content/schema.ts';
import { createNewRun, getCurrentFloorState } from '../src/engine/step.ts';
import { journal } from '../src/application/journal.ts';

const base = (name: string) => readFileSync(new URL('../content/base/' + name + '.yaml', import.meta.url), 'utf8');
const destinations = ['channel', 'cache'];
const sites = destinations.map(destination => ({
  entrance: 'forest', destination, rumor: '서쪽 물길', report: '물레방아 아래',
  solution: { node: destination, encounter: 'lever', choice: 'read' },
}));
const sources = ['rumor', 'report'].map(kind => ({ node: 'mine', encounter: kind, choice: 'read', kind, destinations }));
const nodes = ['mine', 'forest', ...destinations].map(id => ({
  id, name: id, isExit: id === 'forest', enemyBudget: 0, hazardBudget: 0,
  encounterIds: id === 'mine' ? ['rumor', 'report'] : id === 'forest' ? [] : ['lever'],
}));
function load(oneWay = false, targets = destinations) {
  const edges = ['forest', ...destinations].map(id => ({
    id, fromNodeId: id === 'forest' ? 'mine' : 'forest', toNodeId: id, label: id, bidirectional: !oneWay || id !== 'forest',
  }));
  const graph = { startNodeId: 'mine', nodes, edges, clues: { sites, sources: sources.map(s => ({ ...s, destinations: targets })) } };
  const scenario = { id: 'probe', classic: false, adventure: true, name: '시험', description: '지도',
    totalFloors: 4, relicFloor: 4, relicName: '지도', relicRequired: false, encounterIds: [], graph };
  const encounters = ['report', 'rumor', 'lever'].map(id => ({
    id, name: id, description: id, targetFloor: 1,
    choices: [{ id: 'read', label: '조사', hpCost: 0, staminaCost: 0, xpReward: 0 }],
  }));
  return buildContentPack({ statusesYaml: base('statuses'), skillsYaml: base('skills'), enemiesYaml: base('enemies'),
    classesYaml: base('classes'), itemsYaml: base('items'), scenariosYaml: stringify({ version: 6, scenarios: [scenario], encounters }) });
}

const pack = load();
const clues = pack.scenarios.get('probe')?.graph?.clues;
if (!clues) throw new Error('단서 누락');

it('편도 경계와 없는 곁길로 보내는 단서를 거부한다', () => {
  expect(() => load(true)).toThrow('왕복');
  expect(() => load(false, ['missing'])).toThrow('왕복');
});

function read(seed: string) {
  const game = createNewRun(seed, pack, undefined, 'probe');
  const floor = getCurrentFloorState(game);
  const item = game.player.inventory[0];
  const encounter = floor.encounters.find(e => e.defId === 'report');
  if (!item || !encounter) throw new Error('측량도 또는 초기 물품 누락');
  const inventory = Array.from({ length: 12 }, (_, i) => ({ ...item, id: 'bag-' + i }));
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

it('만석에서 읽은 지도는 새 지역 생성과 물품 교환 없이 복원되며 시드별 목적지가 다르다', () => {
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

it('먼저 확인한 입구와 해결 기록은 나중에 소문과 문서를 더해도 하나로 남는다', () => {
  const { state } = read('map-0');
  const mine = getCurrentFloorState(state.game);
  const entry = mine.encounters[0];
  const gate = mine.portals?.[0];
  if (!entry || !gate) throw new Error('입구 누락');
  const data = { ...clues, sources: clues.sources.map(s => ({ ...s, destinations: ['channel'] })) };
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
