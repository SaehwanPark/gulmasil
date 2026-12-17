import { heroFor } from '../src/content/heroes.ts';
import { supportsMode } from '../src/application/scenarioAccess.ts';
import { clockTrace, replayLimit } from '../src/application/clockReplay.ts';
import { openClockSession, runClockBatch, type ClockSession } from '../src/application/clockSession.ts';
import { observeExperimentalClock } from '../src/application/experimentalClock.ts';
import { ENGINE_VERSION } from '../src/engine/step.ts';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { GameActionSchema, GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { isPlayerTrailEvent } from '../src/engine/index.ts';
import { renderPlayerAsciiMap } from './player-ascii-map.ts';

/** 클래식의 플레이어 관찰에서 진행·장비·가시 대상과 문자 지도를 추려 MCP 응답을 구성한다. */
function compactObservation(obs: ReturnType<GameSession['observe']>) {
  return {
    version: obs.version,
    seed: obs.seed,
    turn: obs.turn,
    status: obs.status,
    floor: `${obs.currentFloor}/${obs.totalFloors}`,
    currentNodeId: obs.currentNodeId,
    isHub: obs.isHub,
    gateSealed: obs.gateSealed,
    collectedSeals: obs.collectedSeals,
    visitedNodeIds: obs.visitedNodeIds,
    visiblePortals: obs.visiblePortals,
    portalHere: obs.portalHere,
    maxFloorReached: obs.maxFloorReached,
    defeatedBossIds: obs.defeatedBossIds,
    deathCause: obs.deathCause,
    observedBoss: obs.observedBoss,
    runSummary: obs.runSummary,
    equipmentPreviews: obs.equipmentPreviews,
    visibleShop: obs.visibleShop,
    shopHere: obs.shopHere,
    pendingBossReward: obs.pendingBossReward,
    gold: obs.gold,
    reforgeEnabled: obs.reforgeEnabled,
    reforgeShards: obs.reforgeShards,
    visibleForge: obs.visibleForge,
    forgeHere: obs.forgeHere,
    visibleEncounters: obs.visibleEncounters,
    encounterHere: obs.encounterHere,
    encounterChoicesHere: obs.encounterChoicesHere,
    visibleTelegraphs: obs.visibleTelegraphs,
    skills: obs.skills,
    mapSize: { width: obs.mapWidth, height: obs.mapHeight },
    player: {
      ...obs.player,
      stats: obs.stats,
      effectiveAttack: obs.effectiveAttack,
      effectiveMeleePower: obs.effectiveMeleePower,
      effectiveRangedPower: obs.effectiveRangedPower,
      effectiveSpellPower: obs.effectiveSpellPower,
      effectiveDefense: obs.effectiveDefense,
      effectiveFireResist: obs.effectiveFireResist,
      effectivePoisonResist: obs.effectivePoisonResist,
      canShoot: obs.canShoot,
      shootRange: obs.shootRange,
    },
    visibleEnemies: obs.visibleEnemies,
    visibleGroundItems: obs.visibleGroundItems,
    onStairs: obs.onStairs,
    onExit: obs.onExit,
    recentEvents: obs.recentEvents,
    legalActions: obs.legalActions,
    asciiMap: renderPlayerAsciiMap(obs, '!'),
  };
}

/** 구조화된 모험 결과를 JSON 텍스트로 보내고 도구 실패 여부를 별도로 전달한다. */
function clockReply(value: unknown, isError = false) {
  return { isError, content: [{ type: 'text' as const, text: JSON.stringify(value) }] };
}

/** 서버별로 독립된 클래식 세션과 모험 시계를 유지하며 시작·명령·저장·조회 도구를 등록한다. */
export function createGulmasilMcpServer(): McpServer {
  const sessions = new Map<string, GameSession>();
  const clocks = new Map<string, ClockSession>();
  const pack = getNodeContentPack();
  let nextSessionCounter = 1;
  const server = new McpServer({
    name: 'gulmasil',
    version: '0.1.0',
  });

  server.tool(
    'new_run',
    '지정한 시드, 시나리오, 직업으로 새로운 굴마실 던전 런 세션을 생성합니다.',
    {
      mode: z.enum(['classic', 'adventure']).default('classic'),
      seed: z.string().trim().min(1).max(256).default('abyss-0'),
      scenarioId: z.string().min(1).default('deep_campaign'),
      classId: z.string().min(1).default('warrior'),
    },
    /** 시나리오와 직업·모드 조합을 검증하고 새 세션 ID와 최초 관찰을 반환한다. */
    async ({ seed, scenarioId, classId, mode }) => {
      if (!heroFor(pack, scenarioId, classId) || !supportsMode(pack.scenarios.get(scenarioId), mode)) return clockReply({ reason: 'invalid_run' }, true);
      const sessionId = `session-${nextSessionCounter}`;
      nextSessionCounter += 1;
      if (mode === 'adventure') {
        const clock = openClockSession({ schema: 1, mode, version: ENGINE_VERSION, contentVersion: pack.version,
          seed, scenarioId, classId, inputs: [], timeMs: 0 }, pack, false);
        if (!clock) return clockReply({ reason: 'invalid_run' }, true);
        clocks.set(sessionId, clock);
        return clockReply({ sessionId, mode, observation: observeExperimentalClock(clock.state, pack) });
      }
      const session = new GameSession(
        seed,
        pack,
        undefined,
        scenarioId,
        classId,
      );
      sessions.set(sessionId, session);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { sessionId, observation: compactObservation(session.observe()) },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool('advance_time', '모험 세션의 시각별 명령을 순서대로 적용하고 지정한 절대 ms까지 진행합니다.', {
    sessionId: z.string().min(1), targetMs: z.number().int().nonnegative(), inputs: clockTrace.default([]),
  }, /** 모험 입력 묶음을 목표 밀리초까지 적용하고 성공한 세션만 기존 ID에 반영한다. */ async ({ sessionId, targetMs, inputs }) => {
    const clock = clocks.get(sessionId);
    if (!clock) return clockReply({ reason: 'no_clock' }, true);
    const result = runClockBatch(clock, inputs, targetMs, pack);
    if (!result.ok) return clockReply(result, true);
    clocks.set(sessionId, result.session);
    return clockReply(observeExperimentalClock(result.session.state, pack));
  });

  server.tool('export_replay', '모험 세션의 저장용 입력 기록을 반환합니다.', {
    sessionId: z.string().min(1),
  }, /** 모험의 저장용 입력 이력을 돌려주며 시계가 없는 ID는 거부한다. */ async ({ sessionId }) => {
    const clock = clocks.get(sessionId);
    return clock ? clockReply(clock.save) : clockReply({ reason: 'no_clock' }, true);
  });

  server.tool('restore_replay', '기록을 검증하고 별도 모험 세션에 정지 상태로 복원합니다.', {
    save: z.string().min(1).max(replayLimit.saveChars),
  }, /** 저장 JSON을 검증하고 성공하면 기존 세션을 보존한 채 새 ID로 정지 상태를 복원한다. */ async ({ save }) => {
    let raw: unknown;
    try {
      raw = JSON.parse(save);
    } catch {
      return clockReply({ reason: 'invalid_save' }, true);
    }
    const clock = openClockSession(raw, pack, true);
    if (!clock) return clockReply({ reason: 'invalid_save' }, true);
    const sessionId = `session-${nextSessionCounter++}`;
    clocks.set(sessionId, clock);
    return clockReply({ sessionId, observation: observeExperimentalClock(clock.state, pack) });
  });

  server.tool(
    'observe',
    '플레이어 시점의 현재 던전 관찰 상태를 반환합니다 (숨겨진 정보 제외).',
    {
      sessionId: z.string().min(1),
    },
    /** 시간을 전진시키지 않고 해당 모드의 플레이어 관찰을 반환한다. */
    async ({ sessionId }) => {
      const clock = clocks.get(sessionId);
      if (clock) return clockReply(observeExperimentalClock(clock.state, pack));
      const session = sessions.get(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(compactObservation(session.observe()), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'legal_actions',
    '현재 턴에 실행 가능한 행동 목록을 반환합니다.',
    {
      sessionId: z.string().min(1),
    },
    /** 현재 관찰에 공개된 모드별 허용 행동을 조회한다. */
    async ({ sessionId }) => {
      const clock = clocks.get(sessionId);
      if (clock) return clockReply(observeExperimentalClock(clock.state, pack).observation.legalActions);
      const session = sessions.get(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(session.legalActions(), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'act',
    '세션에 단일 플레이어 행동을 전달하고 결과 및 갱신된 관찰을 반환합니다.',
    {
      sessionId: z.string().min(1),
      action: GameActionSchema,
    },
    /** 클래식 한 명령의 공개 사건이나 거부 사유를 돌려주고 모험은 시각 입력 도구로 안내한다. */
    async ({ sessionId, action }) => {
      const clock = clocks.get(sessionId);
      if (clock) return clockReply({ reason: 'use_advance_time' }, true);
      const session = sessions.get(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      const res = session.act(action);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: res.ok,
                ...(res.ok
                  ? { events: res.events.filter(isPlayerTrailEvent) }
                  : { reason: res.reason, message: res.message }),
                observation: compactObservation(res.observation),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    'get_events',
    '커서 이후 발생한 도메인 이벤트 목록을 조회합니다.',
    {
      sessionId: z.string().min(1),
      cursor: z.number().int().min(0).default(0),
    },
    /** 주어진 커서부터 조회할 수 있는 사건과 다음 조회 위치를 돌려준다. */
    async ({ sessionId, cursor }) => {
      const clock = clocks.get(sessionId);
      if (clock) return clockReply({ events: clock.state.publicEvents.slice(cursor), nextCursor: clock.state.publicEvents.length });
      const session = sessions.get(sessionId);
      if (!session) {
        return {
          isError: true,
          content: [{ type: 'text', text: `세션을 찾을 수 없습니다: ${sessionId}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(session.getPlayerEvents(cursor), null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'end_run',
    '세션을 종료하고 메모리에서 정리합니다.',
    {
      sessionId: z.string().min(1),
    },
    /** 메모리에 유지한 세션을 제거하고 해당 ID의 존재 여부를 알린다. */
    async ({ sessionId }) => {
      const deleted = clocks.delete(sessionId) || sessions.delete(sessionId);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ sessionId, ended: deleted }),
          },
        ],
      };
    },
  );

  return server;
}

/** 이 프로세스의 MCP 도구를 표준 입출력 전송에 연결한다. */
async function main(): Promise<void> {
  const server = createGulmasilMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  process.argv[1]?.endsWith('mcp-server.ts');

if (isEntryPoint) {
  main().catch(/** 서버 시작 실패를 표준 오류에 남기고 코드 1로 종료한다. */ (err: unknown) => {
    process.stderr.write(`MCP 서버 오류: ${String(err)}\n`);
    process.exit(1);
  });
}
