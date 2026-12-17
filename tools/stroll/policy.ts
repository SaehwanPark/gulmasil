import { getLineCoords } from '../../src/engine/fov.ts';
import { previewSkill } from '../../src/application/skillPreview.ts';
import { primaryAttack } from '../../src/application/clockLoot.ts';
import { z } from 'zod';
import type { replayClock } from '../../src/application/clockReplay.ts';
import type { observeExperimentalClock } from '../../src/application/experimentalClock.ts';
import { groundWaypoint } from '../../src/application/ground.ts';
import { eyeHeight, groundHeight } from '../../src/engine/elevation.ts';
import { DIRECTIONS, offsetCoord, type Coord } from '../../src/engine/types.ts';

export const scenario = z.enum(['practice_02', 'practice_01', 'practice_04', 'practice_10', 'practice_03', 'practice_08']);
export const hero = z.enum(['warrior', 'ranger', 'pyromancer', 'rogue', 'paladin', 'goblin_archer', 'orc', 'fire_elemental']);
export const policy = z.enum(['basic', 'tactical', 'instant', 'stand', 'wait', 'cover']);
export const trial = z.strictObject({
  scenarioId: scenario, classId: hero, seed: z.string().trim().min(1).max(256), policy,
});
export type Trial = z.infer<typeof trial>;
type Frame = ReturnType<typeof observeExperimentalClock>;
type View = Frame['observation'];
type Inputs = Parameters<typeof replayClock>[1][number][];
const rad = Math.PI / 180;

/** 지연은 다음 갱신 전에 끝나는 단일 반응 모형이다. 오차 위상은 게임 RNG와 독립이다. */
export function settings(mode: Trial['policy']) {
  const instant = mode === 'instant';
  return {
    version: 2, mode, sampleMs: 150, delayMs: instant ? 0 : 120,
    horizontalDegrees: instant ? 360 : 96, verticalDegrees: instant ? 180 : 74,
    radiansPerSecond: instant ? null : 3, aimAmplitude: .025, phaseStep: 1.3,
    timeoutMs: 30000, stallMs: 4500,
    knowledge: 'entry + observed objective + public terrain', skills: mode === 'tactical' || mode === 'cover' ? ['shield_bash', 'piercing_shot', 'flame_nova', 'acid_flask', 'holy_smite'] : [],
  };
}

type Settings = ReturnType<typeof settings>;
/** 두 공개 좌표 사이의 직선거리를 칸 단위로 구한다. */
const distance = (a: Coord, b: Coord) => Math.hypot(b.x - a.x, b.y - a.y);
/** 북쪽을 0으로 시계 방향의 목표 방위각을 라디안으로 구한다. */
const bearing = (a: Coord, b: Coord) => Math.atan2(b.x - a.x, a.y - b.y);
/** 한 바퀴 경계를 넘는 각도 차를 짧은 회전 방향으로 정규화한다. */
const angle = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
/** 축별 회전량을 양방향에서 같은 한도로 제한한다. */
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** 화면 근사는 공개 몸체 중심의 방위와 고도만 거른다. 윤곽에는 ID·역할을 붙이지 않는다. */
export function perceive(v: View, config: Settings) {
  const gaze = v.gaze ?? { yaw: 0, pitch: 0 };
  const height = groundHeight(v.ground, v.position) + eyeHeight;
  const bodies = [...v.visibleEnemies, ...(v.outlines ?? [])];
  return bodies.flatMap(/** 몸체 중심의 방위와 고도를 시야 범위와 대조하고 식별된 적에만 위협 우선순위를 준다. */ body => {
    const d = distance(v.position, body.pos);
    const yaw = bearing(v.position, body.pos);
    const foot = 'foot' in body ? body.foot : groundHeight(v.ground, body.pos) + (body.lift ?? 0);
    const pitch = Math.atan2(foot + .65 - height, d);
    if (config.mode !== 'instant' && (Math.abs(angle(yaw - gaze.yaw)) > config.horizontalDegrees * rad / 2 ||
      Math.abs(pitch - gaze.pitch) > config.verticalDegrees * rad / 2)) return [];
    const enemy = 'id' in body ? body : undefined;
    const danger = enemy?.warning?.danger || enemy?.role === 'ranged';
    return [{ pos: body.pos, d, yaw, pitch, enemy, priority: (config.mode === 'tactical' || config.mode === 'cover') && danger ? 0 : 1 }];
  }).sort(/** 우선순위가 같으면 가까운 몸체부터 조준한다. */ (a, b) => a.priority - b.priority || a.d - b.d);
}

/** 알려진 지상 칸만 탐색한다. 목표가 아직 멀면 도달 가능한 가장 가까운 지점으로 향한다. */
function detour(v: View, goal: Coord) {
  const origin = v.player.pos;
  const steps = [{ pos: origin, first: origin }];
  const visited = new Set([origin.x + ',' + origin.y]);
  let best = steps[0];
  for (const step of steps) {
    if (!best || distance(step.pos, goal) < distance(best.pos, goal)) best = step;
    if (distance(step.pos, goal) < .5) break;
    const neighbors = DIRECTIONS.map(
      /** 현재 탐색 칸에서 한 걸음씩 갈 수 있는 이웃 좌표를 만든다. */
      dir => offsetCoord(step.pos, dir))
      .sort(/** 우회 후보 중 목표와 가까운 이웃부터 검사한다. */ (a, b) => distance(a, goal) - distance(b, goal));
    for (const next of neighbors) {
      if (v.tiles[next.y]?.[next.x] === 'fire_trap') continue;
      const key = next.x + ',' + next.y;
      if (visited.has(key)) continue;
      const via = groundWaypoint(v.tiles, v.ground, step.pos, next);
      if (!via) continue;
      visited.add(key);
      const first = Number.isInteger(via.x) && Number.isInteger(via.y) ? via : next;
      steps.push({ pos: next, first: step.pos === origin ? first : step.first });
    }
  }
  return best && best.pos !== origin ? best.first : goal;
}

