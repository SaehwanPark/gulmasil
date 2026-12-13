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
  const view = () => observeExperimentalClock(state, pack).observation;
  function submit(intent: ClockIntent) {
    const at = state.timeMs;
    const input = { command: 'submit', at, intent } as const;
    const advance = { command: 'advance', at: at + (intent.kind === 'field' ? 650 : 350) } as const;
    const result = replayClock(state, [input, advance], pack);
    if (!result.ok) throw new Error(JSON.stringify([view().zoneName, view().player.pos, intent, result.reason]));
    inputs.push(input, advance);
    state = result.state;
  }
  function walk(dir: Direction, count: number) {
    for (let i = 0; i < count; i++) submit({ kind: 'move', dir });
  }
  function travel(target: string) {
    const portal = view().portalHere;
    if (portal?.targetNodeId !== target) throw new Error('관문 누락 ' + target + JSON.stringify(view().player.pos));
    submit({ kind: 'portal', action: { type: 'travel_portal', portalId: portal.id } });
    if (view().currentNodeId !== target) throw new Error('지역 전환 실패 ' + target);
  }
  function investigate() {
    walk('w', 1);
    checkpoints.push(state);
    const option = view().encounterChoicesHere[0];
    if (!option) throw new Error('조사 대상 누락');
    submit({ kind: 'field', action: { type: 'interact', choiceId: option.id } });
    walk('e', 1);
  }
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
