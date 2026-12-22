import { engagedByBow } from '../application/longbow.ts';
import { allowSave } from '../platform/saveInfo.ts';
import { message } from '../i18n/messages.ts';
import { inEnglish, label, tr } from '../i18n/presentation.ts';
import { identified, remember, type Sighting } from './sightings.ts';
import { contact } from './contact.ts';
import { interaction } from './interaction.ts';
import { practiceStage } from '../content/stroll.ts';
import { primaryAttack } from '../application/clockLoot.ts';
import { jumpInput } from '../application/jump.ts';
import { resolveLoot, setBagLimit } from '../application/clockLoot.ts';
import { flightMs, type Flight } from './stairs.ts';
import { projectilePath } from '../application/projectile.ts';
import { contacts, type Direct } from '../application/direct.ts';
import { cell, motionMs } from '../application/motion.ts';
import { relativeArrow } from './threats.ts';
import { position, trackReactions, type Reactions, trackWalks, type Walks } from './walk.ts';
import { trapDialogTab } from '../ui/dialogFocus.ts';
import { combatKeys, defaults, effectMix, inputCode, keyName, loadOptions, storeOptions, type Options } from './options.ts';
import { encodeAdventure, decodeAdventure } from '../application/adventureSave.ts';
import { adventureSlot, finishAdventure, storeAdventure } from '../platform/adventureStorage.ts';
import { buildRunRecord, formatDeathCause } from '../engine/records.ts';
import { decideAuto, type AutoPlan } from '../application/clockAuto.ts';
import { clockMovement, didPlayerTakeDamage, projectObservation } from '../application/session.ts';
import type { Launch } from '../application/launch.ts';
import {
  advanceExperimentalClock, canBufferAttack, cancelClockIntent, claimExperimentalReward, createExperimentalClock, startAdventure, observeExperimentalClock, turnView,
  holdPrimary, manageClock, type Management, type FieldAction, queueClockIntent, setExperimentalPaused, steer, submitClockIntent, type ClockIntent,
} from '../application/experimentalClock.ts';
import { createSound, bearing } from './sound.ts';
import { dashSpecOf, previewDashEndpoint } from '../application/playerDash.ts';
import { labMix, strikeAt, type DashPreviewFn, type Strike, type Mix } from './feel.ts';
import { signalScene } from './signalScene.ts';
import { aimFloor } from './aim.ts';
import { previewSkill, type Preview } from '../application/skillPreview.ts';
import { guidance, guidanceChanged } from './guidance.ts';
import type { Coord } from '../engine/types.ts';
import { pickTarget } from './target.ts';
import { getBrowserContentPack } from '../content/browserPack.ts';
import { distantScenery } from '../application/scenery.ts';
import { createNewRun, getCurrentFloorState } from '../engine/step.ts';
import { createCrypt, type ProjectedPopup, type View } from './crypt.ts';

const headings = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
const step = Math.PI / 4;
const defaultPitch = -0.11;
/** 시계 방향 방위각을 가장 가까운 여덟 방향으로 반올림하고 음수도 같은 순번으로 정규화한다. */
const heading = (yaw: number) => (Math.round(yaw / step) % 8 + 8) % 8;
const roles = { melee: tr('근접'), ranged: tr('원거리'), charger: tr('돌진'), summoner: tr('소환'), support: tr('지원'), area_control: tr('범위 공격') };
const moves = new Map([['KeyW', 0], ['KeyD', 2], ['KeyS', 4], ['KeyA', 6]]);
export interface Hud {
  view: View;
  pin: string | undefined;
  guide: ReturnType<typeof guidance>;
  trail: ReturnType<typeof createExperimentalClock>['trail'];
  fixture: boolean;
  fieldSigns: boolean;
  sightings: readonly Sighting[];
  atlasOpen: boolean;
  destination: Coord | undefined;
  packOpen: false | 'KeyI' | 'KeyK';
  choosing: boolean;
  saved: boolean;
  settings: Options;
  flash: boolean;
  preview: Preview | undefined;
  tactical: boolean;
  aiming: boolean;
  failedSlot: number | undefined;
  facing: number;
  paused: boolean;
  note: string;
  damage: string;
  hurt: number;
  focus: string;
  phase: string;
  progress: number | undefined;
  timeMs: number;
}