/** 공개된 원거리 위협에 대해 한 걸음 안에서 벽이 사선을 끊는 곳을 찾는다. */
function shelter(v: View, threat: Coord) {
  const source = { x: Math.round(threat.x), y: Math.round(threat.y) };
  for (const dir of DIRECTIONS) {
    const to = offsetCoord(v.player.pos, dir);
    if (v.tiles[to.y]?.[to.x] === 'fire_trap' || !groundWaypoint(v.tiles, v.ground, v.player.pos, to)) continue;
    if (getLineCoords(source, to).some(p => v.tiles[p.y]?.[p.x] === 'wall')) return to;
  }
}

export interface Memory { readonly home: Coord; readonly objective?: Coord | undefined }

/** 공개 장면 한 장에서 명령을 확정한다. 지연 중에는 새 표적이나 회복 상태를 다시 읽지 않는다. */
export function decide(frame: Frame, memory: Memory, config: Settings) {
  const { observation: v, timeMs } = frame;
  const at = timeMs + config.delayMs;
  const inputs: Inputs = [];
  const targets = perceive(v, config);
  const enemy = targets[0];
  const p = v.position;
  const exit = v.tiles.flatMap(
    /** 관찰된 지도에서 출구가 있는 행을 탐색한다. */
    (row, y) => row.flatMap(
      /** 공개된 탈출 계단만 목표 좌표로 바꾼다. */
      (tile, x) => tile === 'stairs_exit' ? [{ x, y }] : []))[0];
  const landmark = v.court?.find(
    /** 유물 획득 전에는 종을, 획득 후에는 문을 이정표로 삼는다. */
    c => c.kind === (v.relicCollected ? 'gate' : 'bell'));
  const objective = v.relicCollected ? exit ?? landmark ?? (v.street === 'market' || v.hall === 'heart' ? memory.home : undefined)
    : v.visibleRelicPos ?? landmark ?? memory.objective;
  const action = v.relicHere ? 'pickup' : v.relicCollected && v.onStairs === 'exit' ? 'use_exit' : undefined;
  const goal = enemy?.pos ?? objective ?? { x: p.x, y: 0 };
  const gaze = v.gaze ?? { yaw: 0, pitch: 0 };
  const error = config.aimAmplitude * Math.sin((1 + timeMs / config.sampleMs) * config.phaseStep);
  const desired = (enemy?.yaw ?? bearing(p, goal)) + (enemy ? error : 0);
  const limit = config.radiansPerSecond === null ? Math.PI : config.radiansPerSecond * config.sampleMs / 1000;
  const yaw = gaze.yaw + clamp(angle(desired - gaze.yaw), limit);
  const pitch = clamp(gaze.pitch + clamp((enemy?.pitch ?? 0) - gaze.pitch, limit), 1.25);
  const melee = primaryAttack(v.classId).kind === 'melee';
  const stop = enemy && enemy.d <= (melee ? 1.15 : 3.5);
  const tactical = config.mode === 'tactical' || config.mode === 'cover';
  const cover = config.mode === 'cover' && enemy?.enemy?.warning?.danger && enemy.enemy.role === 'ranged'
    ? shelter(v, enemy.pos) : undefined;
  const move = cover ? bearing(p, cover) : action || stop || config.mode === 'stand' ? null : bearing(p, tactical ? detour(v, goal) : goal);
  if (config.mode !== 'wait' && !frame.pendingTravel) {
    inputs.push({ command: 'look', yaw, pitch, at }, { command: 'steer', yaw: move, at });
    if (timeMs >= frame.playerReadyAt) {
      if (action && v.heading === null) inputs.push({ command: 'submit', intent: { kind: action }, at });
      else if (!action && enemy && Math.abs(angle(yaw - enemy.yaw)) < .15 && (!melee || enemy.d < 2.6)) {
        const target = { x: p.x + Math.sin(yaw) * enemy.d, y: p.y - Math.cos(yaw) * enemy.d };
        const skill = v.skills.find(
          /** 적의 상체가 보여도 바닥을 지정할 수 없는 곳이면 기본 공격으로 남긴다. 지연 뒤의 관찰은 쓰지 않는다. */
          s => config.skills.includes(s.id) && s.usableNow && enemy.d <= s.range + (s.id === 'holy_smite' ? .35 : 0) &&
            (s.id !== 'flame_nova' && s.id !== 'acid_flask' || !previewSkill(v, s, target).error));
        if (skill?.id === 'flame_nova' || skill?.id === 'acid_flask') {
          inputs.push({ command: 'submit', intent: { kind: 'cast', skillId: skill.id, target }, at });
        } else if (skill) {
          inputs.push({ command: 'submit', intent: { kind: 'aim', attack: 'skill', skillId: skill.id, yaw, pitch }, at });
        } else inputs.push({ command: 'primary', down: true, at }, { command: 'primary', down: false, at });
      }
    }
  }
  return { inputs, memory: { ...memory, objective }, targets, cover };
}
