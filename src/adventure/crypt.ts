import { silk } from '../application/web.ts';
import { brassRimHeight } from './guidance.ts';
import type { SceneryCell } from '../application/scenery.ts';
import { drawCourt } from './court.ts';
import { drawVillage } from './village.ts';
import { createSky, drawKeep } from './sky.ts';
import { forms, size, wingOf } from '../engine/stature.ts';
import { groundHeight, heightAt } from '../engine/elevation.ts';
import { captureLanding, createStairwell, stairMouth, stairPose, type Flight } from './stairs.ts';
import { floorModel, weaponShape } from './models.ts';
import { lampGrid, type Lamp } from './lamp.ts';
import { drawWall } from './wall.ts';
import { masonry } from './masonry.ts';
import { stoneMap, stoneFaces } from './stone.ts';
import { position, reactionPose, walkingPose, type Reactions, type Walks } from './walk.ts';
import * as THREE from 'three';
import type { Preview } from '../application/skillPreview.ts';
import { breath, jet, wyvern } from './wyvern.ts';
import { bladeTrail, duelist, goldstring, jadeMage } from './masters.ts';
import { armor, wings, wingBody } from './giant.ts';
import { sweep } from '../application/guardian.ts';
import { arcs } from '../application/direct.ts';
import { enemyScale, eyeHeight } from '../application/projectile.ts';
import { dangerTiles } from './threats.ts';
import { hound, humanoid, ornaments, creature, prizeLight } from './ornaments.ts';
import { createRig } from './rig.ts';
import { castLight, dashCameraPose, pose, type Strike, type Mix } from './feel.ts';
import { drawSkillVfx } from './skillVfx.ts';
import type { observeExperimentalClock } from '../application/experimentalClock.ts';

export type View = ReturnType<typeof observeExperimentalClock>['observation'];

export interface ProjectedPopup {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly damage: number;
  readonly count: number;
  readonly killed: boolean;
  readonly opacity: number;
}

/**
 * WebGL 2 장면에서 엔진 x/y를 월드 x/z에 대응시킨다. 북쪽은 -z다.
 * 진단 범위 all은 화면 밖의 상자도 모두 전송한다. 화면을 닫을 때 dispose로 자원을 해제한다.
 */
