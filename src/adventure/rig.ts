import { weaponModel } from './models.ts';
import type { View } from './crypt.ts';
import * as THREE from 'three';
import { colors, type Family, type Strike, type pose } from './feel.ts';

type Motion = ReturnType<typeof pose>;

/** 시점 장비는 월드 깊이와 분리해 인접 벽을 뚫고 사라지지 않게 한다. */
export function createRig(cube: THREE.BoxGeometry, scene: THREE.Scene) {
  const overlay = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(72, 1, 0.02, 3);
  const material = new THREE.MeshLambertMaterial();
  const equipment = new THREE.InstancedMesh(cube, material, 80);
  equipment.frustumCulled = false;
  const glow = new THREE.MeshBasicMaterial();
  const sparks = new THREE.InstancedMesh(cube, glow, 32);
  sparks.count = 0;
  sparks.frustumCulled = false;
  scene.add(sparks);
  const sun = new THREE.DirectionalLight(0xffe9d0, 2.5);
  sun.position.set(-2, 4, 3);
  overlay.add(equipment, sun, new THREE.HemisphereLight(0xffe8ce, 0x697398, 1.6));
  const color = new THREE.Color();
  const spin = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const pivot = new THREE.Object3D();
  function part(x: number, y: number, z: number, w: number, h: number, d: number, tint: number) {
    matrix.makeScale(w, h, d).setPosition(x, y, z).premultiply(pivot.matrix);
    equipment.setMatrixAt(equipment.count, matrix);
    equipment.setColorAt(equipment.count++, color.setHex(tint));
  }
  function hands(weapon: View['weapon'], family: Family, motion: Motion | undefined, aspect: number, stride: number) {
    const swing = motion?.swing ?? 0, kick = motion?.kick ?? 0;
    const side = Math.min(0.39, aspect * 0.24);
    equipment.count = 0;
    pivot.position.set(-side, -0.37 + stride * 0.018, -0.6);
    pivot.rotation.set(-0.2, 0.55, -0.22);
    pivot.updateMatrix();
    if (family !== 'bow') {
      for (let i = -3; i <= 3; i++) {
        const height = 0.39 - Math.abs(i) * 0.035;
        part(i * 0.055, 0, 0, 0.055, height, 0.045, 0xa58452);
        part(i * 0.055, 0, 0.009, 0.049, height - 0.045, 0.05, 0x334274);
      }
      for (const i of [-2, -1, 1, 2]) {
        part(i * 0.055, 0.152 - Math.abs(i) * 0.017, 0.038, 0.016, 0.016, 0.012, 0xe8c37d);
      }
      part(0, 0, 0.05, 0.09, 0.1, 0.05, 0xdeaf5e);
    }
    const ranged = family === 'bow' || family === 'spell';
    pivot.position.set(side - stride * 0.016 - swing * (ranged ? 0.08 : 0.29), -0.385 - stride * 0.022 + swing * 0.17, -0.59 - swing * 0.1 + kick * 0.055);
    pivot.rotation.set(-0.46 - swing * (ranged ? 0.29 : 0.85) + kick * 0.23, -0.42, -0.26 + stride * 0.055 + swing * (ranged ? 0.2 : 1.3));
    pivot.updateMatrix();
    part(0, -0.1, 0, 0.09, 0.24, 0.095, 0x59392b);
    part(0, -0.012, 0, 0.11, 0.048, 0.11, 0x927354);
    if (weapon) weaponModel(part, weapon);
    equipment.instanceMatrix.needsUpdate = true;
    if (equipment.instanceColor) equipment.instanceColor.needsUpdate = true;
  }
  function particles(strike?: Strike, motion?: Motion) {
    sparks.count = 0;
    if (!strike || !motion) return;
    const t = motion.seconds;
    for (let i = 0; i < motion.count; i++) {
      const enemy = strike.hits[i % strike.hits.length];
      if (!enemy) break;
      const dx = enemy.pos.x - strike.origin.x, dz = enemy.pos.y - strike.origin.y;
      const speed = Math.max(0.001, Math.hypot(dx, dz));
      const angle = i * 2.4;
      const spread = Math.cos(angle) * (t + 0.035) * (1.1 + (i * 7 % 11) * 0.37);
      const back = 0.28 + t * (0.5 + (i % 4) / 4);
      const size = (0.032 + (i % 5) * 0.012) * (1 - t / 0.27);
      matrix.makeRotationY(Math.atan2(dx, dz)).multiply(spin.makeRotationZ(angle)).scale(scale.set(size * 2.6, size, size));
      matrix.setPosition(enemy.pos.x + (dz * spread - dx * back) / speed,
        0.8 + (t + 0.035) * (1 + (1 + (i % 4)) * Math.sin(angle)) - 5 * t * t, enemy.pos.y - (dx * spread + dz * back) / speed);
      sparks.setMatrixAt(i, matrix);
      sparks.setColorAt(i, color.setHex(i % 3 ? colors[strike.family] : 0xfff4cd));
      sparks.count++;
    }
    sparks.instanceMatrix.needsUpdate = true;
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
  }
  return { particles,
    draw(renderer: THREE.WebGLRenderer, aspect: number, weapon: View['weapon'], family: Family, stride: number, motion?: Motion) {
      hands(weapon, family, motion, aspect, stride);
      eye.aspect = aspect;
      eye.updateProjectionMatrix();
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay, eye);
      renderer.autoClear = true;
    },
    dispose() { equipment.dispose(); sparks.dispose(); material.dispose(); glow.dispose(); },
  };
}
