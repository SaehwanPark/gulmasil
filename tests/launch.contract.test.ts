import { withAdventureProbe } from '../src/content/probe.ts';
import { decodeAdventure, encodeAdventure } from '../src/application/adventureSave.ts';
import { GameSession } from '../src/application/session.ts';
import { serializeSave } from '../src/engine/save.ts';
import { expect, it } from 'vitest';
import { openClockSession } from '../src/application/clockSession.ts';
import { parseLaunch } from '../src/application/launch.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';

const content = getNodeContentPack();

it('두 모드의 주소와 모험 세션이 다섯 직업에 같은 시나리오 경계를 적용한다', () => {
  for (const scenario of content.scenarios.keys()) {
    const supported = ['mist_march', 'deep_gauntlet', 'deep_campaign', 'crypt_relic', 'golden_abyss', 'forgotten_kingdom', 'seven_citadels'].includes(scenario);
    for (const hero of content.classes.keys()) {
      const seed = 'choice';
      const query = new URLSearchParams({ mode: 'classic', scenario, hero, seed });
      const run = { classId: hero, scenarioId: scenario, seed };
      expect(parseLaunch(query, content)).toEqual(content.scenarios.get(scenario)?.classic === false ? undefined : { mode: 'classic', ...run });
      query.set('mode', 'adventure');
      expect(parseLaunch(query, content)).toEqual(supported ? { mode: 'adventure', ...run } : undefined);
      const session = openClockSession({
        schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: content.version,
        inputs: [], timeMs: 0, ...run,
      }, content, false);
      expect(session?.state.game.scenarioId).toBe(supported ? scenario : undefined);
    }
  }
});

const record = {
  schema: 1, mode: 'adventure', version: '2.18.1', contentVersion: '1.1.5.2.4.1',
  seed: 'arrow-46', scenarioId: 'deep_gauntlet', classId: 'ranger', timeMs: 300,
  inputs: [
    { command: 'submit', at: 0, intent: { kind: 'aim', attack: 'shoot', yaw: 0, pitch: -.11 } },
    { command: 'advance', at: 300 },
  ],
};

it('검증 팩의 모험 전용 시나리오는 클래식 시작·재시작·복원과 이전 팩에서 거부한다', () => {
  const pack = withAdventureProbe(content);
  const scenario = pack.scenarios.get('adventure_probe');
  if (!scenario) throw new Error('검증 장면 누락');
  expect(content.scenarios.has(scenario.id)).toBe(false);
  const query = new URLSearchParams({ scenario: scenario.id, mode: 'classic' });
  expect(parseLaunch(query, pack)).toBeUndefined();
  query.set('mode', 'adventure');
  expect(parseLaunch(query, pack)?.scenarioId).toBe(scenario.id);
  const probe = { ...record, scenarioId: scenario.id };
  expect(openClockSession(probe, pack, false)).toBeUndefined();
  const session = openClockSession({ ...probe, version: ENGINE_VERSION, contentVersion: pack.version }, pack, false);
  if (!session) throw new Error('검증 모험 시작 실패');
  expect(openClockSession(session.save, content, false)).toBeUndefined();
  const raw = encodeAdventure(session.state, 0, 0);
  expect(decodeAdventure(raw, pack)?.state.game.scenarioId).toBe(scenario.id);
  expect(decodeAdventure(raw, content)).toBeUndefined();
  expect(() => new GameSession('probe', pack, undefined, scenario.id)).toThrow('클래식');
  const classic = new GameSession('keep', pack);
  const before = classic.observe();
  expect(() => classic.reset('probe', undefined, scenario.id)).toThrow('클래식');
  expect(classic.loadSave(serializeSave(session.state.game)).ok).toBe(false);
  expect(classic.observe()).toEqual(before);
});

it.each([
  ['2.32.1', '1.1.6.3.6.1', 14],
  ['2.31.0', '1.1.6.3.6.1', 14],
  ['2.30.0', '1.1.6.3.6.1', 14],
  ['2.29.0', '1.1.5.2.5.1', 14],
  ['2.18.1', '1.1.5.2.4.1', 14],
  ['2.8.5', '1.1.4.2.3.1', 8],
] as const)('%s 기록과 저장은 같은 시각의 전투와 규칙을 복원한다', (version, contentVersion, rules) => {
  const session = openClockSession({ ...record, version, contentVersion }, content, false);
  if (!session) throw new Error('이전 기록 복원 실패');
  const { state, save } = session;
  expect(state.rules).toBe(rules);
  expect(openClockSession(save, content, false)?.state).toEqual(state);
  const raw = encodeAdventure({ ...state, game: { ...state.game, version, contentVersion } }, 0, 0);
  const restored = decodeAdventure(raw, content);
  expect(restored?.state).toMatchObject({ rules, paused: true, timeMs: 300, publicEvents: state.publicEvents });
  expect(restored?.state.game.player).toEqual(state.game.player);
  expect(decodeAdventure(raw.replace(contentVersion, 'unknown'), content)).toBeUndefined();
});

it('미지원 입력 버전과 팩을 거부한다', () => {
  expect(openClockSession({ ...record, version: '9.9.9' }, content, false)).toBeUndefined();
  expect(openClockSession({ ...record, contentVersion: 'unknown' }, content, false)).toBeUndefined();
});

it('전편과 연습은 모험의 세 종족으로만 시작하고 검증 팩 기록과 섞지 않는다', () => {
  const probe = withAdventureProbe(content);
  for (const scenarioId of ['hell_stroll', 'practice_01', 'practice_10']) {
    for (const classId of ['goblin_archer', 'orc', 'fire_elemental']) {
      const query = new URLSearchParams({ mode: 'classic', scenario: scenarioId, hero: classId });
      expect(parseLaunch(query, content)).toBeUndefined();
      query.set('mode', 'adventure');
      expect(parseLaunch(query, content)).toMatchObject({ scenarioId, classId });
      const run = { ...record, version: ENGINE_VERSION, scenarioId, classId, timeMs: 0, inputs: [] };
      for (const [pack, other] of [[probe, content], [content, probe]] as const) {
        const session = openClockSession({ ...run, contentVersion: pack.version }, pack, false);
        if (!session) throw new Error('전장 시작 실패');
        expect(openClockSession(session.save, other, false)).toBeUndefined();
        expect(decodeAdventure(encodeAdventure(session.state), other)).toBeUndefined();
      }
    }
  }
});
