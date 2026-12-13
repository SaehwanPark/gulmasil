import * as THREE from 'three';
import type { View } from './crypt.ts';

/** 하늘은 카메라와 같이 이동하며 깊이 버퍼를 쓰지 않는다. 실내에서는 실제 천장이 가린다. */
export function createSky(scene: THREE.Scene) {
  const geometry = new THREE.SphereGeometry(60, 32, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      void main() {
        vec3 d = normalize(direction);
        vec3 haze = vec3(.69,.72,.80);
        vec3 clouds = mix(haze, vec3(.13,.19,.36), smoothstep(-.04,.72,d.y));
        float band = sin(21.*d.y + 2.*sin(8.*d.x + 3.*d.z));
        clouds += .045 * band * smoothstep(.0,.35,d.y);
        gl_FragColor = vec4(clouds, 1.);
      }`,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.renderOrder = -1;
  scene.add(sky);
  const indoor = scene.fog;
  const outdoor = new THREE.FogExp2(0xadb6ca, .031);
  return {
    update(camera: THREE.PerspectiveCamera, view: View) {
      const outside = Boolean(view.ground?.some(row => row.some(s => s?.ceiling === null)));
      sky.visible = outside;
      sky.position.copy(camera.position);
      scene.fog = outside ? outdoor : indoor;
      const far = outside ? 70 : 16;
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** 관문 중앙을 비워 두고 양쪽 탑과 들보 위에 성가퀴를 올린다. */
export function drawKeep(view: View, box: (x: number, y: number, z: number,
  w: number, h: number, d: number, color: number, lit?: boolean) => void) {
  const keep = view.keep;
  if (!keep) return;
  const { x, y: z, level } = keep;
  for (const side of [-1, 1]) {
    const a = x + side * 1.55;
    box(a, level + 3, z, 1.5, 6, 1.5, 0x343954);
    box(a, level + 5.5, z, 1.8, .4, 1.8, 0x626982);
    for (const dx of [-.6, .6]) {
      for (const dz of [-.6, .6]) box(a + dx, level + 6.25, z + dz, .3, .5, .3, 0x454b68);
    }
    for (const face of [-1, 1]) box(a, level + 4.6, z + face * .76, .18, .6, .05, 0x91ddff, true);
  }
  box(x, level + 3.1, z, 2, 1.6, 1.2, 0x464966);
  for (const face of [-1, 1]) box(x, level + 3, z + face * .62, .35, .8, .05, 0xffca6e, true);
}