export function createCrypt(canvas: HTMLCanvasElement, fieldSigns = false, extent: 'camera' | 'all' = 'camera') {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x100e15);
  scene.fog = new THREE.FogExp2(0x201c2b, 0.035);
  const sky = createSky(scene);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.025, 64);
  const lantern = new THREE.PointLight(0xffcf94, 2.6, 6, 1.5);
  // 광원 수를 고정해 시전마다 셰이더를 다시 컴파일하지 않는다.
  const magic = new THREE.PointLight(0xffffff, 0, 3.25, 1.5);
  const ambient = new THREE.HemisphereLight(0xd7e1ff, 0x766394, 1.07);
  scene.add(magic, lantern, ambient);
  const cube = new THREE.BoxGeometry();
  const rig = createRig(cube, scene);
  const map = stoneMap();
  const blade = bladeTrail();
  const stone = new THREE.MeshLambertMaterial({ map });
  const lamps = lampGrid(stone);
  const glow = new THREE.MeshBasicMaterial();
  const stairs = createStairwell(cube, stone, glow);
  const blocks = new THREE.InstancedMesh(cube, stone, 20000);
  const lights = new THREE.InstancedMesh(cube, glow, 6000);
  const frustum = new THREE.Frustum();
  const bounds = new THREE.Box3();
  const projection = new THREE.Matrix4();
  /** 월드 좌표의 상자가 통째로 화면 밖일 때만 생략한다. 조명과 공개 여부는 이 검사에 의존하지 않는다. */
  function inView(x: number, y: number, z: number, w: number, h: number, d: number) {
    if (extent === 'all') return true;
    bounds.min.set(x - w / 2, y - h / 2, z - d / 2);
    bounds.max.set(x + w / 2, y + h / 2, z + d / 2);
    // 32비트 인스턴스 좌표로 반올림될 때 가장자리에 걸리는 면을 보존한다.
    return frustum.intersectsBox(bounds.expandByScalar(.001));
  }
  const panels = stoneFaces(stone, inView);
  scene.add(blocks, lights, panels.flat, panels.raised);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const actor = new THREE.Object3D();
  // 동시에 등장하는 수만큼만 투명 배치를 만들고 이후 프레임에서 재사용한다.
  /** 동시에 사라지는 개체의 투명도를 따로 제어할 인스턴스와 재질을 장면에 추가한다. */
  function makeFade() {
    const material = stone.clone();
    material.onBeforeCompile = stone.onBeforeCompile;
    material.transparent = true;
    const mesh = new THREE.InstancedMesh(cube, material, 128);
    scene.add(mesh);
    return mesh;
  }
  const fades: ReturnType<typeof makeFade>[] = [];
  let fade: ReturnType<typeof makeFade> | undefined;
  const impactColor = new THREE.Color(0xffb557);
  let highlight = 0;
  let ground: View['ground'];
  /** 일반·발광·투명 묶음에 변환과 색을 한 칸 추가한다. 개체 부품에는 현재 자세 행렬을 적용한다. */
  function worldBox(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, lit = false, local = false) {
    // 개체 부품은 아직 자세 행렬을 적용하기 전이므로 월드 상자로 검사하지 않는다.
    if (!local && !inView(x, y, z, w, h, d)) return;
    const group = local && fade ? fade : lit ? lights : blocks;
    matrix.makeScale(w, h, d).setPosition(x, y, z);
    if (local) matrix.premultiply(actor.matrix);
    group.setMatrixAt(group.count, matrix);
    group.setColorAt(group.count++, color.setHex(tint).lerp(impactColor, local ? highlight : 0));
  }
  /** 전역 부품은 지면 높이를 더하고 로컬 부품은 모델 기준 높이를 유지한다. */
  function box(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, lit = false, local = false) {
    const level = !local && ground ? groundHeight(ground, { x, y: z }) : 0;
    worldBox(x, y + level, z, w, h, d, tint, lit, local);
  }
  /** 즉발은 100ms 동안 발사 흔적만, 그 외에는 준비 시간에 공개 궤적을 그린다. 시점을 돌려도 월드 방향은 유지한다. */
  function drawShot(strike: Strike, time: number, mix: Mix) {
    // 직선 관통 기술은 drawSkillVfx의 초승달 검기/장거리 빔으로 표현한다.
    if (strike.aoe?.shape === 'line_pierce') return;
    const path = strike.path;
    const end = strike.start === strike.impactAt ? strike.start + 100 : strike.impactAt;
    if (!path || time >= end) return;
    /** 사선의 진행 거리에서 발판 기준의 상대 높이를 칸 단위로 계산한다. */
    const shotHeight = (d: number) => path.height + path.slope * d -
      groundHeight(ground, { x: path.origin.x + path.dx * d, y: path.origin.y + path.dy * d });
    const progress = (time - strike.start) / (end - strike.start);
    const head = path.distance * progress;
    const bolt = strike.cue?.[0] === 'bolt' || strike.cue?.[0] === 'lance';
    const tint = strike.cue?.[1] ?? 0xffdf96;
    if (bolt && mix.level > .35) {
      magic.position.set(path.origin.x + path.dx * head, path.height + path.slope * head, path.origin.y + path.dy * head);
      magic.intensity = Math.min(1.5, mix.level) * 2.4;
    }
    for (let i = 0; i < 12; i++) {
      const d = head - i * .042;
      if (d < .24) break;
      const size = Math.min(1, d) * (i === 0 ? (bolt ? .17 : .085) : (bolt ? .095 : .036) * (1 - i / 16));
      if (i > 0 && mix.level > .35 && !mix.off.includes('sparks')) {
        const angle = i * 2.4 + progress * 4;
        const offset = Math.min(1, d) * (bolt ? .095 : .045) * Math.sin(angle);
        const spark = size * .5;
        box(path.origin.x + path.dx * d - path.dy * offset, shotHeight(d) + .07 * Math.cos(angle),
          path.origin.y + path.dy * d + path.dx * offset, spark, spark, spark, tint, true);
      }
      box(path.origin.x + path.dx * d, shotHeight(d), path.origin.y + path.dy * d,
        size, size, size, i === 0 ? 0xfff7dc : tint, true);
    }
  }
  /** 논리 시각과 연출 설정에 따라 주문 조명·표식을 갱신하고 효과가 없으면 광량을 없앤다. */
  function illuminate(strike: Strike | undefined, time: number, mix: Mix) {
    const cue = strike && castLight(strike, time, mix);
    magic.intensity = cue?.intensity ?? 0;
    if (!cue || !strike) return;
    const { center, t, tint, radius, charge } = cue;
    const action = strike.cue?.[0];
    magic.color.setHex(tint);
    // 전용 월드 VFX(drawSkillVfx)가 있는 기술은 광원만 유지하고 중복 입자 구름을 생략해 가독성을 높인다.
    if (strike.path && charge || strike.aoe || strike.dash || strike.skillId) return;
    // 모델 속에 빛이 묻히지 않도록 시전자 쪽 면을 비춘다.
    const dx = strike.origin.x - center.x, dz = strike.origin.y - center.y;
    const offset = 0.78 / Math.max(1, Math.hypot(dx, dz));
    magic.position.set(center.x + dx * offset, 0.72, center.y + dz * offset);
    if (mix.off.includes('sparks')) return;
    const baseSize = charge ? 0.009 + 0.009 * t : (dx === 0 && dz === 0 ? 0.025 : 0.069) * (1 - t);
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16 + (charge ? -t : t) * 1.6;
      const ring = action === 'storm' ? radius * (.4 + (i % 6) * .12)
        : action === 'blast' ? radius * 1.45 : action === 'focus' ? .55 : radius;
      const x = center.x + ring * Math.cos(angle);
      const z = center.y + ring * Math.sin(angle);
      // 가까운 폭발의 파편이 카메라를 통과하며 화면을 덮지 않게 한다.
      const distance = Math.hypot(x - strike.origin.x, z - strike.origin.y);
      if (distance < .18) continue;
      const size = baseSize * Math.min(1, distance * (charge ? 1.5 : .85));
      const h = charge ? 0.68 + 0.045 * Math.sin(4 * angle + t * 5)
        : 0.16 + Math.sqrt(t) * (0.56 + (i % 4) * 0.41);
      if (!charge && action === 'heal') {
        box(x, h, z, size * 4, size, size, tint, true);
        box(x, h, z, size, size * 4, size, tint, true);
      } else if (!charge && (action === 'barrier' || action === 'guard')) {
        box(x, .49, z, size, (1 - t) * .32, size, tint, true);
      } else {
        const height = action === 'cry' || action === 'spin' ? .72 : action === 'storm' ? 1.7 - h : h;
        box(x, height, z, size, size * (i % 4 ? 1 : 3.2), size, i % 4 ? tint : 0xfff5ce, true);
      }
      if (!charge && i % 2 === 0) {
        box(x, 0.09, z, size * 1.8, size * 0.5, size * 1.8, tint, true);
      }
    }
  }
  let area: Preview | undefined;
  /** 예상 범위가 바뀔 때만 장면 갱신을 예약한다. */
  function mark(next: Preview | undefined) {
    if (area === next) return;
    area = next;
    dirty = true;
  }
  /** 공개 관찰과 보간된 동작으로 지형·물품·몸체·광원의 배치를 다시 채운다. 판정 상태는 변경하지 않는다. */
  function update(view: View, scenery: readonly SceneryCell[], walks: Walks, reactions: Reactions, now: number, mix: Mix, strike?: Strike, flinch = 0, time = 0) {
    ground = view.ground;
    const fungal = view.biome === 'fungal_cavern';
    const forest = view.rules >= 70 && view.currentNodeId === 'forest';
    const snow = view.rules >= 72 && (view.currentNodeId === 'peaks' || view.currentNodeId === 'pass');
    const flooded = view.rules >= 68 && (view.currentNodeId === 'fk_lake' || view.currentNodeId === 'fk_sunken_temple') ||
      view.rules >= 72 && view.currentNodeId === 'fort';
    const volcanic = view.biome === 'obsidian_sanctum';
    const field = fieldSigns ? view.court ? 'court' : view.street ?? view.hall : undefined;
    const palette = field && masonry[field];
    const quiet = field === 'court' || field === 'gallery';
    lantern.color.setHex(field === 'gallery' ? 0xa6ccff : fungal ? 0x92daff : volcanic ? 0xff8956 : 0xffcf94);
    const lampTint = field === 'gallery' ? 0x759ddf : fungal ? 0x796bff : volcanic ? 0xff4318 : 0xff923e;
    blocks.count = lights.count = 0;
    panels.reset(quiet, view.position.x, view.position.y);
    for (const draw of [drawKeep, drawCourt]) draw(view, worldBox);
    if (view.pulse) {
      const { x, y, height, kind } = view.pulse;
      const wave = kind === 'wave';
      if (kind === 'flame') box(x, height, y, .3, 3, .3, 0xff4811, true);
      else box(x, height, y, wave ? 3 : .3, wave ? .2 : .3, .3, wave ? 0xffb832 : 0x72dfff, true);
      box(x, height, y, wave ? 2.9 : .15, .08, .32, 0xffffff, true);
    }
    if (view.barrage) {
      const locked = view.barrage.stage === 'lock';
      const tint = view.barrage.pattern === 'salvo' ? locked ? 0xffbd45 : 0x44f9ed
        : view.barrage.pattern === 'fan' ? 0xff9933 : 0xd089ff;
      for (const { x, y } of view.barrage.points) {
        box(x, .065, y, locked ? .14 : .075, .025, locked ? .14 : .075, tint, true);
        if (locked) box(x, .096, y, .055, .035, .055, 0xffffff, true);
      }
    }
    for (const bolt of view.bolts ?? []) {
      if (bolt.pattern) {
        const tint = bolt.pattern === 'salvo' ? 0x18f8e0 : bolt.pattern === 'fan' ? 0xff7421 : 0xb750ff;
        worldBox(bolt.pos.x, bolt.height, bolt.pos.y, .2, .2, .2, tint, true);
        worldBox(bolt.pos.x, bolt.height, bolt.pos.y, .22, .08, .22, 0xffffff, true);
        continue;
      }
      const length = bolt.longbow ? 9 : 6;
      for (let i = 0; i < length; i++) {
        const width = bolt.longbow && !i ? .19 : .09;
        const color = !i ? 0xffffff : bolt.longbow ? (i > 6 ? 0xed431c : 0xffd140) : 0xff9630;
        worldBox(bolt.pos.x - Math.sin(bolt.yaw) * i * .08, bolt.height,
          bolt.pos.y + Math.cos(bolt.yaw) * i * .08, width, width, width, color, true);
      }
    }
    if (view.fire) breath(box, view.fire, now, mix.level <= .35);
    for (const web of view.webs ?? []) {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        for (let n = 0; n <= 6; n++) {
          const d = n * silk.radius / 6;
          const x = web.pos.x + d * Math.cos(a), z = web.pos.y + d * Math.sin(a);
          if (view.visible[Math.round(z)]?.[Math.round(x)]) box(x, .027, z, .105, .035, .105, 0xafe8ed, true);
        }
      }
    }
    for (const mark of view.visibleTelegraphs) {
      if (mark.radius <= 0 || mark.damage !== 0 && !view.court && !view.hall && !view.street && !view.visibleBoss) continue;
      const radius = mark.radius;
      for (let i = 0; i < 32; i++) {
        const a = i * Math.PI / 16;
        // 회랑은 위험 칸의 중심과 실제 원주를 구분한다. 착지 후에는 그림자만 남는다.
        if (field === 'gallery') {
          const post = i % 4 === 0;
          box(mark.targetPos.x + Math.cos(a) * radius, post ? .13 : .06, mark.targetPos.y + Math.sin(a) * radius,
            .11, post ? .26 : .045, .11, post ? 0xfff4bc : 0xff9149, true);
          continue;
        }
        box(mark.targetPos.x + Math.cos(a) * radius, .09, mark.targetPos.y + Math.sin(a) * radius,
          .14, i % 4 ? .07 : .35, .14, 0xff89fe, true);
      }
    }
    illuminate(strike, time, mix);
    if (strike) drawShot(strike, time, mix);
    drawSkillVfx(box, strike, time, mix, /** 월드 좌표를 발판 기준 높이로 환산한다. */ (vx, vz) => groundHeight(ground, { x: vx, y: vz }));
    const flames: Lamp[] = [];
    const p = view.player.pos;
    const width = view.tiles[0]?.length ?? 0;
    const visible = new Map<number, SceneryCell>();
    for (const cell of scenery) visible.set(cell.y * width + cell.x, cell);
    // 미탐험 표면은 벽/바닥만 쓴다. 지도 기억이나 특수 타일 판정을 바꾸지 않는다.
    /** 아직 모르던 지형은 보이는 원경의 벽·바닥만 그리며 지도에는 기록하지 않는다. */
    function tileAt(x: number, z: number) {
      const tile = view.tiles[z]?.[x];
      if (tile !== 'unknown') return tile;
      const cell = visible.get(z * width + x);
      return cell && (cell.wall ? 'wall' : 'floor');
    }
    view.tiles.forEach(
      /** 격자 행을 월드의 z축으로 대응시켜 지형을 채운다. */
      (row, z) => row.forEach(
        /** 확인 가능한 타일에만 지면·벽과 허용된 명소를 배치한다. */
        (known, x) => {
          const tile = tileAt(x, z);
          if (!tile) return;
          const surface = known === 'unknown' ? visible.get(z * width + x)?.surface : ground?.[z]?.[x];
          const distance = Math.max(Math.abs(x - view.position.x), Math.abs(z - view.position.y));
          const seed = (x * 73 + z * 37 + x * z * 17) % 13;
          if (tile === 'wall') {
            drawWall(worldBox, tileAt, view.biome, x, z, surface, seed, distance, flames, panels, field);
            return;
          }
          // 눈·풀·바닥 자갈 같은 작은 장식만 줄인다. 턱과 위험 표식에는 적용하지 않는다.
          const detail = 1 - THREE.MathUtils.smoothstep(distance, 7, 11);
          const variation = quiet ? seed % 3 : seed;
          const water = flooded && surface?.level === 0 && tile === 'floor';
          const trail = x === 10 || z === 2 || z === 19;
          const tint = forest ? (trail ? 0x806345 : 0x435833) + variation * 0x020201
            : snow ? (surface && surface.level >= 1 ? 0xa9b9cb : 0x535a67) + (seed % 6) * 0x030303
            : water ? 0x18506a + (seed % 5) * 0x020404
            : (palette?.floor ?? (fungal ? 0x363950 : volcanic ? 0x41393e : 0x706967)) + variation * 0x030303;
          if (surface) {
            // 기울어진 윗면과 아랫면의 네 모서리까지 포함한다.
            if (inView(x, surface.level - 2, z, 1, 4 + Math.abs(surface.riseX) + Math.abs(surface.riseY), 1)) {
              // 정육면체의 윗면을 보행 평면에 맞추고 아래는 절벽의 옆면으로 채운다.
              matrix.set(1, 0, 0, x, surface.riseX, 4, surface.riseY, surface.level - 2,
                0, 0, 1, z, 0, 0, 0, 1);
              blocks.setMatrixAt(blocks.count, matrix);
              blocks.setColorAt(blocks.count++, color.setHex(tint));
            }
            if (snow && detail && tile === 'floor' && surface.level >= 1 && seed < 4) {
              worldBox(x - .15, surface.level + .012, z + .19, .62 * detail, .026, .25 * detail, 0xe6eff7);
              worldBox(x + .06, surface.level + .014, z + .04, .32 * detail, .03, .19 * detail, 0xd9e3ef);
            }
            if (forest && detail && !trail && seed < 3 && tile === 'floor') {
              const y = surface.level;
              worldBox(x - .18, y + .03, z + .2, .24 * detail, .06, .15 * detail, 0x566536);
              worldBox(x - .08, y + .11 * detail, z + .2, .04, .21 * detail, .06, 0x8a9741);
              if (!seed) worldBox(x + .07, y + .08 * detail, z + .32, .09, .15 * detail, .04, 0x879456);
            }
            // 얕은 물은 보행 높이를 바꾸지 않는다. 보이는 수면에만 파문을 올려 함정과 턱의 색을 가리지 않는다.
            if (water && detail && seed < 5 && view.visible[z]?.[x]) {
              const wave = mix.level <= .35 ? 0 : .09 * Math.sin(time * .0025 + x + z * 2);
              worldBox(x + .11, .006, z + wave, (.45 + seed * .05) * detail, .012, .042, 0x558f9e, true);
              worldBox(x - .13, .006, z + .15 + wave, .26 * detail, .012, .03, 0x80bac5, true);
            }
            // 현재 보이는 높은 모서리에만 황동 턱을 두른다. 착지 가능 여부는 점유와 공중 입력에 달려 있다.
            if (view.rules >= 31 && view.jumpEnabled && view.visible[z]?.[x]) {
              for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
                const top = brassRimHeight(view, x, z, dx, dz);
                if (top === undefined) continue;
                worldBox(x + dx * .5, top - .055, z + dz * .5,
                  dx ? .04 : .94, .11, dz ? .04 : .94, 0xd9a953, true);
              }
            }
            if (surface.ceiling !== null) {
              const roof = surface.ceiling;
              worldBox(x, roof + .06, z, 1, .12, 1, fungal ? 0x312948 : 0x483e50);
              if (fungal && seed <= 2 && roof - surface.level >= 3) {
                const length = .34 + seed * .16;
                worldBox(x, roof - .15, z, .63, .3, .63, 0x413365);
                worldBox(x, roof - .3 - length / 2, z, .25, length, .25, 0x5e4780);
                if (!seed) worldBox(x, roof - .3 - length, z, .13, .18, .13, 0x65d1d5, true);
              }
              // 높은 지하실의 천장에 들보를 두르고 교차점에 호박색 등잔을 단다.
              if (!fungal && view.campaignCombat && roof - surface.level >= 3) {
                if (z % 6 === 3) worldBox(x, roof - .13, z, 1, .26, .54, 0x615266);
                if (x % 6 === 2) worldBox(x, roof - .08, z, .4, .16, 1, 0x796a72);
                if (x % 6 === 2 && z % 6 === 3) {
                  worldBox(x, roof - .29, z, .63, .12, .63, 0xb5895d);
                  worldBox(x, roof - .4, z, .37, .13, .37, 0xffc37e, true);
                }
              }
            }
          }
          const portal = (tile === 'stairs_down' || tile === 'stairs_up') &&
            view.visiblePortals.find(/** 지형 칸을 공개된 관문 정보와 연결한다. */ entry => entry.pos.x === x && entry.pos.y === z);
          if (portal) {
            const locked = view.gateSealed || portal.bossLocked || (portal.requiredSealCount ?? 0) > view.collectedSeals.length;
            if (portal.landmark === 'mill') {
              for (let i = 1; i < 12; i++) {
                const angle = i * Math.PI / 6;
                box(x + Math.sin(angle) * .72, 1.05 + Math.cos(angle) * .72, z - .48, .32, .28, .18, 0xb27c45);
              }
              box(x, 1.05, z - .48, .14, 1.35, .14, 0x865337);
              box(x, 1.05, z - .48, 1.35, .14, .14, 0x865337);
            } else if (portal.landmark === 'rail') {
              for (let i = 0; i < 5; i++) box(x, .025, z + i * .4, .9, .05, .16, 0x744424);
              for (const side of [-1, 1]) box(x + side * .25, .07, z + .8, .08, .07, 1.96, 0xbac6d7);
            } else if (portal.landmark === 'brazier') {
              box(x, .54, z - .48, .42, 1.08, .42, 0x6f5043);
              box(x, 1.1, z - .48, .84, .16, .7, 0xa47752);
              box(x, 1.22, z - .48, .54, .14, .42, 0x242128);
              for (const side of [-1, 1]) box(x + side * .37, 1.28, z - .48, .1, .28, .68, 0xb3916c);
            } else if (portal.landmark === 'flag') {
              box(x - .4, .62, z, .08, 1.24, .08, 0xad8460);
              box(x - .15, 1.12, z, .5, .25, .08, 0xbe5438);
            }
            const rune = locked ? 0xff6342 : portal.conquered ? 0xffcf52 : 0x51ffdc;
            const height = view.isHub ? .085 : .48;
            if (!surface) {
              box(x, 1.85, z, 1, .12, 1, 0x483e50);
              box(x, -.05, z, 1, .1, 1, 0x302d42);
            }
            for (const side of [-1, 1]) {
              box(x, .015, z + side * .35, .72, .03, .045, rune, true);
              box(x + side * .35, .015, z, .045, .03, .72, rune, true);
              for (const end of [-1, 1]) {
                const a = x + side * .38, b = z + end * .38;
                box(a, height / 2, b, .12, height, .12, 0x47415d);
                box(a, height + .01, b, .14, .05, .14, 0xcc9758);
                box(a, height + .06, b, .075, .06, .075, rune, true);
              }
            }
            return;
          }
          if (tile === 'stairs_down' || tile === 'stairs_up') {
            stairMouth(box, x, z, tile === 'stairs_down', x === p.x && z === p.y);
            return;
          }
          if (!surface) box(x, -0.065, z, 1, 0.13, 1, tint);
          if (!surface) box(x, 1.85, z, 1, 0.12, 1, 0x483e50);
          if (detail && !quiet && seed % 4 === 0) box(x + 0.24, 0.008, z - 0.26, 0.15 * detail, 0.016, 0.09 * detail, 0x534b4e);
          if (tile === 'stairs_exit') {
            for (let k = 0; k < 5; k++) {
              const h = 0.06 * (k + 1);
              box(x, h / 2, z + 0.34 - k * 0.17, 0.86, h, 0.17, 0x938578);
              box(x, h, z + 0.41 - k * 0.17, 0.83, 0.014, 0.022, 0xffd46e, true);
            }
          } else if (volcanic && view.rules >= 63 && surface && tile === 'fire_trap' && !surface.crossing) {
            // 이미 발견한 화염 칸만 채운다. 석로와 닿은 경계를 남겨 안전한 폭을 읽게 한다.
            box(x, .009, z, .98, .016, .98, 0xbf3217, true);
            for (const side of [-1, 1]) {
              const glow = side * (.11 + seed % 4 * .06);
              box(x + glow, .024, z + side * .18, .54, .014, .21, 0xff6213, true);
              box(x + glow, .033, z + side * .21, .28, .01, .07, 0xffd453, true);
            }
            if (detail) box(x, .04, z, .31 * detail, .052, .18 * detail, 0x3b2834);
          } else if (tile !== 'floor') {
            for (const offset of [-0.32, 0, 0.32]) box(x, 0.012, z + offset, 0.8, 0.02, 0.054,
              surface?.crossing ? 0x38ddff : tile === 'poison_cloud' ? 0xa0d668 : 0xf46138, true);
          }
        }));
    fade = undefined;
    highlight = 0;
    const piles = new Map<string, View['loot'][number][]>();
    for (const item of view.loot) {
      const key = item.pos.x + ',' + item.pos.y;
      const pile = piles.get(key);
      if (!pile) piles.set(key, [item]);
      else if (pile.length < 4) pile.push(item);
    }
    for (const pile of piles.values()) pile.forEach(
      /** 한 칸에 쌓인 물품이 구분되도록 표시 순서에 맞춰 모델을 놓는다. */
      (item, index) => {
        const { x, y } = item.pos;
        const stacked = pile.length > 1;
        const offset = stacked ? (index % 2 ? .19 : -.19) : 0;
        const z = y + (pile.length > 2 ? (index < 2 ? -.18 : .18) : 0);
        const level = groundHeight(ground, item.pos);
        actor.position.set(x + offset, level + .026, z);
        if (item.rarity === 'rare') {
          prizeLight(worldBox, x + offset, level, z, item.kind === 'weapon');
        } else if (view.rules >= 64 && view.campaignCombat && !stacked &&
          (item.kind === 'weapon' || item.kind === 'armor') && Math.hypot(p.x - x, p.y - y) >= 3) {
          // 현재 보이는 장비만 멀리서도 읽힌다. 등급·옵션과 무관하게 같은 빛을 쓴다.
          for (const i of [-2, -1, 0, 1, 2]) {
            const size = .19 - Math.abs(i) * .065;
            worldBox(x, level + .91 + .056 * i, z, size, .056, size, i > 0 ? 0xfff1c8 : 0xffc354, true);
          }
        }
        actor.scale.setScalar(stacked ? .62 : .84);
        const side = weaponShape(item) === 'bow' ? Math.PI / 2 : 0;
        actor.rotation.set(0, Math.atan2(p.x - x, p.y - y) + side - .28, 0);
        actor.updateMatrix();
        floorModel(
          /** 바닥 물품의 부품을 물품 자체의 변환에 맞춰 그린다. */
          (a, b, c, w, h, d, tint) => box(a, b, c, w, h, d, tint, false, true), item);
        box(x + offset, .02, z, stacked ? .18 : .28, .018, .078, 0xf5c673, true);
      });
    for (const { x, y } of view.encounters) {
      box(x, 0.22, y, 0.45, 0.44, 0.45, 0x696272);
      box(x, 0.5, y, 0.56, 0.12, 0.56, 0x998799);
      box(x, 0.72, y, 0.15, 0.23, 0.15, 0xc687ff, true);
    }
    for (const [i, local] of (view.campaign?.locals ?? []).entries()) {
      const { x, y } = local;
      box(x, .51, y, .42, .76, .31, [0x9d643d, 0x397166, 0x45547a][i] ?? 0x746233);
      box(x, 1.04, y, .32, .32, .32, 0xd8a574);
      box(x, 1.25, y, .4, .12, .38, 0x432f28);
      box(x, 1.58, y, .08, .18, .08, 0xffdf76, true);
    }
    const village = view.isHub && ground;
    if (village) drawVillage(view, box);
    if (view.forge) {
      const x = view.forge.x, y = view.forge.y - (village ? .7 : 0);
      box(x, .18, y, .64, .36, .55, 0x46313a);
      box(x, .38, y, .58, .05, .49, view.forgeSpent ? 0x33282a : 0xff6826, true);
      box(x, .43, y, .69, .07, .6, 0x282735);
      box(x, .54, y, .21, .18, .22, 0x554d54);
      box(x, .67, y, .56, .11, .29, 0x9590a1);
      box(x + .32, .69, y, .13, .07, .16, 0xd7c8ba);
      box(x - .1, .74, y, .28, .035, .09, 0xffbc45, true);
    }
    if (view.shop) {
      const x = view.shop.x, y = view.shop.y - (village ? .7 : 0);
      box(x, 0.26, y, 0.72, 0.52, 0.48, 0x804828);
      for (const d of [-0.3, 0.3]) box(x + d, 0.86, y, 0.06, 0.72, 0.06, 0x5b361e);
      for (let n = -2; n <= 2; n++) box(x + n * 0.18, 1.21, y, 0.18, 0.16, 0.74, n % 2 ? 0xffd671 : 0xcd5332, true);
    }
    for (const tile of area?.tiles ?? []) {
      const main = area?.center && tile.x === Math.round(area.center.x) && tile.y === Math.round(area.center.y);
      const tint = main ? 0xfff5b0 : 0xffad29;
      const h = view.tiles[tile.y]?.[tile.x]?.startsWith('stairs') ? 0.32 : 0.029;
      for (const side of [-0.46, 0.46]) {
        box(tile.x + side, h, tile.y, 0.035, 0.016, 0.94, tint, true);
        box(tile.x, h, tile.y + side, 0.94, 0.016, 0.035, tint, true);
      }
      if (main) {
        box(tile.x, h, tile.y, 0.35, 0.02, 0.05, tint, true);
        box(tile.x, h, tile.y, 0.05, 0.02, 0.35, tint, true);
      }
    }
    for (const { x, y } of dangerTiles(view)) {
      const h = view.tiles[y]?.[x]?.startsWith('stairs') ? 0.35 : 0.052;
      if (field === 'gallery') {
        for (const side of [-1, 1]) {
          box(x + side * .15, h, y, .11, .018, .32, 0xff6538, true);
        }
        continue;
      }
      for (const edge of [-0.4, 0.4]) {
        for (const k of [-0.3, 0, 0.3]) {
          box(x + edge, h, y + k, 0.055, 0.02, 0.18, 0xff352e, true);
          box(x + k, h, y + edge, 0.18, 0.02, 0.055, 0xff352e, true);
        }
      }
      for (let i = -2; i <= 2; i++) {
        box(x + i * 0.1, h, y + i * 0.1, 0.13, 0.018, 0.11, 0xff5e49, true);
      }
    }
    if (view.visibleRelicPos) {
      const { x, y } = view.visibleRelicPos;
      box(x, 0.34, y, 0.13, 0.35, 0.13, 0xffc24b, true);
      box(x, 0.55, y, 0.32, 0.14, 0.32, 0xffe99c, true);
    }
    /** 지면 표식 아래에 접지 그림자를 놓는다. 비룡은 공중에 있을 때도 지상에 넓은 그림자가 남는다. */
    function shadow(x: number, z: number, level: number, scale: number, opacity: number, wyvern: boolean) {
      if (wyvern) {
        worldBox(x, level + .009, z, 1.57, .009, 1.27, 0x342337);
        return;
      }
      worldBox(x, level + .003, z, .57 * scale * opacity, .004, .39 * scale, 0x382e3c);
      worldBox(x, level + .006, z, .43 * scale * opacity, .004, .49 * scale, 0x382e3c);
    }
    for (const outline of view.outlines ?? []) {
      const { x, y: z } = outline.pos;
      // 아직 밟지 않은 능선은 지도에 없더라도 이미 그리는 원경에 있을 수 있다.
      // 지면이 보이지 않으면 비행 높이를 추측하지 않고 그림자도 생략한다.
      const i = Math.round(x), j = Math.round(z);
      const surface = ground?.[j]?.[i] ?? visible.get(j * width + i)?.surface;
      const level = surface ? heightAt(surface, x - i, z - j) : ground ? undefined : 0;
      const h = level === undefined ? 0 : Math.max(0, outline.foot - level);
      const s = outline.scale;
      if (level !== undefined && (outline.foot === level || outline.form === 'wyvern')) {
        shadow(x, z, level, s, 1, outline.form === 'wyvern');
      }
      if (outline.form === 'wyvern' || outline.form === 'longbow') {
        actor.position.set(x, outline.foot, z);
        actor.scale.setScalar(1);
        actor.rotation.set(0, Math.PI - (outline.facing ?? Math.PI), 0);
        actor.updateMatrix();
        if (outline.form === 'longbow') goldstring(box, view.bow?.stage, time, mix.level <= .35);
        else wyvern(box, undefined, h, now, mix.level <= .35);
        continue;
      }
      // 익명 몸체는 공개된 발 위치와 크기만 따른다. 식별자·보행 기록으로 직전 적을 찾지 않는다.
      actor.position.set(x, outline.foot, z);
      actor.scale.setScalar(s);
      actor.rotation.set(0, Math.atan2(view.position.x - x, view.position.y - z), 0);
      actor.updateMatrix();
      if (outline.form === 'hound') {
        hound(box, undefined, true, 0);
      } else if (outline.form === 'weaver' || outline.form === 'beetle') {
        creature(box, outline.form === 'weaver' ? 'spider' : 'beetle');
      } else if (outline.form && wingOf(outline)) {
        wingBody(box, { form: outline.form, lift: h, warning: undefined }, now, mix.level <= .35, false);
      } else if (s === size.gallery) {
        wings(box, time, mix.level <= .35);
        creature(box, 'spirit');
      } else if (s >= size.gallery) {
        armor(box, { phase: 1 }, time, true);
      } else {
        humanoid(box);
      }
    }
    blade(box, view, time);
    let fading = 0;
    for (const mesh of fades) mesh.count = 0;
    const focal = .5 / Math.tan(camera.fov * Math.PI / 360);
    for (const enemy of view.visibleEnemies) {
      const reaction = reactionPose(reactions.get(enemy.id), now);
      const preparation = view.campaignCombat && !enemy.form && !enemy.stature ? enemy.warning : undefined;
      const draw = preparation?.duration ? Math.max(0, 1 - (preparation.impactAt - now) / preparation.duration) : 0;
      const thrust = reaction.thrust + (preparation?.ranged ? mix.level <= .35 ? .55 : draw * .75 : 0);
      const proximity = Math.hypot(enemy.pos.x - view.position.x, enemy.pos.y - view.position.y);
      // 비좁은 길의 반 칸 접촉에서도 뒤쪽 경고와 바닥이 보이도록 한다.
      const edge = proximity - .25 * enemyScale(enemy);
      // 비룡이 회전하며 목으로 가린 양옆과 잔불도 볼 수 있게 흉곽에 근접할수록 옅어진다.
      const opacity = enemy.wyvern ? Math.min(reaction.opacity, Math.max(.3, (proximity - .96) * .75))
        : view.campaignCombat ? Math.min(reaction.opacity, Math.max(.36, (edge - .2) * .96))
        : enemy.rank || enemy.stature ? Math.min(reaction.opacity, Math.max(.32, (edge - .1) * 2)) : reaction.opacity;
      fade = undefined;
      if (opacity < 1) {
        fade = fades[fading] ?? makeFade();
        fades[fading++] = fade;
        fade.count = 0;
        fade.material.opacity = opacity;
      }
      const facing = enemy.stature ? view.position : p;
      const dx = enemy.pos.x - facing.x, dy = enemy.pos.y - facing.y;
      // 방패는 충격을 받아 내고 가벼운 보병은 크게 젖힌다.
      const braced = (view.campaignCombat || view.rules >= 23 && view.court) && enemy.silhouette === 'shield';
      const recoil = Math.max(reaction.recoil, strike?.hits.some(
        /** 공격에 맞은 개체에만 이번 타격의 강조를 적용한다. */
        hit => hit.id === enemy.id) ? flinch * (braced ? .4 : 1) : 0);
      highlight = mix.off.includes('flash') || mix.level <= 0.35 ? 0 : Math.min(0.85, recoil * 4);
      const lean = recoil / Math.max(.1, Math.hypot(dx, dy));
      const walk = enemy.form || enemy.stature ? undefined : walks.get(enemy.id);
      const pos = walk ? position(walk, now) : { ...enemy.pos, t: 1 };
      if (enemy.warning?.strike === 'sweep') {
        for (let i = -16; i <= 16; i++) {
          const a = enemy.warning.yaw + i * sweep.halfAngle / 16;
          box(pos.x + Math.sin(a) * sweep.reach, .08, pos.y - Math.cos(a) * sweep.reach,
            .12, i % 4 ? .09 : .45, .12, 0xff8f22, true);
        }
      }
      if (enemy.warning && enemy.form && !enemy.cut) {
        for (let d = .65; d <= (enemy.warning.rush ? (enemy.warning.rush - 1) * Math.hypot(Math.round(Math.sin(enemy.warning.yaw)), Math.round(Math.cos(enemy.warning.yaw))) + 1.4 : 1.96); d += .2) {
          const px = pos.x + Math.sin(enemy.warning.yaw) * d, py = pos.y - Math.cos(enemy.warning.yaw) * d;
          if (!view.visible[Math.round(py)]?.[Math.round(px)] || view.tiles[Math.round(py)]?.[Math.round(px)] === 'wall') break;
          box(px, .025, py, .115, .045, .115, 0xff9729, true);
        }
      }
      if (enemy.warning && (enemy.rank || preparation?.duration)) {
        const { yaw, ranged: arrow } = enemy.warning;
        for (const angle of arrow ? [yaw] : [yaw - arcs.sword.halfAngle, yaw, yaw + arcs.sword.halfAngle]) {
          for (let d = .35; d <= (arrow ? 4 : arcs.sword.reach); d += .2) {
            const px = pos.x + Math.sin(angle) * d, py = pos.y - Math.cos(angle) * d;
            if (!view.visible[Math.round(py)]?.[Math.round(px)] || view.tiles[Math.round(py)]?.[Math.round(px)] === 'wall') break;
            if (arrow) {
              const distance = Math.hypot(px - view.position.x, py - view.position.y);
              if (distance < .72) break;
              // 카메라로 곧장 향하는 사선은 가까운 점이 사수의 활과 얼굴까지 덮는다. 화면에서 보이는 각폭을 제한한다.
              const size = Math.min(.065, distance * .011);
              worldBox(px, groundHeight(ground, pos) + eyeHeight + d * (enemy.warning.slope ?? 0),
                py, size, size * .68, size, 0xffdb5e, true);
            } else box(px, .08, py, .09, .06, .09, 0xff6734, true);
          }
        }
      }
      const ranged = enemy.role === 'ranged';
      const offset = enemy.form || enemy.stature ? 0 : lean - (ranged ? 0.035 : 0.14) * thrust / Math.max(.1, Math.hypot(dx, dy));
      const x = pos.x + dx * offset, y = pos.y + dy * offset;
      const scale = enemyScale(enemy);
      shadow(x, y, groundHeight(ground, { x, y }), scale, opacity, Boolean(enemy.wyvern));
      const { swing, bounce } = walkingPose(enemy.stepProgress ?? pos.t, mix.level <= 0.35);
      const squash = enemy.silhouette === 'ooze' || enemy.silhouette === 'cap' ? bounce * 0.17 : 0;
      actor.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5).multiplyScalar(scale);
      const floating = enemy.silhouette === 'spirit' || enemy.silhouette === 'flame';
      actor.position.set(x, groundHeight(ground, pos) + (enemy.lift ?? 0) + (floating ? 0.13 : 0.045) * bounce * scale, y);
      // 모형은 로컬 +Z가 정면이며 논리 yaw는 북쪽(-Z)에서 시계 방향이다.
      const heading = enemy.facing === undefined ? Math.atan2(-dx, -dy) : Math.PI - enemy.facing;
      if (enemy.form || enemy.stature) actor.rotation.set(0, heading, 0);
      else actor.rotation.set(-recoil - (ranged || mix.level <= .35 ? 0 : draw * .16) + thrust * (ranged ? -0.09 : 0.19),
        heading + (enemy.facing === undefined ? thrust * .24 : 0), recoil - thrust * 0.08 + swing * 0.075, 'YXZ');
      if (enemy.poise === 'staggered') {
        actor.rotation.x = -.32;
        actor.rotation.z = .18;
      } else if (enemy.poise === 'braced') actor.rotation.x = .11;
      if (enemy.retaliation && !enemy.retaliation.committed) {
        // 회전과 무관한 고정 표식. 동작 감소에서도 보복 중인 몸체를 찾을 수 있다.
        const top = actor.position.y + (enemy.form ? forms[enemy.form].height : 1.3 * scale) + .18;
        worldBox(x, top, y, .36, .06, .06, 0xffb43b, true);
        worldBox(x, top, y, .06, .06, .36, 0xffb43b, true);
        actor.rotation.x += .14;
      }
      actor.updateMatrix();
      if (enemy.form === 'longbow') {
        goldstring(box, view.bow?.stage, time, mix.level <= .35);
        continue;
      }
      if (enemy.form === 'mage') {
        jadeMage(box, enemy, time, mix.level <= .35);
        continue;
      }
      if (enemy.form === 'duelist') {
        duelist(box, enemy, time, mix.level <= .35);
        continue;
      }
      if (enemy.wyvern) {
        wyvern(box, enemy.wyvern, enemy.lift ?? 0, now, mix.level <= .35);
        if (view.fire?.live && enemy.wyvern.phase === 'land' && enemy.wyvern.progress < .48) jet(box, view.fire, enemy);
        continue;
      }
      if (enemy.form && enemy.flight) {
        wingBody(box, enemy, time, mix.level <= .35, view.visibleTelegraphs.some(t =>
          t.actorId === enemy.id && t.earliestImpactAt !== null && t.earliestImpactAt - now <= 800));
        continue;
      }
      if (enemy.form === 'beetle' && enemy.warning) {
        actor.rotation.x = .19;
        actor.updateMatrix();
      }
      // 화면 중앙에 선 보통 체형의 투영 높이 비율이다. 식별 후의 작은 장식에만 쓴다.
      const projected = scale * focal / Math.max(.1, proximity);
      const emphasis = .45 + .55 * THREE.MathUtils.smoothstep(1.3 * projected, .08, .23);
      // 0.038칸인 눈이 한 픽셀에 못 미치면 원래 크기까지 보강해 점멸을 줄인다.
      const detail = Math.min(1, Math.max(emphasis, 1.1 / (.038 * projected * canvas.height)));
      if (enemy.form === 'hound') {
        hound(box, enemy, mix.level <= .35, detail);
        continue;
      }
      if (enemy.stature === 'heart' || enemy.stature === 'shrine') {
        armor(box, enemy, time, mix.level <= .35);
        continue;
      }
      if (enemy.stature && enemy.lift) wings(box, time, mix.level <= .35);
      ornaments(box, enemy, mix.level <= 0.35 ? 0 : time, view.visibleTelegraphs.some(
        /** 해당 적이 공개 예고를 준비 중이면 장식에도 반영한다. */
        t => t.actorId === enemy.id));
      if (area?.targets.includes(enemy.id)) box(x, Math.min(1.73, 1.42 * scale), y, 0.18, 0.1, 0.18, 0xffcd4f, true);
      // 내려찍기 준비가 살아 있는 동안에만 방패를 세운다. 경직 때는 몸과 함께 내려간다.
      const raised = enemy.silhouette === 'shield' ? Boolean(enemy.warning) :
        enemy.form === 'weaver' && view.visibleTelegraphs.some(t => t.actorId === enemy.id);
      if (creature(box, enemy.silhouette, thrust, swing, raised)) continue;
      humanoid(box, { enemy, swing, bounce, thrust, ranged, detail });
    }
    lamps.update(width, view.tiles.length, lampTint, flames, tileAt);
    for (const mesh of [blocks, lights, panels.flat, panels.raised, ...fades]) {
      // 활성 상자만 전송한다. 맵 최대 용량 전체를 매 프레임 전송할 필요가 없다.
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!attribute) continue;
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      mesh.computeBoundingSphere();
    }
  }
  let baseFov = 72;
  let dirty = true;
  const resize = new ResizeObserver(/** 캔버스의 유효 크기가 바뀌면 렌더 크기와 카메라 종횡비를 맞춘다. */ () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    dirty = true;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resize.observe(canvas);
  let landing: ReturnType<typeof captureLanding> | undefined;
  let travelling = false, moving = false, lastDraw = -1;
  let lastMix: Mix | undefined;
  const scratchProj = new THREE.Vector3();
  return {
    /** 세로 시야각을 도 단위로 바꾸고 투영 행렬과 다음 화면을 갱신한다. */
    setFov(degrees: number) {
      baseFov = degrees;
      camera.fov = degrees;
      camera.updateProjectionMatrix();
      dirty = true;
    },
    /** 확정된 피격 좌표를 현재 카메라 화면 비율(%)로 투영한다. 화면 밖이면 제외한다. */
    projectHits(strike: Strike | undefined, now: number): ProjectedPopup[] {
      if (!strike || !strike.hitEvents?.length || now < strike.impactAt) return [];
      const elapsed = now - strike.impactAt;
      const duration = 680;
      if (elapsed >= duration) return [];
      const t = elapsed / duration;
      const lift = 1.62 + t * 0.45;
      const opacity = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      const out: ProjectedPopup[] = [];
      for (const hit of strike.hitEvents) {
        const y = groundHeight(ground, hit.pos) + lift;
        scratchProj.set(hit.pos.x, y, hit.pos.y).project(camera);
        if (scratchProj.z < -1 || scratchProj.z > 1) continue;
        const sx = (scratchProj.x * 0.5 + 0.5) * 100;
        const sy = (-scratchProj.y * 0.5 + 0.5) * 100;
        if (sx < 4 || sx > 96 || sy < 6 || sy > 90) continue;
        out.push({ id: `${strike.start}-${hit.targetId}`, x: sx, y: sy, damage: hit.damage, count: hit.count, killed: hit.killed, opacity });
      }
      // 일렬 관통 등으로 겹친 피해 팝업을 위로 띄워 모두 읽히게 한다.
      out.sort(/** 아래쪽 팝업부터 정렬해 겹치는 위쪽을 차례로 밀어 올린다. */ (a, b) => b.y - a.y);
      for (let i = 0; i < out.length; i += 1) {
        const current = out[i];
        if (!current) continue;
        for (let j = i + 1; j < out.length; j += 1) {
          const other = out[j];
          if (!other) continue;
          if (Math.abs(current.x - other.x) < 7 && Math.abs(current.y - other.y) < 5.5) {
            out[j] = { ...other, y: Math.max(8, current.y - 5.8) };
          }
        }
      }
      return out;
    },
    /** 지금 그리지 않고 다음 프레임에 장면을 다시 구성하도록 표시한다. */
    invalidate() { dirty = true; },
    mark,
    /** 필요한 장면만 갱신하며 계단 전환 시 출발 화면을 먼저 보존한다. 카메라 각은 라디안이고 연출 시각은 밀리초다. */
    draw(x: number, z: number, yaw: number, pitch: number, view: View, scenery: () => readonly SceneryCell[], time: number, mix: Mix, walks: Walks, reactions: Reactions, now: number, strike?: Strike, bob = 0, flight?: Flight) {
      const travel = flight && stairPose(flight, now, pitch);
      const redrawCamera = travelling || Boolean(travel);
      // update가 인스턴스 버퍼를 도착층으로 덮어쓰기 전에 출발층을 한 번만 그린다.
      if (travel?.departure && !travelling && lastDraw >= 0) landing = captureLanding(renderer, scene, camera);
      if (landing && !travel?.departure) {
        landing.dispose();
        landing = undefined;
      }
      travelling = Boolean(travel);
      const frameTime = strike ? Math.min(strike.ready, Math.max(strike.start, now)) : time;
      const dashCam = dashCameraPose(strike, frameTime, mix);
      const camX = dashCam ? dashCam.x : x;
      const camZ = dashCam ? dashCam.y : z;
      const desiredFov = baseFov + (dashCam?.fovDelta ?? 0);
      if (camera.fov !== desiredFov) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }
      const eye = (view.foot ?? groundHeight(view.ground, { x: camX, y: camZ })) + eyeHeight + bob + (dashCam?.eyeOffset ?? 0);
      const moved = redrawCamera || Boolean(dashCam) || camera.position.x !== camX || camera.position.y !== eye || camera.position.z !== camZ ||
        camera.rotation.y !== -yaw || camera.rotation.x !== pitch || camera.rotation.z !== (dashCam?.roll ?? 0);
      if (!moved && !dirty && now === lastDraw && mix === lastMix) return;
      lastDraw = now;
      lastMix = mix;
      const motion = strike && frameTime < strike.ready ? pose(strike, frameTime, mix) : undefined;
      const animated = mix.level > 0.35 && view.visibleEnemies.some(
        /** 정예·재생 연출이 움직일 때 정지한 장면의 재사용을 막는다. */
        e => e.eliteTrait || e.regeneration === 'active' || view.campaignCombat && e.warning?.duration);
      const walking = view.visibleEnemies.some(
        /** 논리 보폭이나 보행 연출이 끝나지 않은 적이 있으면 위치를 다시 그린다. */
        enemy => {
          if (enemy.stepProgress !== undefined && enemy.stepProgress < 1) return true;
          const walk = enemy.form || enemy.stature ? undefined : walks.get(enemy.id);
          return walk && now < walk.start + walk.duration;
        });
      const rebuild = moved || dirty || reactions.size > 0 || Boolean(motion) || moving || animated || walking;
      if (!rebuild && !(view.campaign?.weather === '비' && !mix.off.includes('sparks'))) return;
      camera.position.set(camX, eye + (motion?.shake ?? 0), camZ);
      camera.rotation.set(travel?.pitch ?? pitch, -yaw, dashCam?.roll ?? 0, 'YXZ');
      lantern.position.copy(camera.position);
      const weather = view.campaign?.weather;
      ambient.intensity = weather === '밤' ? .58 : weather === '비' ? .82 : weather === '낮' ? 1.35 : 1.07;
      sky.update(camera, view, time, !mix.off.includes('sparks'), fieldSigns && view.hall === 'heart');
      if (rebuild) {
        // 실내·야외 전환에서 원경 거리가 바뀐다. 새 시점과 투영을 확정한 뒤 같은 프레임에 배치한다.
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        update(view, scenery(), walks, reactions, now, mix, strike, motion?.flinch, frameTime);
        rig.particles(strike, motion);
      }
      dirty = false;
      moving = Boolean(motion) || walking || reactions.size > 0;
      renderer.render(scene, camera);
      if (flight && travel) {
        stairs.draw(renderer, camera, flight.down, travel);
        landing?.draw(travel.departure);
      }
      const walk = walks.get(view.player.id);
      const stride = walk && !motion ? Math.sin(position(walk, now).t * Math.PI) : 0;
      rig.draw(renderer, camera.aspect, view.weapon, motion && strike ? strike.family : view.wielded, travel?.stride ?? stride, motion);
    },
    /** 크기 관찰을 중지하고 장면에서 만든 전환 화면·도형·인스턴스·재질과 렌더러를 해제한다. */
    dispose() {
      resize.disconnect();
      landing?.dispose();
      sky.dispose();
      stairs.dispose();
      rig.dispose();
      for (const mesh of fades) { mesh.dispose(); mesh.material.dispose(); }
      panels.dispose();
      blocks.dispose();
      lights.dispose();
      cube.dispose();
      map.dispose();
      lamps.dispose();
      stone.dispose();
      glow.dispose();
      renderer.dispose();
    },
  };
}
