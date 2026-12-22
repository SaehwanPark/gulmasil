import { katanaScabbardModel, weaponModel } from './models.ts';
import type { View } from './crypt.ts';
import * as THREE from 'three';
import { colors, type Family, type Strike, type pose } from './feel.ts';

type Motion = ReturnType<typeof pose>;

/** 시점 장비는 월드 깊이와 분리해 인접 벽을 뚫고 사라지지 않게 한다. */
export function createRig(cube: THREE.BoxGeometry, scene: THREE.Scene) {
  const overlay = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(72, 1, 0.02, 3);
  const material = new THREE.MeshLambertMaterial();
  const equipment = new THREE.InstancedMesh(cube, material, 128);
  equipment.frustumCulled = false;
  const slashGeo = new THREE.RingGeometry(0.31, 0.37, 22, 1, -Math.PI * 0.42, Math.PI * 0.84);
  const slashMat = new THREE.MeshBasicMaterial({
    color: 0xdbeeff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
  });
  const slashArc = new THREE.Mesh(slashGeo, slashMat);
  slashArc.visible = false;
  slashArc.frustumCulled = false;
  const glow = new THREE.MeshBasicMaterial();
  const sparks = new THREE.InstancedMesh(cube, glow, 32);
  sparks.count = 0;
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sun = new THREE.DirectionalLight(0xffe9d0, 2.5);
  sun.position.set(-2, 4, 3);
  overlay.add(equipment, slashArc, sun, new THREE.HemisphereLight(0xffe8ce, 0x697398, 1.6));
  let lastSwingKey = -1;
  let slashSide = 1;
  const color = new THREE.Color();
  const spin = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const pivot = new THREE.Object3D();
  /** 손의 현재 변환에 부품의 위치·크기·색을 더해 장비 인스턴스 한 칸을 채운다. */
  function part(x: number, y: number, z: number, w: number, h: number, d: number, tint: number) {
    matrix.makeScale(w, h, d).setPosition(x, y, z).premultiply(pivot.matrix);
    equipment.setMatrixAt(equipment.count, matrix);
    equipment.setColorAt(equipment.count++, color.setHex(tint));
  }
  /** 준비 중 화면 안에서만 비행한다. 충돌 여부와 효과 지점은 공개 사건을 기다린다. */
  function projectile({ cue, spin, reach }: Motion, side: number) {
    if (!cue) return;
    const [action, tint] = cue;
    const flight = Math.min(1, reach * reach);
    pivot.position.set(side * (1 - reach), -.19 * (1 - reach), -.69 - 1.82 * flight);
    pivot.rotation.set(0, 0, 0);
    if (action === 'flask') {
      pivot.position.y += .28 * Math.sin(flight * Math.PI);
      pivot.rotation.z = spin * Math.PI;
    }
    pivot.updateMatrix();
    if (action === 'flask') {
      part(0, 0, 0, .125, .14, .125, tint);
      part(0, .09, 0, .055, .06, .055, 0xffddaa);
    } else if (action === 'bolt' || action === 'lance') {
      part(0, 0, 0, .095, .095, action === 'bolt' ? .1 : .58, tint);
      part(0, 0, .08, .049, .049, .17, 0xffefa5);
    } else if (action === 'arrow' || action === 'volley' || action === 'dart' || action === 'pierce') {
      for (const lane of action === 'volley' ? [-1, 0, 1] : [0]) {
        pivot.rotation.y = -.19 * lane;
        pivot.updateMatrix();
        part(lane * flight * .36, 0, 0, .018, .018, action === 'pierce' ? .76 : .32, tint);
        part(lane * flight * .36, 0, -.16, .044, .044, .055, tint);
      }
    }
  }
  /** 화면비와 걸음·공격 진행에 맞게 손과 소지품의 자세를 매 프레임 다시 구성한다. */
  function hands(weapon: View['weapon'], family: Family, motion: Motion | undefined, aspect: number, stride: number) {
    const action = motion?.cue?.[0];
    const tint = motion?.cue?.[1] ?? 0xffdf96;
    const reach = motion?.reach ?? 0;
    const spin = motion?.spin ?? 0;
    const isKatana = weapon?.weaponType === 'katana';
    const katanaGuard = isKatana && action === 'guard';
    const katanaDraw = isKatana && action === 'stab';
    const katanaWave = isKatana && action === 'pierce';
    const archery = action === 'arrow' || action === 'volley' || (action === 'pierce' && !isKatana && family === 'bow');
    const shield = action === 'bash' || action === 'throw' || action === 'guard';
    const meleeSkillArc = action === 'sweep' || action === 'spin' || action === 'chop' ||
      action === 'stab' || action === 'pierce' || action === 'bash' || action === 'lance';
    const swingRaw = shield ? 0 : motion?.swing ?? 0;
    // 카타나 기본 베기는 좌/우 사선 교차로 반복감을 줄인다.
    if (isKatana && motion && !motion.cue && motion.swing !== 0 && motion.seconds === 0 && lastSwingKey !== 1) {
      slashSide = -slashSide;
      lastSwingKey = 1;
    } else if (!motion || motion.swing === 0) {
      lastSwingKey = -1;
    }
    const swing = isKatana && !motion?.cue ? swingRaw * slashSide : swingRaw;
    const kick = motion?.kick ?? 0;
    const side = Math.min(0.39, aspect * 0.24);
    equipment.count = 0;
    slashArc.visible = false;
    pivot.position.set(-side, -0.37 + stride * 0.018, -0.6);
    pivot.rotation.set(-0.2, 0.55, -0.22);
    if (isKatana && weapon) {
      // 카타나 착용 시 왼손 방패 대신 칼집(납도 자세)을 배치한다.
      pivot.position.set(-side * 0.92, -0.44 + stride * 0.016, -0.58 - (katanaDraw ? reach * 0.08 : 0));
      pivot.rotation.set(0.45, 0.35, -0.78 + (katanaGuard ? 0.22 * reach : 0));
      pivot.updateMatrix();
      katanaScabbardModel(part, weapon);
    } else {
      if (shield) {
        const flying = action === 'throw';
        const depth = flying ? 1.92 * reach ** 2 : action === 'bash' ? .32 * reach : 0;
        pivot.position.set(-side * (1 - reach * (flying ? 1 : .75)),
          -.37 + reach * (flying ? .34 : .23), -.6 - depth + .045 * kick);
        pivot.rotation.set(-.2 + (flying ? reach * .85 : 0), .55 * (1 - reach),
          -.22 + (flying ? spin * Math.PI * 2 : .22 * reach));
      }
      pivot.updateMatrix();
      if (family !== 'bow' || shield) {
        for (let i = -3; i <= 3; i++) {
          const height = 0.39 - Math.abs(i) * 0.035;
          part(i * 0.055, 0, 0, 0.055, height, 0.045, 0xa58452);
          part(i * 0.055, 0, 0.009, 0.049, height - 0.045, 0.05, 0x334274);
        }
        for (const i of [-2, -1, 1, 2]) {
          part(i * 0.055, 0.152 - Math.abs(i) * 0.017, 0.038, 0.016, 0.016, 0.012, 0xe8c37d);
        }
        part(0, 0, 0.05, 0.09, 0.1, 0.05, shield ? tint : 0xdeaf5e);
      }
    }
    const ranged = family === 'bow' || family === 'spell';
    pivot.position.set(side - stride * 0.016 - swing * (ranged ? 0.08 : 0.29), -0.385 - stride * 0.022 + swing * 0.17, -0.59 - swing * 0.1 + kick * 0.055);
    pivot.rotation.set(-0.46 - swing * (ranged ? 0.29 : 0.85) + kick * 0.23, -0.42, -0.26 + stride * 0.055 + swing * (ranged ? 0.2 : 1.3));
    if (katanaGuard) {
      pivot.position.set(0.06, -0.24, -0.52);
      pivot.rotation.set(-0.18, -0.25, 0.92);
    } else if (katanaDraw) {
      // 준비(납도 응축) -> 발도 순간 수평으로 화면을 가르며 뻗는 2단계 동작.
      const slashed = (motion?.seconds ?? 0) > 0;
      if (slashed) {
        pivot.position.set(-side * 0.52, -0.18, -0.56 - 0.28 * reach);
        pivot.rotation.set(-0.35, 0.52, 1.32);
      } else {
        pivot.position.set(-side * 0.72 + reach * 0.45, -0.46 + 0.1 * reach, -0.54 - 0.14 * reach);
        pivot.rotation.set(-0.62 - 0.25 * reach, -0.25, -0.78 + 0.9 * reach);
      }
    }
    if (motion?.follow) {
      pivot.position.y += motion.follow * .09;
      pivot.rotation.z -= motion.follow * .58;
    }
    if (action === 'sweep' || action === 'spin') {
      pivot.rotation.z += reach * (action === 'spin' ? 2.4 : 1.25);
      pivot.position.x -= .18 * reach;
    } else if (action === 'stab' && !katanaDraw) {
      pivot.rotation.x -= .7 * reach;
      pivot.position.z -= .34 * reach;
    } else if (action === 'chop' || action === 'hammer') {
      pivot.position.y += reach * .23;
      pivot.rotation.z -= swing;
    } else if (action === 'heal' || action === 'barrier' || action === 'cry' || action === 'focus') {
      pivot.position.y += .14 * reach;
      pivot.rotation.z += .45 * reach;
    }
    pivot.updateMatrix();
    part(0, -0.1, 0, 0.09, 0.24, 0.095, 0x59392b);
    part(0, -0.012, 0, 0.11, 0.048, 0.11, 0x927354);
    if (action === 'hammer') {
      part(0, .21, 0, .05, .42, .05, 0x814c28);
      part(0, .4, 0, .32, .15, .15, tint);
    } else if (archery || motion?.flying && family === 'bow') {
      const bow = weapon?.weaponType === 'bow' ? weapon
        : { kind: 'weapon', weaponType: 'bow', defId: 'hunting_bow' } as const;
      weaponModel(part, bow, reach === 0);
    } else if (weapon && action !== 'flask' && action !== 'dart') weaponModel(part, weapon);
    // 초승달 슬래시 궤적: 카타나뿐 아니라 모든 근접 기술에 무기/속성 색으로 표시한다.
    const showArc = Boolean(motion) && (
      (isKatana && (Math.abs(swingRaw) > 0.15 || katanaDraw || katanaWave || katanaGuard)) ||
      (meleeSkillArc && !ranged && (reach > 0.12 || Math.abs(swingRaw) > 0.2))
    );
    const arcAlpha = showArc && motion
      ? Math.min(0.48, Math.max(Math.abs(swingRaw), reach) * (katanaGuard ? 0.28 : action === 'stab' ? 0.5 : 0.44))
      : 0;
    if (arcAlpha > 0.05) {
      slashArc.visible = true;
      slashMat.color.setHex(katanaWave ? 0x9de6ff : katanaGuard ? 0xdbeeff : tint);
      slashMat.opacity = katanaGuard ? arcAlpha * 0.6 : arcAlpha;
      const horizontalDraw = katanaDraw && (motion?.seconds ?? 0) > 0;
      const travelZ = katanaWave ? -0.78 - reach * 1.35 : horizontalDraw ? -0.72 : -0.68;
      slashArc.position.set(0, katanaGuard ? 0.02 : horizontalDraw ? -0.02 : -0.04, travelZ);
      const rollZ = katanaGuard ? Math.PI * 0.5
        : horizontalDraw ? 0
        : action === 'spin' ? spin * Math.PI * 2.5
        : action === 'chop' ? Math.PI * 0.35
        : slashSide > 0 ? -0.45 : Math.PI + 0.45;
      slashArc.rotation.set(katanaWave ? -0.15 : horizontalDraw ? Math.PI * 0.35 : 0.1, 0, rollZ);
      const s = katanaWave ? 1.1 + reach * 0.3 : katanaGuard ? 0.88 : horizontalDraw ? 1.25 : 0.98 + Math.abs(swingRaw) * 0.22;
      slashArc.scale.set(s, s, 1);
    }
    if (motion?.cue && !motion.flying && reach > 0 && motion.seconds === 0) projectile(motion, side);
    equipment.instanceMatrix.needsUpdate = true;
    if (equipment.instanceColor) equipment.instanceColor.needsUpdate = true;
  }
  /** 직전 불꽃을 비우고 확정된 명중 위치에서만 경과 초에 따라 파편을 흩뿌린다. */
  function particles(strike?: Strike, motion?: Motion) {
    sparks.count = 0;
    if (!strike || !motion) return;
    const t = motion.seconds;
    const source = strike.dash?.from ?? strike.origin;
    for (let i = 0; i < motion.count; i++) {
      const enemy = strike.hits[i % strike.hits.length];
      if (!enemy) break;
      const dx = enemy.pos.x - source.x, dz = enemy.pos.y - source.y;
      const speed = Math.max(0.001, Math.hypot(dx, dz));
      const angle = i * 2.4;
      const spread = Math.cos(angle) * (t + 0.035) * (1.1 + (i * 7 % 11) * 0.37);
      const back = 0.28 + t * (0.5 + (i % 4) / 4);
      const base = strike.casting ? 0.42 : 0.65;
      const size = Math.max(0.008, (0.018 + (i % 5) * 0.006) * (1 - t / 0.27) * (strike.melee ? 0.65 : base));
      matrix.makeRotationY(Math.atan2(dx, dz)).multiply(spin.makeRotationZ(angle)).scale(scale.set(size * 2.2, size * 0.72, size * 0.72));
      matrix.setPosition(enemy.pos.x + (dz * spread - dx * back) / speed,
        0.8 + (t + 0.035) * (1 + (1 + (i % 4)) * Math.sin(angle)) - 5 * t * t, enemy.pos.y - (dx * spread + dz * back) / speed);
      sparks.setMatrixAt(i, matrix);
      sparks.setColorAt(i, color.setHex(i % 3 ? strike.cue?.[1] ?? colors[strike.family] : 0xfff4cd));
      sparks.count++;
    }
    sparks.instanceMatrix.needsUpdate = true;
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
  }
  return { particles,
    /** 월드의 색을 보존하고 깊이 버퍼만 지운 뒤 별도 카메라로 양손을 겹쳐 그린다. */
    draw(renderer: THREE.WebGLRenderer, aspect: number, weapon: View['weapon'], family: Family, stride: number, motion?: Motion) {
      hands(weapon, family, motion, aspect, stride);
      eye.aspect = aspect;
      eye.updateProjectionMatrix();
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay, eye);
      renderer.autoClear = true;
    },
    /** 장비와 불꽃이 점유한 인스턴스 버퍼 및 재질을 해제한다. */
    dispose() { equipment.dispose(); sparks.dispose(); slashGeo.dispose(); slashMat.dispose(); material.dispose(); glow.dispose(); },
  };
}
