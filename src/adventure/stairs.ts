import * as THREE from 'three';
import { eyeHeight } from './aim.ts';

type Box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, lit?: boolean) => void;
const trim = 0x82eee2;
const tread = 0x998a7b;

/** 한 칸 안에서 벽을 따라 돌아가는 계단. 중앙은 조준과 통행을 위해 비운다. */
export function stairMouth(box: Box, x: number, z: number, down: boolean, inside: boolean) {
  const opening = down ? 0 : 1.8;
  const sign = down ? -1 : 1;
  box(x, down ? 1.85 : -.065, z, .999, down ? .12 : .13, .999, 0x645e64);
  // 층계참과 모서리 기둥이 디딤판을 받친다. 개구부 너머에는 지형을 그리지 않는다.
  box(x, sign * 1.8 - .065, z + .32, .9, .13, .26, 0x756b72);
  for (const side of [-1, 1]) {
    box(x + side * .47, opening, z, .06, .09, 1, 0x574b44);
    box(x, opening, z + side * .47, .88, .09, .06, 0x574b44);
    box(x + side * .46, .045, z, .034, .02, .94, trim, true);
    box(x + side * .438, sign * .9, z - .438, .075, 1.8, .075, 0x534853);
    if (down) {
      box(x + side * .48, -.98, z, .04, 2, 1, 0x48404c);
      box(x, -.98, z + side * .48, 1, 2, .04, 0x48404c);
    }
  }
  // 계단 위에서는 머리 높이의 단이 조준점과 도착 시야를 가리지 않게 잘라낸다.
  const count = inside && !down ? 4 : 12;
  for (let i = 0; i < count; i++) {
    const turn = Math.floor(i / 4);
    const along = .375 - (i % 4) * .15;
    const a = x + (turn === 0 ? -.3 : turn === 1 ? -along : .3);
    const b = z + (turn === 0 ? along : turn === 1 ? -.3 : -along);
    const h = sign * (i + 1) * .15;
    box(a, h - .075, b, turn === 1 ? .15 : .30, .15, turn === 1 ? .30 : .15, tread);
    box(a + (turn === 1 ? -.06 : 0), h, b + (1 - turn) * .06,
      turn === 1 ? .02 : .26, .012, turn === 1 ? .26 : .02, trim, true);
  }
}

const steps = 10, rise = .18, run = .36;
export const flightMs = 1850;
export type Flight = { start: number; down: boolean };

/** 구간을 벗어난 진행률을 양 끝에 고정하고 시작과 끝에서 속도를 낮춘다. */
function ease(t: number) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/** 양쪽 층계참을 포함한 같은 경로를 역순으로 걷는다. 발이 닿는 구간에서 수직 속도를 줄인다. */
export function stairPose(flight: Flight, now: number, pitch: number) {
  const t = (now - flight.start) / flightMs;
  const progress = .55 * t + .45 * ease(t);
  const distance = (flight.down ? 1 - progress : progress) * (steps + 4) - 2;
  const level = Math.min(steps, Math.max(0, distance));
  const fraction = level % 1;
  const height = (Math.floor(level) + ease(fraction)) * rise;
  const slope = flight.down ? -.66 : .17;
  const tilt = ease(t / .19) * (1 - ease((t - .63) / .37));
  return {
    y: eyeHeight + height, z: -distance * run,
    pitch: pitch + (slope - pitch) * tilt,
    stride: Math.sin(fraction * Math.PI),
    departure: 1 - ease(t / .14),
  };
}

/** 위쪽은 -Z. 양 끝을 열어 두고 실제 도착층 위에 깊이 버퍼만 지워 합성한다. */
export function createStairwell(cube: THREE.BoxGeometry, stone: THREE.MeshLambertMaterial, glow: THREE.MeshBasicMaterial) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, .025, 12);
  const blocks = new THREE.InstancedMesh(cube, stone, 400);
  const lights = new THREE.InstancedMesh(cube, glow, 80);
  blocks.count = lights.count = 0;
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  /** 발광 여부로 인스턴스 버퍼를 골라 계단 부품의 변환과 색을 기록한다. */
  const box: Box = (x, y, z, w, h, d, tint, lit) => {
    const mesh = lit ? lights : blocks;
    mesh.setMatrixAt(mesh.count, matrix.makeScale(w, h, d).setPosition(x, y, z));
    mesh.setColorAt(mesh.count++, color.setHex(tint));
  };
  const lamp = new THREE.PointLight(0xffcf94, 2.3, 4, 1.5);
  scene.add(blocks, lights, lamp, new THREE.HemisphereLight(0xd7e1ff, 0x766394, 1.05));
  for (let i = -2; i < steps + 2; i++) {
    const z = -(i + .5) * run;
    const h = Math.min(steps, Math.max(0, i + 1)) * rise;
    box(0, h - .12, z, 1.8, .24, run, 0x524653);
    box(0, h, z, 1.76, .045, run, tread);
    box(0, h + 1.92, z, 1.86, .25, run, 0x483e50);
    if (i >= 0 && i < steps) {
      box(0, h + .023, z + .155, 1.58, .009, .018, trim, true);
    }
    for (const side of [-1, 1]) {
      const x = side * .97;
      box(x, h + .84, z, .18, 2.2, run, 0x302936);
      for (let j = 0; j < 7; j++) {
        box(x, h + .15 + j * .28, z, .23, .27, run - .009, (i + j) % 2 ? 0x756b72 : 0x685e68);
      }
      box(side * .825, h + .12, z, .09, .24, run, 0x665547);
      if (i === -1 || i === 4 || i === steps) {
        box(side * .8, h + .91, z, .15, 1.82, .2, 0x544852);
        box(side * .76, h + 1.59, z, .24, .18, .26, 0x998264);
        box(side * .71, h + .97, z, .14, .36, .14, 0x382b2a);
        box(side * .7, h + .97, z, .17, .23, .17, 0xffce74, true);
        const flame = new THREE.PointLight(0xff923e, 1.4, 2, 1.4);
        flame.position.set(side * .56, h + .97, z);
        scene.add(flame);
      }
    }
  }
  return {
    /** 원래 렌즈의 시야각으로 계단 장면을 덧그리고 오르내리는 방향에 따라 카메라를 돌린다. */
    draw(renderer: THREE.WebGLRenderer, lens: THREE.PerspectiveCamera, down: boolean, pose: ReturnType<typeof stairPose>) {
      camera.aspect = lens.aspect;
      camera.fov = lens.fov;
      camera.updateProjectionMatrix();
      camera.position.set(0, pose.y, pose.z);
      camera.rotation.set(pose.pitch, down ? Math.PI : 0, 0, 'YXZ');
      lamp.position.copy(camera.position);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = true;
    },
    /** 계단과 조명용 인스턴스 버퍼를 반납한다. */
    dispose() { blocks.dispose(); lights.dispose(); },
  };
}

/** 출발층의 마지막 공개 시야만 저장한다. 손과 HUD는 두 장면 위에 한 번만 그린다. */
export function captureLanding(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y);
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);

  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: target.texture, transparent: true, depthTest: false, depthWrite: false }));
  quad.position.z = -1;
  return {
    /** 저장한 출발층 화면을 지정한 불투명도로 현재 장면 위에 합성한다. */
    draw(opacity: number) {
      quad.material.opacity = opacity;
      renderer.autoClear = false;
      renderer.render(quad, screen);
      renderer.autoClear = true;
    },
    /** 전환이 끝나면 화면 캡처와 합성용 평면 자원을 반납한다. */
    dispose() {
      target.dispose();
      quad.material.dispose();
      quad.geometry.dispose();
    },
  };
}
