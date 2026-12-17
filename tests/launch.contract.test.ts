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

it('두 모드의 주소와 모험 세션이 다섯 직업에 같은 시나리오 경계를 적용한다',
  /** 직업과 시나리오 조합별로 주소 해석과 세션 생성에서 같은 지원 여부가 나오는지 본다. */
  () => {
    for (const scenario of content.scenarios.keys()) {
      const classic = ['deep_gauntlet', 'deep_campaign', 'crypt_relic', 'golden_abyss', 'forgotten_kingdom', 'seven_citadels'].includes(scenario);
      for (const hero of content.classes.keys()) {
        const seed = 'choice';
        const query = new URLSearchParams({ mode: 'classic', scenario, hero, seed });
        const run = { classId: hero, scenarioId: scenario, seed };
        expect(parseLaunch(query, content, true)).toEqual(!classic ? undefined : { mode: 'classic', ...run });
        query.set('mode', 'adventure');
        expect(parseLaunch(query, content, true)).toEqual({ mode: 'adventure', ...run });
        const session = openClockSession({
          schema: 1, mode: 'adventure', version: ENGINE_VERSION, contentVersion: content.version,
          inputs: [], timeMs: 0, ...run,
        }, content, false);
        expect(session?.state.game.scenarioId).toBe(scenario);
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

it('검증 팩의 모험 전용 시나리오는 클래식 시작·재시작·복원과 이전 팩에서 거부한다',
  /** 모험 전용 시나리오가 클래식의 새 실행이나 기존 상태 교체에 쓰이지 않는지 검사한다. */
  () => {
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
    expect(
      /** 모험 전용 ID를 클래식 생성자에 직접 넘겨 초기 거부를 관찰한다. */
      () => new GameSession('probe', pack, undefined, scenario.id)).toThrow('클래식');
    const classic = new GameSession('keep', pack);
    const before = classic.observe();
    expect(
      /** 실행 중 모험 전용 ID로 초기화하려 할 때 거부를 확인한다. */
      () => classic.reset('probe', undefined, scenario.id)).toThrow('클래식');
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
] as const)('%s 기록과 저장은 같은 시각의 전투와 규칙을 복원한다',
  /** 같은 전투 시점의 입력 재생과 저장 복원이 동일한 규칙과 관찰을 만드는지 비교한다. */
  (version, contentVersion, rules) => {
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

it('미지원 입력 버전과 팩을 거부한다', /** 유효한 입력의 버전과 콘텐츠만 바꿔 호환성 거부를 분리한다. */ () => {
  expect(openClockSession({ ...record, version: '9.9.9' }, content, false)).toBeUndefined();
  expect(openClockSession({ ...record, contentVersion: 'unknown' }, content, false)).toBeUndefined();
});

it('전편과 연습은 모험의 다섯 직업과 이전 종족의 직접 진입을 지원하고 검증 팩 기록과 섞지 않는다',
  /** 정식 전편·연습에서 직업 허용 목록과 검증 전용 팩의 저장 경계를 함께 확인한다. */
  () => {
    const probe = withAdventureProbe(content);
    for (const scenarioId of ['hell_stroll', 'practice_01', 'practice_10']) {
      for (const classId of [...content.classes.keys(), 'goblin_archer', 'orc', 'fire_elemental']) {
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

it.each(['classic', 'adventure'])('%s의 기본 주소는 1화이며 단기 주소는 설정 동의가 필요하다',
  /** 명시적 시나리오와 플레이어가 지정한 직업·시드를 단기 설정과 함께 확인한다. */
  mode => {
    const query = new URLSearchParams({ mode, hero: 'ranger', seed: 'crypt-1728' });
    expect(parseLaunch(query, content)).toEqual({ mode, classId: 'ranger', scenarioId: 'deep_campaign', seed: 'crypt-1728' });
    for (const scenarioId of ['crypt_relic', 'deep_gauntlet']) {
      query.set('scenario', scenarioId);
      query.set('test', '1');
      expect(parseLaunch(query, content)).toBeUndefined();
      expect(parseLaunch(query, content, true)).toEqual({ mode, classId: 'ranger', scenarioId, seed: 'crypt-1728' });
    }
  });
