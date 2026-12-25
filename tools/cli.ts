import { supportsMode } from '../src/application/scenarioAccess.ts';
import { GameSession } from '../src/application/session.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import {
  formatDeathCause,
  type Direction,
  type GameAction,
} from '../src/engine/index.ts';
import { renderPlayerAsciiMap } from './player-ascii-map.ts';

/** 방향 약칭과 명령 별칭을 클래식 행동으로 읽는다. 해석하지 못한 토큰은 null로 돌려준다. */
function parseCommandToken(token: string): GameAction | null {
  const t = token.trim().toLowerCase();
  const dirAliases: Record<string, Direction> = {
    n: 'n',
    ne: 'ne',
    e: 'e',
    se: 'se',
    s: 's',
    sw: 'sw',
    w: 'w',
    nw: 'nw',
    up: 'n',
    down: 's',
    left: 'w',
    right: 'e',
  };
  const dir = dirAliases[t];
  if (dir) return { type: 'move', dir };
  if (t === 'wait' || t === '.') return { type: 'wait' };
  if (t === 'exit' || t === 'use_exit' || t === '>' || t === 'descend') {
    return { type: 'descend' };
  }
  if (t === '<' || t === 'ascend') return { type: 'ascend' };
  if (t === 'pickup' || t === 'g') return { type: 'pickup' };
  const shootMatch = /^shoot:(\d+),(\d+)$/.exec(t);
  if (shootMatch) {
    return {
      type: 'shoot',
      target: { x: Number(shootMatch[1]), y: Number(shootMatch[2]) },
    };
  }
  return null;
}

/** 클래식에서 지원하는 시나리오로 세션을 열고 거부 내역과 최종 관찰을 JSON 또는 문자 지도로 출력한다. */
function main(): void {
  const args = process.argv.slice(2);
  let seed = 'abyss-0';
  let scenarioId = 'deep_campaign';
  let classId = 'warrior';
  let commandsRaw = '';
  let jsonMode = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--seed' && args[i + 1]) {
      seed = args[i + 1]!;
      i += 1;
    } else if (arg === '--scenario' && args[i + 1]) {
      scenarioId = args[i + 1]!;
      i += 1;
    } else if (arg === '--class' && args[i + 1]) {
      classId = args[i + 1]!;
      i += 1;
    } else if (arg === '--commands' && args[i + 1]) {
      commandsRaw = args[i + 1]!;
      i += 1;
    } else if (arg === '--json') {
      jsonMode = true;
    }
  }

  const content = getNodeContentPack();
  if (!supportsMode(content.scenarios.get(scenarioId), 'classic')) {
    process.stderr.write('지원하지 않는 클래식 시나리오입니다. 모험은 pnpm run experiment:clock을 사용하세요.\n');
    process.exitCode = 1;
    return;
  }
  const session = new GameSession(
    seed,
    content,
    undefined,
    scenarioId,
    classId,
  );
  const tokens = commandsRaw
    ? commandsRaw.split(',').map(
      /** 쉼표로 분리한 명령마다 양끝 공백을 제거해 빈 항목을 걸러낼 수 있게 한다. */
      (s) => s.trim()).filter(Boolean)
    : [];

  const rejections: Array<{ token: string; reason: string; message: string }> = [];

  for (const token of tokens) {
    const action = parseCommandToken(token);
    if (!action) {
      rejections.push({
        token,
        reason: 'invalid_command',
        message: `알 수 없는 명령 토큰: ${token}`,
      });
      continue;
    }
    const res = session.act(action);
    if (!res.ok) {
      rejections.push({
        token,
        reason: res.reason,
        message: res.message,
      });
    }
  }

  const obs = session.observe();
  if (jsonMode) {
    process.stdout.write(
      JSON.stringify({ observation: obs, rejections }, null, 2) + '\n',
    );
    return;
  }

  process.stdout.write(
    `[굴마실 CLI] 시드=${obs.seed} | 턴=${obs.turn} | 상태=${obs.status} | HP=${obs.player.hp}/${obs.player.maxHp} | 최대층=${obs.maxFloorReached}/${obs.totalFloors}\n`,
  );
  if (obs.runSummary) {
    const causeText =
      obs.runSummary.outcome === 'defeat'
        ? ` | 사인=${formatDeathCause(obs.runSummary.deathCause)}`
        : '';
    process.stdout.write(
      `[종료 요약] 결과=${obs.runSummary.outcome} | 직업=${obs.runSummary.className} Lv.${obs.runSummary.level}${causeText}\n`,
    );
  }
  process.stdout.write(renderPlayerAsciiMap(obs, '/') + '\n');
  if (rejections.length > 0) {
    process.stdout.write(`거부된 명령: ${JSON.stringify(rejections)}\n`);
  }
}

main();