/** 벽시계의 정수 ms만 엔진에 전달한다. RAF는 확정된 좌표 사이의 그림만 보간한다. */
export function connect(
  canvas: HTMLCanvasElement,
  publish: (hud: Hud) => void,
  launch: Launch,
  restored?: ReturnType<typeof decodeAdventure>,
  original: string | null = null,
  onPopups?: (popups: readonly ProjectedPopup[]) => void,
) {
  const pack = getBrowserContentPack();
  const query = new URLSearchParams(location.search);
  const lab = !restored && query.get('lab') === '1';
  const hero = restored?.state.game.classId ?? launch.classId;
  const sound = createSound();
  let flight: Flight | undefined;
  let strike: Strike | undefined;
  let popupStrike: Strike | undefined;
  let hadPopups = false;
  let flurryPlayed = 0;
  let flurryForStart = -1;
  const seed = lab ? 'crypt-370' : launch.seed;
  const fixture = lab || restored ? undefined : signalScene(query.get('signals'), pack);
  const run = restored?.state.game ?? fixture ?? createNewRun(seed, pack, undefined, launch.scenarioId, hero,
    'adventure-' + crypto.getRandomValues(new Uint32Array(4)).join('-'));
  const practice = Boolean(practiceStage(run.scenarioId));
  let ownSlot = restored ? original : null;
  let saved = Boolean(restored);
  let completed = false;
  let state = restored?.state ?? setExperimentalPaused(startAdventure(run, pack), true);
  const fieldSigns = state.rules >= 56 || state.rules >= 36 && (practice || run.scenarioId === 'hell_stroll');
  const scene = createCrypt(canvas, fieldSigns);
  let snapshot = observeExperimentalClock(state, pack);
  let view = snapshot.observation;
  let atlas: { resume: boolean; locked: boolean } | undefined;
  let releasingPointer = false;
  /** 직접 요청한 해제의 비동기 알림은 지도를 닫고 시계를 재개한 뒤에도 도착할 수 있다. */
  function releasePointer() {
    if (document.pointerLockElement !== canvas) return;
    releasingPointer = true;
    document.exitPointerLock();
  }
  let destination: Coord | undefined;
  let pin: string | undefined;
  /** 최신 공개 관찰과 지도에 고정한 목적지에서 길 안내를 다시 구한다. */
  const directions = () => guidance(view, pin);
  let guide = directions();
  let yaw = restored?.yaw ?? (fixture ? 0 : lab ? -step : state.gaze?.yaw ?? -step);
  let pitch = restored?.pitch ?? (fixture ? -0.28 : state.gaze?.pitch ?? defaultPitch);
  let reactions: Reactions = new Map();
  let walks: Walks = new Map();
  let damage = '', damageUntil = 0;
  let auto: AutoPlan | undefined;
  let packOpen: Hud['packOpen'] = false;
  let feedback: { text: string; until: number } | undefined;
  let held = '', note = restored ? tr('저장된 모험 · 일시 정지') : tr('시계를 시작하려면 탐험을 선택하세요');
  const movement = new Set<string>();
  const sneakKeys = new Set<string>();
  let tap: { code: string; at: number } | undefined;
  /** 이동·잠행·짧은 누름 기억을 비우고 시계의 연속 조향을 해제한다. */
  function stopWalking() {
    movement.clear();
    sneakKeys.clear();
    tap = undefined;
    held = '';
    if (state.steering || state.sneakHeld) state = steer(state, null);
  }
  /** 유지 중인 이동 키를 현재 시선에 상대적인 방향으로 합친다. 이동 고정 중에도 잠행 입력은 반영한다. */
  function redirect() {
    const forward = Number(movement.has('KeyW')) - Number(movement.has('KeyS'));
    const right = Number(movement.has('KeyD')) - Number(movement.has('KeyA'));
    const fixed = state.rules >= 29 && state.pendingAction?.kind === 'travel';
    state = steer(state, !fixed && (forward || right) ? yaw + Math.atan2(right, forward) : null, sneakKeys.size > 0);
  }
  let last = performance.now();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let settings = lab ? defaults(reduced.matches) : loadOptions(reduced.matches);
  scene.setFov(settings.fov);
  let mix: Mix = lab ? labMix(settings.reduced) : effectMix(settings);
  /** 직업과 고정 장면에 맞는 기본 공격의 입력 코드를 결정한다. */
  function primary() {
    if (fixture) return 'KeyF';
    if (view.basicSpell) return 'Skill' + (view.skills.findIndex(
      /** 기본 주문이 현재 들어 있는 기술 칸을 찾는다. */
      s => s.id === view.basicSpell) + 1);
    return primaryAttack(hero).kind === 'ranged' ? 'KeyT' : 'KeyF';
  }
  let repeatSource: string | undefined;
  let failed: { slot: number; until: number } | undefined;
  let choosing = false;
  let selection: string | undefined;
  let cursor: Coord | undefined;
  let tactical = false;
  /** 선택 중인 기술 또는 준비 중인 시전의 공개 예상 범위를 구한다. */
  function preview() {
    const pending = snapshot.pendingCast;
    const skill = view.skills.find(
      /** 직접 선택을 우선하고 없으면 준비한 기술의 ID로 찾는다. */
      skill => skill.id === (selection ?? pending?.skillId));
    if (!skill) return undefined;
    const point = selection ? cursor ?? aimFloor(view, yaw, pitch) : pending?.kind === 'cast' ? pending.target : undefined;
    return previewSkill(view, skill, point);
  }
  /** 기술 선택과 바닥 커서, 전술 조준 모드를 함께 해제한다. */
  function clearSelection() {
    selection = undefined;
    cursor = undefined;
    tactical = false;
  }
  /** 입력 코드를 현재 시선 각도의 직접 공격으로 바꾼다. 지면·자신 대상은 따로 처리한다. */
  function aim(code: string): Direct | undefined {
    if (code === 'KeyF') return { kind: 'aim', attack: 'melee', yaw };
    if (code === 'KeyT') return { kind: 'aim', attack: 'shoot', yaw, pitch };
    const skill = view.skills[Number(code.slice(5)) - 1];
    if (skill && (!skill.aoe || skill.straight) && skill.target !== 'self') return { kind: 'aim', attack: 'skill', skillId: skill.id, yaw, pitch };
    return undefined;
  }
  /** 공개된 충돌 예측의 첫 대상만 반환하고 앞에 있는 익명 윤곽의 신원은 노출하지 않는다. */
  function predicted(intent: Direct) {
    const path = projectilePath(view, intent);
    if (path) {
      const first = path.impacts[0]?.enemy;
      return first && 'id' in first ? first : undefined;
    }
    const reach = intent.attack === 'skill' ? view.skills.find(
      /** 투사체 경로가 없을 때 접촉 검사에 쓸 기술 사거리를 찾는다. */
      s => s.id === intent.skillId)?.range : view.shootRange;
    const shape = intent.attack === 'melee' ? view.meleeArc : { reach: reach ?? 0, halfAngle: 0 };
    return contacts(view.tiles, view.position, intent.yaw, shape, view.visibleEnemies, view.ground, view.foot)[0];
  }
  /** 직접 조준 규칙이면 예상 접촉을 쓰고 구 규칙이나 실험실은 표적 선택 방식을 따른다. */
  function target(code: string) {
    const intent = aim(code);
    if (state.rules >= 3 && !lab && intent) {
      const enemy = predicted(intent);
      return enemy ? { intent, enemy } : undefined;
    }
    if (code === 'KeyF') return pickTarget(view, yaw, 'melee');
    if (code === 'KeyT') return pickTarget(view, yaw, 'shoot');
    return pickTarget(view, yaw, 'skill', view.skills[Number(code.slice(5)) - 1]?.id);
  }
  let sightings: Sighting[] = [];
  /** 정지 중에는 목격을 추가하지 않고 실제 시야각과 화면 비율로 확인한 적만 기억한다. */
  function updateSightings(deaths: readonly string[] = []) {
    if (!fieldSigns || state.paused) return;
    const seen = identified(view, { yaw, pitch, fov: settings.fov, aspect: canvas.clientWidth / canvas.clientHeight });
    sightings = remember(sightings, seen, view.position, state.timeMs, deaths);
  }
  /** 현재 관찰과 논리 시간으로 조준·피격·경로 표시를 계산해 장면과 HUD에 전달한다. */
  function show() {
    const attacking = strike && state.timeMs < strike.ready ? strike : undefined;
    const enemy = attacking && 'aim' in attacking && attacking.aim && state.timeMs < attacking.impactAt
      ? predicted(attacking.aim) : attacking ? view.visibleEnemies.find(
        /** 공격 연출이 참조할 적은 지금 보이는 목록에서만 찾는다. */
        e => e.id === (attacking.hits[0]?.id ?? attacking.targetId))
        : target(primary())?.enemy;
    const progress = attacking ? (state.timeMs - attacking.start) / (attacking.ready - attacking.start) : undefined;
    const ray = attacking && 'aim' in attacking ? attacking.aim : aim(primary());
    const impact = !enemy && view.outlines && ray ? projectilePath(view, ray)?.impacts[0]?.enemy : undefined;
    const name = impact && 'index' in impact ? view.bow ? tr('내 조준선 · 먼 적') : tr('먼 적 · 조준 중') : enemy && (!enemy.stature || enemy.id !== view.visibleBoss?.id) ? `${enemy.name} · ${roles[enemy.role ?? 'melee']} · HP ${enemy.hp}/${enemy.maxHp}` : '';
    const poise = enemy?.poise === 'staggered' ? ' ' + tr('· 경직 중') :
      enemy?.poise === 'braced' ? ' ' + tr('· 버팀') : '';
    const focus = name + poise;
    const phase = snapshot.pendingMelee || snapshot.pendingRanged ? (state.rules >= 19 && snapshot.primaryHeld ? tr('준비 중 · 방향 고정') : tr('준비 중'))
      : snapshot.playerReadyAt > state.timeMs ? tr('회복 중') : '';
    const area = preview();
    scene.mark(area);
    const flash = Boolean(!mix.off.includes('flash') && mix.level > 0.35 && strike?.hits.length &&
      state.timeMs >= strike.impactAt && state.timeMs < strike.impactAt + 100);
    const hurt = !mix.off.includes('flash') && mix.level > 0.35 && !state.paused && view.status === 'playing'
      ? Math.max(0, (damageUntil - state.timeMs - 200) / 350) : 0;
    publish({ view, sightings, atlasOpen: Boolean(atlas), destination, pin, guide, fieldSigns, trail: state.trail, failedSlot: failed && state.timeMs < failed.until ? failed.slot : undefined, saved, settings, flash, hurt, packOpen, choosing, fixture: Boolean(fixture), preview: area, tactical, aiming: Boolean(selection), damage: state.timeMs < damageUntil ? damage : '', facing: heading(yaw), paused: state.paused, note, focus, phase, progress, timeMs: state.timeMs });
  }
  /** 엔진을 다시 관찰해 직전 상태와 비교하고 소리·표시·자동 중단과 최초 종료 기록을 갱신한다. */
  function refresh(redraw = true) {
    const old = view;
    const before = snapshot;

    snapshot = observeExperimentalClock(state, pack);
    view = snapshot.observation;
    if (choosing && (old.currentFloor !== view.currentFloor || old.encounterHere?.id !== view.encounterHere?.id ||
      old.portalHere?.id !== view.portalHere?.id ||
      state.paused || view.pendingBossReward || view.lootChoice || view.status !== 'playing')) {
      choosing = false;
      if (!state.paused) canvas.focus();
    }
    if (old.currentFloor !== view.currentFloor) {
      pin = undefined;
      destination = undefined;
      sightings = [];
      popupStrike = undefined;
      if (hadPopups) { hadPopups = false; onPopups?.([]); }
    }
    if (guidanceChanged(old, view)) guide = directions();
    const dashPreview: DashPreviewFn = (skillId, aimYaw) => {
      const spec = dashSpecOf(pack.skills.get(skillId));
      if (!spec) return undefined;
      return {
        previewTo: previewDashEndpoint(view, spec.maxDistance, aimYaw),
        maxDistance: spec.maxDistance,
      };
    };
    strike = strikeAt(before, snapshot, strike, walks, dashPreview);
    if (strike?.hitEvents?.length && (!before.attack && snapshot.shot?.at !== before.shot?.at || before.attack && !snapshot.attack)) {
      popupStrike = strike;
    }
    walks = settings.reduced || state.rules >= 3 ? new Map() : trackWalks(old, view, walks, state.timeMs);
    if (view.grip && !old.grip) sound.step(view.biome, mix);
    if (view.court && view.relicCollected && !before.observation.relicCollected) {
      sound.bell(mix);
      note = tr('북문 개방 · 중앙 계단과 측면 통로 열림');
    }
    if (view.bow && view.bow.stage !== old.bow?.stage && (view.bow.stage !== 'reload' || old.bow?.stage === 'lock')) {
      sound.longbow(mix, .82 * Math.sin(view.bow.direction * Math.PI / 4 - yaw), view.bow.stage);
    }
    if (view.barrage && view.barrage.at !== old.barrage?.at) {
      sound.barrage(mix, view.barrage.pattern, view.barrage.stage === 'lock');
    }
    if (view.visibleBoss && view.visibleBoss.id !== before.observation.visibleBoss?.id) sound.play('heavy', mix, 'stone');
    for (const enemy of view.visibleEnemies) {
      const preparing = view.campaignCombat && enemy.warning?.duration && !enemy.rank && !enemy.form && !enemy.stature;
      if (!preparing && !enemy.stature && !enemy.flight && !enemy.wyvern && !enemy.retaliation && enemy.form !== 'duelist' && enemy.form !== 'mage') continue;
      const prior = old.visibleEnemies.find(
        /** 같은 적의 직전 높이와 회복 상태를 비교해 착지·날갯소리를 구분한다. */
        e => e.id === enemy.id);
      const pan = bearing(view.position, enemy.pos, yaw);
      if (preparing && enemy.warning && enemy.warning.impactAt !== prior?.warning?.impactAt) {
        if (enemy.warning.ranged) sound.play('bow', mix, undefined, pan);
        else sound.sword(mix, pan, 'grip');
      }
      if (enemy.retaliation && !enemy.retaliation.committed &&
        (prior?.retaliation?.until !== enemy.retaliation.until || prior.retaliation.committed)) sound.retaliation(mix, pan);
      if (enemy.form === 'mage') {
        if (enemy.barrier && !prior?.barrier) sound.orb(mix, pan, 'rise');
        if (enemy.recovering && prior?.barrier) sound.orb(mix, pan, 'fall');
        continue;
      }
      if (enemy.form === 'duelist') {
        if (enemy.cut && !enemy.cut.cutting && !prior?.cut) sound.sword(mix, pan, 'grip');
        if (enemy.cut?.cutting && !prior?.cut?.cutting || enemy.recovering && prior?.cut && !prior.cut.cutting) {
          sound.sword(mix, pan, 'draw');
        }
        if (enemy.recovering && !prior?.recovering) sound.sword(mix, pan, 'stop');
        continue;
      }
      if (enemy.wyvern?.phase === 'bite' && prior?.wyvern?.phase !== 'bite') sound.play('heavy', mix, undefined, pan);
      if (enemy.lift && (!prior?.lift || Math.floor(snapshot.timeMs / 700) !== Math.floor(before.timeMs / 700))) {
        sound.wings(mix, pan);
      }
      if (enemy.recovering && !prior?.recovering || prior?.lift && !enemy.lift) sound.play('heavy', mix, 'stone', pan);
    }
    const captain = view.visibleEnemies.find(/** 처음 관찰한 측면 준비 명령에만 효과음을 준다. */ e => e.order === '측면 준비' &&
      !old.visibleEnemies.some(
        /** 같은 개체의 같은 명령이 직전에도 표시됐다면 반복하지 않는다. */
        prev => prev.id === e.id && prev.order === e.order));
    if (captain) sound.play('heavy', mix, 'metal', bearing(view.position, captain.pos, yaw));
    if (view.visibleEnemies.some(
      /** 현재 시야에 지휘를 잃은 부하가 있는지 본다. */
      e => e.order === '지휘 상실') && !old.visibleEnemies.some(
      /** 지휘 상실 표시가 계속된 동안 효과음을 다시 내지 않는다. */
      e => e.order === '지휘 상실')) {
      sound.play('heavy', mix, 'stone');
    }
    const warning = view.visibleTelegraphs.find(
      /** 새 공격 예고 중 첫 표식의 방향으로 경고음을 낸다. */
      t => !old.visibleTelegraphs.some(
      /** 직전 관찰과 공격자 ID가 같으면 이어지는 예고로 본다. */
      prior => prior.actorId === t.actorId));
    if (warning) {
      const flyer = view.visibleEnemies.find(e => e.id === warning.actorId && e.flight);
      sound.play('spell', mix, undefined, bearing(view.position, flyer?.pos ?? warning.targetPos, yaw));
    }
    if (view.fire && view.fire.at !== old.fire?.at) {
      const source = view.fire.landing ?? view.fire.points[0];
      sound.play('spell', mix, view.fire.live ? 'stone' : undefined, source ? bearing(view.position, source, yaw) : 0);
    }
    const fired = snapshot.shot && snapshot.shot.at !== before.shot?.at;
    if (fired) sound.play('bow', mix);
    if (strike && !before.attack && snapshot.attack) {
      if (strike.cue) sound.skill(strike.cue, mix, false);
      else sound.play(strike.family, mix);
    }
    if (strike?.cue && strike.burst && before.attack && !snapshot.attack) {
      if (strike.dash) sound.dash(mix, strike.skillId === 'final_iaido');
      else if (!strike.hitEvents?.[0] || strike.hitEvents[0].count <= 1) {
        sound.skill(strike.cue, mix, true, bearing(strike.origin, strike.burst.center, yaw));
      }
    }
    const flurryHit = strike?.hitEvents?.[0];
    if (strike && before.attack && !snapshot.attack && flurryHit && flurryHit.count > 1) {
      flurryForStart = strike.start;
      flurryPlayed = 1;
      sound.flurry(mix, 0);
    }
    const resultNote = contact(before, snapshot);
    if (view.campaignCombat && resultNote?.projectile === 'wall') sound.play('bow', mix, 'stone');
    else if (view.campaignCombat && resultNote?.projectile === 'miss') sound.whiff(mix);
    if (strike && resultNote?.melee && !snapshot.attack) {
      strike = { ...strike, melee: resultNote.melee };
      if (resultNote.melee === 'miss') sound.whiff(mix);
    }
    if (strike && (fired || before.attack && !snapshot.attack) && strike.hits[0]) {
      const hit = strike.hits[0];
      const result = resultNote?.killed ? 'kill' : strike.melee === 'interrupt' ? 'interrupt' : undefined;
      sound.play(strike.family, mix, hit.material, bearing(view.position, hit.pos, yaw), result);
    }
    const count = snapshot.eventCount - before.eventCount;
    const recent = view.recentEvents.slice(Math.max(0, view.recentEvents.length - count)).reverse();
    const block = recent.find(e => e.type === 'barrier_blocked');
    if (block) {
      const mage = view.visibleEnemies.find(e => e.id === block.targetId);
      if (mage) sound.orb(mix, bearing(view.position, mage.pos, yaw), 'block');
    }
    const guardEvent = recent.find(e => e.type === 'guard_resolved');
    if (guardEvent?.type === 'guard_resolved') {
      if (guardEvent.style === 'deflect') sound.deflect(mix, guardEvent.result === 'perfect');
      else sound.justGuard(mix, guardEvent.result === 'perfect');
    }
    const previousMarks = sightings;
    updateSightings(recent.flatMap(
      /** 사망한 개체의 ID를 추려 목격 기억에서 지운다. */
      e => e.type === 'actor_died' ? [e.actorId] : []));
    const hits = recent.filter(e => e.type === 'attacked');
    const incoming = hits.filter(e => e.targetId === view.player.id);
    const crossfire = hits.filter(e => e.attackerId !== view.player.id && e.targetId !== view.player.id);
    const attackers = new Set(hits.filter(e => !e.isRanged || e.targetId === view.player.id).map(event => event.attackerId));
    // 빗나가도 공개된 준비가 끝까지 이어진 경우에만 팔을 내밀고 회수한다.
    if (view.campaignCombat && old.currentFloor === view.currentFloor) {
      for (const enemy of old.visibleEnemies) {
        const aim = enemy.warning;
        if (!aim?.duration || aim.impactAt > state.timeMs || enemy.form || enemy.stature || attackers.has(enemy.id)) continue;
        const current = view.visibleEnemies.find(e => e.id === enemy.id);
        if (!current || current.poise === 'staggered') continue;
        attackers.add(enemy.id);
        if (!aim.ranged) sound.whiff(mix);
      }
    }
    reactions = settings.reduced ? new Map() : trackReactions(old, view, reactions,
      attackers, state.timeMs, new Set(crossfire.map(e => e.targetId)));
    const intercepted = crossfire[0];
    if (intercepted) {
      const target = view.visibleEnemies.find(e => e.id === intercepted.targetId) ??
        old.visibleEnemies.find(e => e.id === intercepted.targetId);
      if (target) sound.play(intercepted.isRanged ? 'bow' : 'heavy', mix, 'organic', bearing(view.position, target.pos, yaw));
      const cause = intercepted.isRanged ? tr('오인 사격') : tr('보복');
      const outcome = intercepted.targetHpAfter === 0 ? tr('쓰러짐') : '−' + intercepted.damage + ' HP';
      // 사라진 몸체는 직전 프레임에 직접 목격했을 때만 이름을 붙인다.
      const witness = (id: string, name: string) => state.rules < 48 ||
        [sightings, previousMarks].some(marks => marks.some(mark => mark.current && mark.id === id)) ? label(name) : '?';
      note = cause + ' · ' + witness(intercepted.attackerId, intercepted.attackerName) + ' → ' +
        witness(intercepted.targetId, intercepted.targetName) + ' ' + outcome;
      feedback = { text: note, until: state.timeMs + 1050 };
    }
    const received = incoming.find(/** 양의 피해를 입힌 첫 타격으로 피격 방향을 판단한다. */ event => event.damage > 0);
    if (old.currentFloor !== view.currentFloor) damageUntil = 0;
    if (received && old.currentFloor === view.currentFloor) {
      damageUntil = state.timeMs + 550;
      const source = view.visibleEnemies.find(
        /** 지금 보이는 공격자에 대해서만 위치를 알아낸다. */
        enemy => enemy.id === received.attackerId);
      const arrow = source ? relativeArrow(view.player.pos, source.pos, heading(yaw)) + ' ' : '';
      damage = `${arrow}${received.attackerName} · −${received.damage} HP` + (received.attenuated ? ' ' + tr('· 거리 감쇠') : '');
      sound.play('heavy', mix, 'organic', source ? bearing(view.player.pos, source.pos, yaw) : 0);
    }
    if (feedback && (state.timeMs >= feedback.until || note !== feedback.text)) {
      if (note === feedback.text) note = '';
      feedback = undefined;
    }
    if (resultNote) {
      note = resultNote.text;
      feedback = { text: note, until: state.timeMs + 650 };
    }
    if (old.currentFloor !== view.currentFloor) {
      stopWalking();
      clearSelection();
      if (state.gaze) {
        yaw = state.gaze.yaw;
        pitch = state.gaze.pitch;
      } else if (view.ground) {
        yaw = view.player.pos.y > 6 ? 0 : Math.PI;
        pitch = view.isHub ? .09 : defaultPitch;
      }
      const down = view.currentFloor > old.currentFloor;
      flight = settings.reduced || view.currentNodeId ? undefined : { down, start: state.timeMs };
      note = view.currentNodeId || (view.street || view.court || view.hall) && view.zoneName ? tr('{0} 도착', view.zoneName) : down ? tr('아래층으로 내려옴') : tr('위층으로 올라옴');
    } else if (old.player.pos.x !== view.player.pos.x || old.player.pos.y !== view.player.pos.y) {
      sound.step(view.biome, view.sneaking ? { ...mix, volume: settings.volume * .25 } : mix);
      if (!feedback) note = '';
    }
    const loot = recent.filter(
      /** 습득과 장착 사건을 같은 알림으로 묶는다. */
      event => event.type === 'item_equipped' || event.type === 'item_picked_up');
    if (loot.length) {
      const equipped = new Set(loot.filter(/** 자동 착용까지 이어진 물건을 구분한다. */ event => event.type === 'item_equipped').map(
        /** 장착한 물품 ID를 모아 같은 개체의 중복 표시를 막는다. */
        event => event.itemId));
      note = loot.filter(
        /** 습득 직후 장착한 경우에는 장착 결과만 남긴다. */
        event => event.type === 'item_equipped' || !equipped.has(event.itemId))
        .map(
          /** 물품 이름에 현재 언어의 획득·장착 결과를 붙인다. */
          event => event.itemName + (event.type === 'item_equipped' ? ' ' + tr('장착') : ' ' + tr('획득'))).join(' · ');
    }
    if (flight && (state.paused || view.pendingBossReward || view.status !== 'playing' || received ||
      view.bow?.danger || view.visibleTelegraphs.length || view.visibleEnemies.some(
        /** 현재 몸체를 위협하는 공격 예고가 보이면 계단 전환 연출을 중단한다. */
        enemy => enemy.warning?.danger))) flight = undefined;
    if (view.lootChoice) auto = undefined;
    if (view.lootChoice || view.pendingBossReward || view.status !== 'playing') {
      clearSelection();
      stopWalking();
      releasePointer();
    }
    if (view.status !== 'playing' && !completed && !fixture && !lab) {
      completed = true;
      const game = state.game;
      const victory = view.status === 'victory';
      const tier = victory && view.requiredSeals ? buildRunRecord(game, pack)?.conquestTier : undefined;
      const achievement = tier === 'enhanced_conquest' ? ' · 강화 마왕 격파' : tier === 'full_conquest' ? ' · 완전 정복' : '';
      const seals = view.requiredSeals ? ' · 인장 ' + view.collectedSeals.length + '개' : '';
      const route = view.campaign?.regions.map(/** 종료 기록에 처음 방문한 순서로 지역명을 남긴다. */ r => r.name).join(' → ');
      const result = (victory ? '탈출 성공' : formatDeathCause(game.deathCause)) + seals + achievement + (route ? ' · 첫 방문 순서 ' + route : '');
      const recorded = finishAdventure({
        mode: 'adventure', rules: state.rules, runId: game.runId, scenario: game.scenarioName,
        regions: view.currentNodeId ? view.visitedNodeIds.length : undefined,
        hero: game.className, seed: game.seed, floor: game.maxFloorReached, timeMs: state.timeMs,
        actions: game.turn, victory, result: game.scenarioId === 'hell_stroll'
          ? result + ' · ' + view.zoneName + ' · ' + (game.currentFloor === 10 && game.relicCollected
            ? '마력원 회수' : game.currentFloor - 1 + '개 전장 통과') : result,
      }, ownSlot, practice);
      note = (victory && !seals ? '' : result + ' · ') + tr('{0}회 ·', game.turn) + ' ' + (recorded ? tr('기록 저장됨') : tr('기록 저장 실패'));
    }
    sound.environment(view.biome, mix, !lab && !state.paused && !view.pendingBossReward && view.status === 'playing');
    if (redraw) scene.invalidate();
    show();
  }
  /** 진단 장면을 제외하고 정지·보상 대기 중에만 저장한다. 다시 읽을 수 있는 원문만 해당 모드 슬롯에 쓴다. */
  function save() {
    if (lab || fixture || view.status !== 'playing' || (!state.paused && !view.pendingBossReward)) return;
    const current = adventureSlot(practice);
    const lang = inEnglish ? 'en' : 'ko';
    if (current !== undefined && !allowSave(current, ownSlot, message(lang, '다른 원정의 저장을 덮어쓸까요? 취소하면 기존 저장을 유지합니다.'))) {
      note = message(lang, '저장을 취소했습니다.');
      show();
      return;
    }
    const raw = state.gaze ? encodeAdventure(state) : encodeAdventure(state, yaw, pitch);
    saved = current !== undefined && Boolean(decodeAdventure(raw, pack)) && storeAdventure(raw, practice);
    if (saved) ownSlot = raw;
    note = (practice ? tr('연습') : tr('모험')) + (saved ? ' ' + tr('저장 완료') : ' ' + tr('저장 실패 · 브라우저 저장 공간과 접근 권한을 확인하세요'));
    show();
  }
  /** 자동 행동과 이동을 중단하고 포인터 잠금을 풀며 지도 닫기 때의 자동 재개도 취소한다. */
  function pause(message = tr('일시 정지')) {
    if (completed) return;
    if (atlas) atlas.resume = false;
    auto = undefined;
    stopWalking();
    state = setExperimentalPaused(state, true);
    releasePointer();
    note = message;
    refresh();
  }
  /** 진행 중에는 즉시 실행을 먼저 시도하고 정지 또는 행동 중에는 예약을 시도한다. 결과를 HUD에 알린다. */
  function submit(intent: ClockIntent) {
    let result = state.paused ? queueClockIntent(state, intent, pack) : submitClockIntent(state, intent, pack);
    if (!state.paused && !result.ok && result.reason === 'busy') result = queueClockIntent(state, intent, pack);
    if (result.ok) {
      saved = false;
      state = result.state;
      // 접수한 조사만 이동을 멈춰 효과가 발생하기 전에 대상 칸을 벗어나지 않게 한다.
      if (intent.kind === 'field' && intent.action.type === 'interact') stopWalking();
      if (intent.kind !== 'move') clearSelection();
      note = state.queued ? tr('한 행동 예약됨 · Esc 취소') : '';
      return refresh();
    } else note = result.reason === 'busy' ? tr('행동 중')
      : result.reason === 'gate_sealed' ? tr('구역 보스를 먼저 쓰러뜨리세요')
      : result.reason === 'objective_incomplete' ? view.relicName + ' ' + tr('회수가 필요합니다')
      : result.reason === 'insufficient_resource' ? tr('체력이나 스태미나가 부족합니다')
      : result.reason === 'inventory_full' ? tr('가방에 빈자리가 없습니다') : tr('지금은 할 수 없습니다');
    show();
  }
  /** 준비가 끝나면 공개 관찰로 자동 행동을 한 단계 실행한다. 교전·위험이나 거절 시 정지한다. */
  function nextAuto() {
    if (!auto || state.paused || state.timeMs < state.playerReadyAt) return;
    if (view.searchUntil || engagedByBow(view)) return pause(tr('원거리 교전 중'));
    const distant = view.rules >= 17 && view.outlines
      ? { outlines: view.outlines, detailRadius: state.game.player.fovRadius + .5 } : undefined;
    const grid = projectObservation(state.game, pack);
    // 가려진 적의 칸 때문에 멈추거나 우회하지 않는다. 익명 지면 예고와 눈앞의 투사체는 여전히 위협이다.
    if (view.rules >= 75 && (view.visibleEnemies.length || view.visibleTelegraphs.length || view.bolts?.length)) {
      return pause(tr('위협 발견'));
    }
    const observation = view.rules >= 75 ? { ...grid, visibleEnemies: [], visibleTelegraphs: [] } : grid;
    const decision = decideAuto(observation, auto, distant, clockMovement(state.rules));
    if ('stop' in decision) return pause(decision.stop);
    const result = submitClockIntent(state, decision.intent, pack);
    if (!result.ok) return pause(tr('자동 행동 불가'));
    state = result.state;
    if (decision.intent.kind === 'move' && decision.plan.destination) {
      const { x, y } = decision.plan.destination;
      yaw = Math.atan2(x - view.position.x, view.position.y - y);
      pitch = defaultPitch;
      state = turnView(state, yaw, pitch);
    }
    auto = decision.plan;
    note = (auto.mode === 'rest' ? tr('자동 휴식') : tr('자동 탐색')) + ' ' + tr('· Esc 중단');
    refresh();
  }
  /** 가방에서 선택한 행동이 실제로 예약됐을 때만 패널을 닫는다. */
  function reserve(intent: ClockIntent) {
    if (!packOpen) return;
    submit(intent);
    if (state.queued?.intent === intent) {
      packOpen = false;
      show();
    }
  }
  /** 가방이나 보상 관리 요청을 시계에 보내고 수락할 때만 저장 상태를 변경한다. */
  function manage(action: Management) {
    if (!packOpen && !view.pendingBossReward) return;
    const result = manageClock(state, action, pack);
    if (result.ok) {
      saved = false;
      state = result.state;
      if (action.type === 'claim_boss_reward_shards') return pause(tr('재련 조각 획득'));
      note = tr('변경 완료 · 시간 정지');
    } else note = result.reason === 'busy' ? tr('행동 또는 예약을 먼저 마치세요')
      : view.searchUntil || engagedByBow(view) ? tr('원거리 교전 중') : tr('현재 조건에서는 변경할 수 없습니다');
    refresh();
  }
  /** 라디안 단위 시선 변화를 반영하고 피치를 제한한다. 정지 중인 최신 규칙에서는 조준을 바꾸지 않는다. */
  function look(dx: number, dy: number) {
    if (state.rules >= 15 && (state.paused || view.pendingBossReward || view.status !== 'playing')) return;
    if (dx || dy) flight = undefined;
    const before = heading(yaw);
    const oldTarget = target(primary())?.enemy.id;
    const hadOutlines = Boolean(view.outlines);
    yaw += dx;
    if (movement.size) redirect();
    pitch = Math.max(-1.25, Math.min(1.25, pitch + dy));
    state = turnView(state, yaw, pitch);
    if (state.rules >= 16) {
      snapshot = observeExperimentalClock(state, pack);
      view = snapshot.observation;
      scene.invalidate();
    }
    if (selection && !tactical && (dx || dy)) cursor = undefined;
    if (fieldSigns) updateSightings();
    if (fieldSigns || hadOutlines || view.outlines || selection || before !== heading(yaw) || oldTarget !== target(primary())?.enemy.id) show();
  }
  /** 캔버스에 포커스를 돌리고 선택한 타일을 기술 커서로 표시한다. */
  function selectTile(point: Coord) {
    canvas.focus();
    cursor = point;
    show();
  }
  /** 기술 조준 중에는 취소·전술 지도·표적 순환과 확정 입력을 우선 처리한다. */
  function castingCommand(code: string) {
    if (code === 'Escape') {
      clearSelection();
      note = tr('조준 취소');
    } else if (code === 'Tab') {
      tactical = !tactical;
      if (tactical) stopWalking();
      cursor = tactical ? cell(cursor ?? aimFloor(view, yaw, pitch) ?? view.player.pos) : undefined;
      if (tactical && document.pointerLockElement === canvas) pause(tr('지도 · 마우스 잠금 해제'));
    } else if (code === 'KeyR') {
      const selected = view.skills.find(/** 선택을 유지한 기술이 아직 장착되어 있는지 확인한다. */ skill => skill.id === selection);
      const targets = view.visibleEnemies.filter(
        /** 현재 미리보기에서 거절되지 않는 가시 적만 순환한다. */
        e => selected && !previewSkill(view, selected, e.pos).error);
      if (!targets.length) return;
      const next = targets.findIndex(
        /** 커서가 가리키는 표적의 다음 순번을 정한다. */
        e => e.pos.x === cursor?.x && e.pos.y === cursor?.y) + 1;
      cursor = targets[next % targets.length]?.pos;
    } else if (code === 'Enter') {
      const area = preview();
      if (area && !area.error && area.center) {
        return submit(area.skill.target === 'self' ? { kind: 'self', skillId: area.skill.id }
          : { kind: 'cast', skillId: area.skill.id, target: area.center });
      }
      note = area?.error ?? tr('위치를 선택하세요');
    } else if (code.startsWith('Arrow')) {
      const dx = Number(code === 'ArrowRight') - Number(code === 'ArrowLeft');
      const dy = Number(code === 'ArrowDown') - Number(code === 'ArrowUp');
      if (!tactical) return look(dx * step, -dy * 0.15);
      const point = cursor ?? view.player.pos;
      const radius = Math.max(5, preview()?.skill.range ?? 0);
      if (view.tiles[point.y + dy]?.[point.x + dx] &&
        Math.max(Math.abs(point.x + dx - view.player.pos.x), Math.abs(point.y + dy - view.player.pos.y)) <= radius) cursor = { x: point.x + dx, y: point.y + dy };
    }
    show();
  }
  /** 누르고 있던 입력 출처를 지우고 이미 시작된 공격은 유지한 채 반복만 해제한다. */
  function releasePrimary() {
    repeatSource = undefined;
    if (state.primaryHeld) state = holdPrimary(state, false, pack);
  }
  /** 키와 화면 명령을 현재 대화상자·보상·정지 상태에 맞게 처리한다. 보상은 선택 순번과 선택적 교환 ID로 전달한다. */
  function command(code: string | number, dropId?: string) {
    if (typeof code !== 'string' || (!moves.has(code) && !code.startsWith('Arrow') && code !== 'Space')) releasePrimary();
    flight = undefined;
    if (auto) {
      auto = undefined;
      note = tr('자동 행동 중단');
      show();
      if (code === 'KeyO' || code === 'KeyR') return pause(note);
    }
    if (typeof code === 'number') {
      const result = claimExperimentalReward(state, code, pack, dropId);
      if (result.ok) {
        saved = false;
        state = result.state;
        pause(tr('보상 획득'));
      }
      return;
    }
    if (view.lootChoice || view.pendingBossReward || view.status !== 'playing') return;
    if (packOpen) {
      if (code === 'Escape' || code === packOpen) {
        packOpen = false;
        pause(tr('일시 정지'));
      } else if (code === 'KeyI' || code === 'KeyK') {
        packOpen = code;
        note = tr('시간 정지');
        show();
      }
      return;
    }
    if (code === 'KeyM' && fieldSigns && !selection && !lab) {
      if (!atlas) {
        const previous = { resume: !state.paused, locked: document.pointerLockElement === canvas };
        if (!state.paused) pause();
        atlas = previous;
        return show();
      }
      const { resume, locked } = atlas;
      atlas = undefined;
      if (!resume || document.hidden) return show();
      command('KeyP');
      if (locked) canvas.requestPointerLock?.()?.catch(
        /** 마우스 잠금을 다시 얻지 못하면 진행을 멈추고 재시도 방법을 안내한다. */
        () => pause(tr('화면을 클릭해 마우스를 다시 잠그세요')));
      return;
    }
    if (choosing) {
      choosing = false;
      canvas.focus();
      show();
      if (code === 'Escape' || code === 'KeyE') return;
    }
    if (code === 'KeyI' || code === 'KeyK' || !selection && code === 'KeyE') {
      if (code === 'KeyE') {
        const action = interaction(view);
        if (action.kind === 'locked') {
          note = tr('관문 잠김');
          return show();
        }
        if (action.kind === 'direct') {
          const { intent } = action;
          if (!state.paused || intent.kind === 'field' || intent.kind === 'portal') submit(intent);
          return;
        }
        if (!state.paused && action.kind !== 'pack') {
          stopWalking();
          choosing = true;
          note = '';
          return show();
        }
      }
      if (lab) return;
      clearSelection();
      packOpen = code === 'KeyK' ? 'KeyK' : 'KeyI';
      return pause(packOpen === 'KeyK' ? tr('기술 · 학습과 장착, 입력 배정') : tr('한 행동을 예약한 뒤 {0}로 재개하세요', keyName(settings, 'KeyP')));
    }
    if (view.jumpEnabled && code === 'Space') {
      if (state.paused || tactical) return;
      state = jumpInput(state, true, pack);
      saved = false;
      return refresh();
    }
    if (code === 'Space' || code === 'KeyP') {
      if (!state.paused) return pause();
      if (document.hidden) return;
      const audio = settings.volume === 0 || sound.start();
      last = performance.now();
      saved = false;
      state = setExperimentalPaused(state, false);
      note = audio ? '' : tr('오디오를 사용할 수 없습니다');
      canvas.focus();
      refresh();
      return;
    }
    if (code === 'Escape' && !selection && state.queued) {
      saved = false;
      state = cancelClockIntent(state);
      note = tr('예약 취소');
      return refresh();
    }
    if (/^Digit[1-4]$/.test(code)) {
      clearSelection();
      const slot = Number(code.slice(5)) - 1;
      const bottle = view.belt[slot];
      if (bottle?.itemId) return submit({ kind: 'potion', slot });
      note = bottle ? bottle.name + ' ' + tr('소진') : tr('물약 미배정 ·') + ' ' + keyName(settings, 'KeyI') + ' ' + tr('가방');
      return show();
    }
    if (selection && !code.startsWith('Skill') && (state.paused || tactical || !moves.has(code))) return castingCommand(code);
    if (state.paused && !code.startsWith('Skill') && code !== 'KeyF' && code !== 'KeyT') return;
    if (!lab && (code === 'KeyO' || code === 'KeyR')) {
      if (state.pendingAction || state.queued || state.timeMs < state.playerReadyAt) {
        note = tr('행동이 끝난 뒤 다시 시도하세요');
        return show();
      }
      stopWalking();
      auto = { mode: code === 'KeyO' ? 'explore' : 'rest', steps: 0 };
      return nextAuto();
    }
    const skill = code.startsWith('Skill') ? view.skills[Number(code.slice(5)) - 1] : undefined;
    if (skill && !skill.usableNow) {
      clearSelection();
      note = skill.cooldownRemaining ? tr('재사용 대기 중') : tr('자원 부족');
      return show();
    }
    if (selection && skill && (!skill.aoe || skill.straight)) clearSelection();
    if (skill && (skill.target === 'self' || skill.aoe && (!skill.straight || lab))) {
      if (skill.target === 'self' && skill.aoe?.shape !== 'visible_multi') return submit({ kind: 'self', skillId: skill.id });
      selection = skill.id;
      tactical = state.paused;
      cursor = tactical ? view.player.pos : undefined;
      note = '';
      canvas.focus();
      return show();
    }
    const offset = moves.get(code);
    if (offset !== undefined) {
      const dir = headings[(heading(yaw) + offset) % 8];
      if (dir) submit({ kind: 'move', dir });
    } else if (code === 'Escape') pause();
    else if (code === 'KeyF' || code === 'KeyT' || code.startsWith('Skill')) {
      const direct = state.rules >= 3 && !lab ? aim(code) : undefined;
      if (direct) return submit(direct);
      const choice = target(code);
      if (choice) submit(choice.intent);
      else {
        note = state.playerReadyAt > state.timeMs ? tr('행동 중') : tr('시야와 사거리, 사용 조건을 확인하세요');
        show();
      }
    } else if (code === 'ArrowLeft' || code === 'ArrowRight') look(code === 'ArrowLeft' ? -step : step, 0);
    else if (code === 'ArrowDown' || code === 'ArrowUp') look(0, code === 'ArrowDown' ? -0.15 : 0.15);
  }
  /** 기본 공격에만 반복을 허용한다. 슬롯 재지정은 이미 확정된 시전이나 예약을 바꾸지 않는다. */
  function activate(index: number, source?: string) {
    if (packOpen || view.lootChoice || view.pendingBossReward || view.status !== 'playing') return;
    const binding = view.bindings[index];
    const primaryInput = binding === 'primary';
    const skillId = primaryInput ? view.basicSpell : binding?.skillId;
    if (selection && skillId === selection) return command('Enter');
    clearSelection();
    releasePrimary();
    auto = undefined;
    flight = undefined;
    const skill = view.skills.find(/** 배정된 기술이 현재 자원과 대기 조건을 충족하는지 조회한다. */ s => s.id === skillId);
    failed = undefined;
    if (!binding || skillId && !skill?.usableNow) {
      failed = { slot: index, until: state.timeMs + 1100 };
      note = !binding ? tr('기술 미배정 ·') + ' ' + keyName(settings, 'KeyK') + ' ' + tr('기술') : !skill ? tr('기본 주문을 장착하세요')
        : skill.cooldownRemaining ? tr('재사용 대기 중') : tr('자원 부족');
      return show();
    }
    if (primaryInput && !state.paused && state.rules >= 19 && !lab) {
      const next = holdPrimary(state, true, pack);
      if (!next.primaryHeld) {
        failed = { slot: index, until: state.timeMs + 1100 };
        note = tr('지금은 공격할 수 없습니다');
        return show();
      }
      repeatSource = source;
      state = source ? next : holdPrimary(next, false, pack);
      saved = false;
      return refresh();
    }
    command(primaryInput ? primary() : 'Skill' + (view.skills.findIndex(
      /** 기술 ID에 맞는 현재 칸을 찾아 단축키 명령으로 보낸다. */
      s => s.id === skillId) + 1));
  }
  const abort = new AbortController();
  const options = { signal: abort.signal };
  window.addEventListener('resize', /** 화면 비율이 달라진 뒤 실제로 보이는 표식과 목격 기억을 새로 계산한다. */ () => {
    if (fieldSigns) { updateSightings(); show(); }
  }, options);
  window.addEventListener('keydown',
    /** 입력 요소와 대화상자의 기본 동작을 보호한 뒤 재지정한 키와 최초 누름만 게임 명령으로 처리한다. */
    (event) => {
      if (view.lootChoice || event.target instanceof Element && event.target.closest('.options')) return;
      if (event.code === settings.keys.KeyM && (!fieldSigns || selection || lab)) return;
      if (atlas) {
        if (!event.altKey && !event.ctrlKey && !event.metaKey && (event.code === settings.keys.KeyM || event.code === 'Escape')) {
          event.preventDefault();
          if (!event.repeat) command('KeyM');
        }
        return;
      }
      if (event.code === 'Tab' && state.paused && !selection && !packOpen && !view.pendingBossReward) return trapDialogTab(event);
      const code = view.jumpEnabled && event.code === settings.jump ? 'Space'
        : view.jumpEnabled && event.code === 'Space' ? '' : inputCode(settings, event.code);
      if (view.pendingBossReward || (packOpen && code !== 'KeyI' && code !== 'KeyK')) return;
      if (event.target instanceof HTMLInputElement && (event.target.type !== 'checkbox' || code !== 'KeyP') ||
        event.target instanceof HTMLSelectElement && code !== 'KeyI' && code !== 'KeyK') return;
      if (event.altKey || event.metaKey || event.ctrlKey ||
        (event.target instanceof HTMLButtonElement || event.target instanceof HTMLElement && event.target.tagName === 'SUMMARY') &&
        (event.code === 'Space' || code === 'Space')) return;
      const modifier = settings.sneak === 'Shift' ? event.code === 'ShiftLeft' || event.code === 'ShiftRight'
        : event.code === settings.sneak;
      if (view.rules >= 29 && modifier && !state.paused && !tactical && !auto && !choosing) {
        if (!event.repeat) {
          sneakKeys.add(event.code);
          tap = undefined;
          redirect();
          refresh(false);
        }
        return;
      }
      if (code === 'Tab' && (!selection || event.shiftKey || event.target !== canvas)) return;
      if (code === 'Enter' && (!selection || event.target instanceof HTMLButtonElement)) return;
      const index = combatKeys.findIndex(/** 가공한 키 코드가 여섯 전투 입력 중 어느 칸인지 찾는다. */ key => key === code);
      if (index >= 0) {
        event.preventDefault();
        if (!event.repeat) activate(index, event.code);
        return;
      }
      if (!moves.has(code) && !/^Digit[1-4]$/.test(code) && !['KeyM', 'Tab', 'Enter', 'KeyI', 'KeyK', 'KeyO', 'KeyR', 'KeyT', 'KeyF', 'KeyE', 'KeyP', 'Escape', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(code)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (!tactical && !state.paused && moves.has(code)) {
        flight = undefined;
        if (state.rules >= 3) {
          auto = undefined;
          tap = !sneakKeys.size && !movement.size && !state.position && document.pointerLockElement !== canvas
            ? { code, at: state.timeMs } : undefined;
          movement.add(code);
          redirect();
          return;
        }
        held = code;
      }
      command(code);
    }, options);
  window.addEventListener('keyup',
    /** 키를 놓은 출처에 맞춰 잠행·기본 공격·이동을 해제하고 짧은 이동 입력을 구분한다. */
    (event) => {
      if (sneakKeys.delete(event.code)) {
        redirect();
        refresh(false);
        return;
      }
      const code = view.jumpEnabled && event.code === settings.jump ? 'Space'
        : view.jumpEnabled && event.code === 'Space' ? '' : inputCode(settings, event.code);
      if (view.jumpEnabled && code === 'Space' && state.jumpHeld) state = jumpInput(state, false, pack);
      if (event.code === repeatSource) releasePrimary();
      if (held === code) held = '';
      if (!movement.delete(code)) return;
      redirect();
      // 잠금 없이 한 논리 틱보다 짧게 누르는 키보드 입력은 기존 한 걸음 명령으로 보존한다.
      if (tap?.code === code && state.timeMs - tap.at < motionMs) command(code);
      tap = undefined;
    }, options);
  window.addEventListener('blur',
    /** 창에서 포커스가 떠나면 진행과 자동 행동을 정지한다. */
    () => pause(tr('포커스 이탈')), options);
  document.addEventListener('visibilitychange',
    /** 탭이 감춰진 동안 논리 시간이 흐르지 않도록 멈춘다. */
    () => { if (document.hidden) pause(tr('비활성 탭')); }, options);
  /** 진행 중이고 정지·가방·보상 화면이 아닐 때만 마우스 전투 입력을 받는다. */
  function canUseMouse() {
    return !state.paused && !packOpen && !view.pendingBossReward && view.status === 'playing';
  }
  document.addEventListener('pointerlockchange', /** 정지 요청으로 직접 놓은 잠금과 사용자·브라우저가 해제한 잠금을 구분한다. */ () => {
    const requested = releasingPointer;
    releasingPointer = false;
    if (document.pointerLockElement === canvas) {
      // 재잠금을 기다리는 동안 창을 떠났거나 다시 정지했다면 마우스를 돌려준다.
      if (!canUseMouse()) releasePointer();
    } else if (!requested && !state.paused) pause(tr('마우스 잠금 해제'));
  }, options);
  document.addEventListener('pointerlockerror',
    /** 잠금 요청 실패 시 키보드 시점 조작을 안내한다. */
    () => { note = tr('방향키로 시점을 조절하세요'); show(); }, options);
  canvas.addEventListener('contextmenu',
    /** 우클릭 배정을 위해 캔버스의 브라우저 메뉴를 막는다. */
    event => event.preventDefault(), options);
  canvas.addEventListener('mousedown',
    /** 선택한 조준을 확정하거나 버튼별 전투 입력을 시작한다. 왼쪽 공격은 포인터 잠금 뒤에만 허용한다. */
    event => {
      if (!canUseMouse() || tactical || event.button !== 0 && event.button !== 2) return;
      if (event.button === 0 && document.pointerLockElement !== canvas) return;
      event.preventDefault();
      if (selection) return command('Enter');
      activate(event.button === 0 ? 0 : 1, 'mouse' + event.button);
    }, options);
  window.addEventListener('mouseup', /** 반복을 시작했던 마우스 버튼을 놓을 때만 기본 공격을 해제한다. */ event => {
    if (repeatSource === 'mouse' + event.button) releasePrimary();
  }, options);
  canvas.addEventListener('wheel',
    /** 브라우저 배율 조작을 보존하며 일반 휠 입력은 조준·배정을 유지하고 공격 반복만 끈다. */
    event => {
      if (!canUseMouse() || tactical || event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      // 배정과 조준은 그대로 두고 기본 공격 홀드만 중단한다.
      releasePrimary();
    }, { ...options, passive: false });
  canvas.addEventListener('click', /** 잠금 전 첫 클릭은 진행 중인 조준을 확정하거나 마우스 잠금을 요청한다. */ event => {
    if (event.button !== 0 || !canUseMouse() || tactical || document.pointerLockElement === canvas) return;
    if (selection) return command('Enter');
    canvas.requestPointerLock?.()?.catch(
      /** 브라우저가 잠금을 거절하면 대체 조작을 즉시 표시한다. */
      () => { note = tr('방향키로 시점을 조절하세요'); show(); });
  }, options);
  document.addEventListener('mousemove', /** 잠금 중 수동 시점 이동은 자동 행동을 끄고 사용자 감도로 회전한다. */ (event) => {
    if (document.pointerLockElement === canvas && !state.paused) {
      if (auto && (event.movementX || event.movementY)) {
        auto = undefined;
        note = tr('자동 행동 중단');
        show();
      }
      look(event.movementX * 0.003 * settings.sensitivity, -event.movementY * 0.003 * settings.sensitivity);
    }
  }, options);
  /** 경과한 정수 밀리초만큼 시계를 진행하고 변화·위협·피해에 맞춰 다시 그리거나 자동 행동을 멈춘다. */
  function advance(elapsed: number) {
    const result = advanceExperimentalClock(state, state.timeMs + elapsed, pack);
    if (!result.ok) return pause(tr('시계 정지'));
    const changed = result.state.pulse !== state.pulse || result.state.shot !== state.shot || result.state.air !== state.air || result.state.enemies !== state.enemies || result.state.game !== state.game || state.playerReadyAt > state.timeMs && result.state.timeMs >= state.playerReadyAt ||
      !canBufferAttack(state) && canBufferAttack(result.state);
    const before = view;
    const events = state.publicEvents.length;
    state = result.state;
    if (changed) refresh();
    else if (state.position !== view.position && state.position || state.rules >= 6 &&
      (state.pendingAction?.kind === 'move' || state.enemies.some(
        /** 걸어가는 적이 있으면 보간할 현재 위치를 계속 받아 온다. */
        e => e.from))) refresh(false);
    else if (state.timeMs - snapshot.timeMs >= 100) {
      refresh(false);
    }
    if (auto) {
      if (view.status !== 'playing' || view.pendingBossReward) auto = undefined;
      else if (didPlayerTakeDamage(state.publicEvents.slice(events)) || view.player.hp < before.player.hp) return pause(tr('피해 감지'));
      else if (view.bolts?.length || view.searchUntil || engagedByBow(view) || view.visibleEnemies.length || view.visibleTelegraphs.length) return pause(tr('위협 발견'));
      else if (!before.shop && view.shop) return pause(tr('상점 발견'));
      else nextAuto();
    }
    if (held && !tactical && state.timeMs >= state.playerReadyAt) command(held);
  }
  const timer = window.setInterval(
    /** 경과량을 준비와 효과 경계로 나눠 진행한다. 500ms 초과 지연이나 숨은 문서는 즉시 정지한다. */
    () => {
      if (state.paused || view.pendingBossReward || view.status !== 'playing') return;
      const elapsed = Math.floor(performance.now() - last);
      if (elapsed > 500 || document.hidden) return pause(tr('시간 지연 감지'));
      if (elapsed <= 0) return;
      last += elapsed;
      // 지연된 한 프레임도 자동 행동 중에는 준비 경계와 안전 확인을 건너뛰지 않는다.
      const target = state.timeMs + elapsed;
      while (!state.paused && !view.pendingBossReward && view.status === 'playing' && state.timeMs < target) {
        const left = target - state.timeMs;
        // 지연 프레임도 예약 시작과 효과를 각각 관찰해 준비 동작과 발동음 누락을 막는다.
        const boundary = state.pendingAction?.impactAt ?? (state.queued || state.primaryHeld ? state.playerReadyAt : target);
        const slice = Math.min(left, Math.max(1, boundary - state.timeMs));
        advance(auto ? Math.min(slice, 20, Math.max(1, state.playerReadyAt - state.timeMs)) : slice);
      }
    }, 20);
  let frame = 0;
  /** 확정된 논리 시각 사이의 장면만 보간하고 다음 프레임을 요청한다. */
  function draw() {
    // 20ms 타이머 사이의 프레임도 부드럽게 그리되 판정 시계는 앞당기지 않는다.
    const frozen = state.paused || view.pendingBossReward || view.status !== 'playing';
    const now = state.timeMs + (frozen ? 0 : Math.min(20, Math.max(0, performance.now() - last)));
    const walk = state.rules >= 3 ? undefined : walks.get(view.player.id);
    const p = walk ? position(walk, now) : { ...view.position, t: 1 };
    const phase = state.steering ? state.timeMs / 300 : p.t;
    const bob = settings.bob ? 0.016 * Math.sin(phase * Math.PI) ** 2 : 0;
    const kick = mix.off.includes('shake') ? 0 : 0.03 * Math.max(0, (damageUntil - now - 350) / 200) ** 2;
    if (flight && now >= flight.start + flightMs) flight = undefined;
    const floor = getCurrentFloorState(state.game);
    scene.draw(p.x, p.y, yaw, pitch, view,
      /** 장면이 요구할 때만 탐색 기억 밖에 보이는 먼 지형을 구한다. */
      () => distantScenery(floor.map, view.position, floor.explored), state.timeMs, mix, walks, reactions, now, strike, bob - kick, flight);
    if (strike && flurryForStart === strike.start && flurryPlayed > 0) {
      const targetHits = Math.min(4, strike.hitEvents?.[0]?.count ?? 0);
      const due = Math.min(targetHits, Math.floor((now - strike.impactAt) / 52) + 1);
      while (flurryPlayed < due) {
        sound.flurry(mix, flurryPlayed);
        flurryPlayed += 1;
      }
    }
    if (onPopups) {
      const popups = scene.projectHits(popupStrike, now);
      if (popups.length > 0) {
        hadPopups = true;
        onPopups(popups);
      } else if (hadPopups) {
        hadPopups = false;
        onPopups([]);
      }
    }
    frame = requestAnimationFrame(draw);
  }
  refresh();
  draw();
  /** 같은 시드에서 2600ms까지 진행한 뒤 단 한 번 공격한다. 정지 캡처도 실제 전이를 사용한다. */
  function replay(freeze: boolean) {
    if (!lab) return;
    sound.start();
    held = '';
    strike = undefined;
    reactions = new Map();
    damageUntil = 0;
    yaw = -step;
    pitch = defaultPitch;
    const ready = advanceExperimentalClock(createExperimentalClock(run), 2600, pack);
    if (!ready.ok) return;
    state = ready.state;
    snapshot = observeExperimentalClock(state, pack);
    view = snapshot.observation;
    walks = new Map();
    const choice = target(primary());
    if (!choice) return pause(tr('대상 없음'));
    submit(choice.intent);
    last = performance.now();
    const pending = snapshot.attack;
    if (freeze && pending) {
      const result = advanceExperimentalClock(state, pending.impactAt + 55, pack);
      if (!result.ok) return;
      state = setExperimentalPaused(result.state, true);
      refresh();
    }
  }
  /** 시야각과 효과 강도를 즉시 갱신한다. 설정 저장에 실패해도 현재 탐험에서는 유지한다. */
  function configure(value: Options) {
    settings = value;
    if (value.reduced) { walks = new Map(); reactions = new Map(); }
    scene.setFov(settings.fov);
    mix = effectMix(settings);
    note = storeOptions(settings) ? tr('설정 적용 완료') : tr('설정 저장 실패 · 이번 탐험에만 적용합니다');
    show();
  }
  /** 유효한 가방 한도 변경을 반영하고 다시 저장해야 함을 표시한다. */
  function limitBag(limited: boolean) {
    const next = setBagLimit(state, limited);
    if (!next) return;
    state = next;
    saved = false;
    note = limited ? tr('가방 제한 적용') : tr('가방 제한 해제');
    refresh();
  }
  /** 발밑 물품을 교환하거나 남겨 두며 거부 시 선택 상태를 유지한다. */
  function loot(dropId?: string) {
    const next = resolveLoot(state, pack, dropId);
    if (!next) return;
    state = next;
    saved = false;
    note = dropId ? tr('교환 완료') : tr('물건을 발밑에 남겼습니다');
    refresh();
  }
  return {
    command, activate, save, configure, manage, limitBag, loot,
    /** 가방에서 선택한 현장 행동을 예약 입력으로 보낸다. */
    field(action: FieldAction) { reserve({ kind: 'field', action }); },
    /** 큰 지도가 열린 동안 알려진 칸에만 목적지를 찍고 같은 칸을 다시 선택하면 지운다. */
    markDestination(point?: Coord) {
      if (!atlas) return;
      const tile = point && view.tiles[point.y]?.[point.x];
      if (point && (!tile || tile === 'unknown')) return;
      destination = point && destination?.x === point.x && destination.y === point.y ? undefined : point;
      show();
    },
    /** 관문 고정을 전환해 현재 시야 기준 안내를 다시 구한다. */
    markPortal(id: string) {
      pin = pin === id ? undefined : id;
      guide = directions();
      show();
    },
    /** 여전히 발밑에 있는 일방통행 관문만 확인을 거쳐 요청하고 캔버스로 포커스를 돌린다. */
    confirmTravel(portalId: string) {
      if (!choosing || view.portalHere?.id !== portalId) return;
      const action = interaction(view);
      choosing = false;
      canvas.focus();
      if (action.kind === 'oneWay') submit(action.intent);
      else show();
    },
    /** 현재 조우에 대한 선택만 수락하고 조작 포커스를 복원한다. */
    choose(encounterId: string, choiceId: string) {
      if (!choosing || view.encounterHere?.id !== encounterId) return;
      choosing = false;
      canvas.focus();
      submit({ kind: 'field', action: { type: 'interact', choiceId } });
    },
    /** 이미 방문한 지역으로의 귀환을 관문 명령으로 예약한다. */
    revisit(portalId: string) {
      reserve({ kind: 'portal', action: { type: 'travel_portal', portalId } });
    },
    /** 관문의 양방향 여부에 따라 일방통행 확인을 명시해 예약한다. */
    travel(portal: View['visiblePortals'][number]) {
      reserve({ kind: 'portal', action: { type: 'travel_portal', portalId: portal.id, confirmOneWay: !portal.bidirectional } });
    },
    /** 가방에서 발밑 물품을 줍는 행동을 예약한다. */
    pickup() { reserve({ kind: 'pickup' }); },
    selectTile, replay,
    /** 이 화면의 연출 강도 설정만 교체한다. */
    setMix(value: Mix) { mix = value; },
    /** 오디오와 장면을 정리하고 입력 리스너·타이머·프레임 요청과 보유한 잠금을 해제한다. */
    dispose() {
      sound.dispose();
      abort.abort();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      releasePointer();
      scene.dispose();
    }
  };
}
