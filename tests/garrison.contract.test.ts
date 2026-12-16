import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { startAdventure } from '../src/application/experimentalClock.ts';
import { getNodeContentPack } from '../src/content/nodePack.ts';
import { practices } from '../src/content/stroll.ts';
import { createNewRun } from '../src/engine/step.ts';
import { run } from '../tools/stroll/run.ts';
import { travel } from '../tools/stroll/travel.ts';

const pack = getNodeContentPack();

it('성문 감사에서 종족과 규칙을 생략하면 현행 전장 전용 세 종족을 실행한다', () => {
  const output = execFileSync(process.execPath, [
    '--import', 'tsx', 'tools/clock-audit.ts', '--seed', 'audit-0', '--scenario', 'practice_01',
    '--policy', 'aggressive', '--delay', '0',
  ], { encoding: 'utf8' });
  const { rules } = startAdventure(createNewRun('audit-0', pack, undefined, 'practice_01', 'orc'), pack);
  const trial = z.object({ hero: z.string(), rules: z.literal(rules) });
  const heroes = output.trim().split('\n').map(line => trial.parse(JSON.parse(line)).hero);
  expect(heroes.sort()).toEqual(['fire_elemental', 'goblin_archer', 'orc']);
});

it.each(['court-1', 'court-2'])('%s 전편과 연습은 같은 부대·보급을 쓰며 이전 규칙의 배치는 유지된다', seed => {
  const start = createNewRun(seed, pack, undefined, 'hell_stroll', 'orc');
  const old = startAdventure(start, pack, 25).game.floors;
  const floors = startAdventure(start, pack).game.floors;
  expect(old.map(f => f.enemies.length)).toEqual([1, 9, 1, 2, 1, 1, 1, 1, 1, 1]);
  for (const [index, stage] of practices.entries()) {
    const practice = createNewRun(seed, pack, undefined, stage.id, 'orc');
    const field = startAdventure(practice, pack).game.floors[0];
    const floor = floors[index];
    if (!field || !floor) throw new Error(stage.id);
    expect(field.enemies).toEqual(floor.enemies);
    expect(field.groundItems).toEqual(floor.groundItems);
    expect(field.respawnEnabled).toBe(false);
    // 공통 최소 경험치 1점 외의 추가 경험치·금화가 붙는 적은 배치하지 않는다.
    expect(floor.enemies.every(e => e.xpValue === 0)).toBe(true);
  }
});

it.each([
  ['orc', 'battle_axe', 'plate_armor'],
  ['goblin_archer', 'composite_bow', 'ranger_cloak'],
  ['fire_elemental', 'crimson_staff', 'scholar_robe'],
] as const)('%s는 보상 왕복 뒤 지키는 부대가 남아도 장비를 바꿔 입고 탈출한다', (classId, weapon, armor) => {
  const { summary, state } = travel({ route: 'bonus', classId, seed: 'route-1', aim: 'body' }, pack);
  expect(summary.stop).toBe('victory');
  expect(summary.stages.slice(0, 10).map(stage => stage.level)).toEqual([1, 2, 2, 2, 3, 3, 4, 4, 4, 5]);
  expect(summary.departures.slice(0, 9).every(stage => stage.remaining && stage.remaining > 0)).toBe(true);
  expect(summary.stages[7]?.weapon).toBe(weapon);
  expect(summary.stages[8]?.armor).toBe(armor);
  expect(summary.stages[9]).toMatchObject({ xp: 300, gold: 0, weapon, armor });
  const pickups = state.publicEvents.filter(e => e.type === 'item_picked_up').map(e => e.itemId);
  expect(pickups).toContain('court-bonus');
  expect(new Set(pickups).size).toBe(pickups.length);
});

it.each(['orc', 'goblin_archer', 'fire_elemental'] as const)('%s는 시장 지붕을 도약 없이 걸어 인장을 회수하고 돌아온다', classId => {
  const result = run({ scenarioId: 'practice_04', seed: 'court-1', classId, policy: 'basic' }, pack);
  expect(result.summary.stop).toBe('victory');
  expect(result.inputs.some(input => input.command === 'jump')).toBe(false);
  const start = result.samples[0]?.pos;
  if (!start) throw new Error('시장 진입 누락');
  expect(result.samples.some(({ pos }) => pos.y < start.y - 11 && Math.abs(pos.x - start.x) < 2)).toBe(true);
});
