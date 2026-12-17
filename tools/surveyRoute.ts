import { replayClock, type clockInput } from '../src/application/clockReplay.ts';
import { observeExperimentalClock, startAdventure, type ClockIntent } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { createNewRun } from '../src/engine/step.ts';
import type { Direction } from '../src/engine/types.ts';
import type { z } from 'zod';

/** 길을 미리 아는 정책. 관문과 조우 ID는 발밑에서 확인하고 실패한 입력에서 멈춘다. */
export function surveyRoute(seed: string, read: boolean, forestFirst: boolean, rules?: Parameters<typeof startAdventure>[2]) {
  const pack = getNodeContentPack();
  let state = startAdventure(createNewRun(seed, pack, undefined, 'mist_march'), pack, rules);
  const checkpoints: (typeof state)[] = [];
  const inputs: z.infer<typeof clockInput>[] = [];
  /** 조사 시점의 관문과 선택지를 플레이어 관찰에서 읽는다. */
  const view = () => observeExperimentalClock(state, pack).observation;
  /**
   * 현장 행동은 650ms, 그 밖은 350ms 진행해 명령과 경과 입력을 함께 기록한다.
   * @throws Error - 재생이 거부되면 지역·위치·명령과 원인을 알린다.
   */
  function submit(intent: ClockIntent) {
    const at = state.timeMs;
    const input = { command: 'submit', at, intent } as const;
    const advance = { command: 'advance', at: at + (intent.kind === 'field' ? 650 : 350) } as const;
    const result = replayClock(state, [input, advance], pack);
    if (!result.ok) throw new Error(JSON.stringify([view().zoneName, view().player.pos, intent, result.reason]));
    inputs.push(input, advance);
    state = result.state;
  }
  /** 미리 정한 동선의 한 구간을 같은 방향의 개별 입력으로 재생한다. */
  function walk(dir: Direction, count: number) {
    for (let i = 0; i < count; i++) submit({ kind: 'move', dir });
  }
  /**
   * 발밑 관문의 연결과 이동 후 실제 지역을 모두 확인한다.
   * @throws Error - 관문이 없거나 다른 지역으로 전환한 경우.
   */
  function travel(target: string) {
    const portal = view().portalHere;
    if (portal?.targetNodeId !== target) throw new Error('관문 누락 ' + target + JSON.stringify(view().player.pos));
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: portal.id } });
    if (view().currentNodeId !== target) throw new Error('지역 전환 실패 ' + target);
  }
  /** 서쪽 조사 칸의 선택 직전에 복원 지점을 남기고 첫 선택을 실행한다. */
  function investigate() {
    walk('w', 1);
    checkpoints.push(state);
    const option = view().encounterChoicesHere[0];
    if (!option) throw new Error('조사 대상 누락');
    submit({ kind: 'field', action: { type: 'interact', choiceId: option.id } });
    walk('e', 1);
  }
  /** 마을을 거쳐 은광에 방문하고 지정한 경우에만 측량도를 읽은 뒤 출발지로 돌아온다. */
  function mine() {
    travel('road');
    walk('n', 17);
    travel('village');
    walk('n', 10);
    walk('w', 6);
    walk('n', 7);
    walk('e', 6);
    travel('silver');
    if (read) investigate();
    walk('e', 7);
    travel('village');
    walk('e', 7);
    walk('s', 7);
    walk('w', 7);
    walk('s', 10);
    walk('e', 7);
    travel('road');
    walk('s', 17);
    walk('e', 7);
    travel('border');
  }
  /** 숲과 수로의 조사 동선을 완료하고 다음 비교를 위해 국경으로 돌아온다. */
  function forest() {
    travel('forest');
    walk('n', 17);
    travel('channel');
    investigate();
    walk('e', 7);
    travel('forest');
    walk('s', 17);
    walk('e', 7);
    travel('border');
  }
  walk('n', 17);
  if (forestFirst) {
    walk('w', 7);
    forest();
    walk('e', 7);
    mine();
  } else {
    mine();
    walk('w', 7);
    forest();
  }
  return { inputs, state, checkpoints, journal: view().journal };
}
