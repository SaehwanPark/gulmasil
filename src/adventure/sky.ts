import * as THREE from 'three';
import type { View } from './crypt.ts';

/** 하늘은 카메라와 같이 이동하며 깊이 버퍼를 쓰지 않는다. 실내에서는 실제 천장이 가린다. */
export function createSky(scene: THREE.Scene) {
  const geometry = new THREE.SphereGeometry(60, 32, 24);
  const tint = new THREE.Color(0xffffff);
  const ember = { value: false };
  const material = new THREE.ShaderMaterial({
    uniforms: { tint: { value: tint }, ember },
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform bool ember;
      varying vec3 direction;
      void main() {
        vec3 d = normalize(direction);
        vec3 haze = vec3(.69,.72,.80);
        vec3 clouds = mix(haze, vec3(.13,.19,.36), smoothstep(-.04,.72,d.y));
        float band = sin(21.*d.y + 2.*sin(8.*d.x + 3.*d.z));
        clouds += .045 * band * smoothstep(.0,.35,d.y);
        // 실제 미탐험 칸과 무관한 산맥과 먼 지면을 수평선 아래까지 연결한다.
        float azimuth = atan(d.x, d.z);
        float ridge = .08 + .038*sin(11.*azimuth) + .02*sin(29.*azimuth) + .008*cos(67.*azimuth);
        float hills = .015 + .024*sin(8.*azimuth) + .012*cos(17.*azimuth);
        vec3 horizon = mix(clouds, vec3(.44,.50,.63), 1.-smoothstep(ridge-.003,ridge,d.y));
        horizon = mix(horizon, vec3(.30,.35,.47), 1.-smoothstep(hills-.002,hills,d.y));
        horizon = mix(horizon, vec3(.22,.22,.28), smoothstep(.0,.12,-d.y));
        if (ember) {
          vec3 ash = mix(vec3(.84,.27,.12), vec3(.13,.06,.18), smoothstep(.0,.63,d.y));
          ash += vec3(.065,.026,.02) * band * smoothstep(.02,.2,d.y);
          horizon = mix(vec3(.21,.09,.15), ash, smoothstep(ridge-.004,ridge,d.y));
          horizon = mix(vec3(.105,.06,.12), horizon, smoothstep(hills-.003,hills,d.y));
        }
        gl_FragColor = vec4(horizon * tint, 1.);
      }`,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.renderOrder = -1;
  scene.add(sky);
  const indoor = scene.fog;
  const outdoor = new THREE.FogExp2(0xadb6ca, .019);
  const cinders = new THREE.FogExp2(0xa64b36, .021);
  const night = new THREE.FogExp2(0x263353, .048);
  const mist = new THREE.FogExp2(0xb8c7ca, .082);
  const storm = new THREE.FogExp2(0x657993, .052);
  const line = new THREE.BufferGeometry();
  const points = [];
  for (let i = 0; i < 140; i++) {
    const x = Math.sin(i * 2.4) * (1 + i % 7);
    const z = Math.cos(i * 2.4) * (1 + i % 7);
    const y = i * 37 % 101 / 10 - 4;
    points.push(x, y, z, x + .025, y - .2, z);
  }
  line.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const rain = new THREE.LineSegments(line, new THREE.LineBasicMaterial({
    color: 0xbbe5ff, transparent: true, opacity: .45, depthWrite: false,
  }));
  scene.add(rain);
  return {
    /** 카메라에 하늘과 비를 맞추고 날씨에 따라 안개와 가시 거리를 바꾼다. 빗줄기 이동에만 표시 시간(ms)을 쓴다. */
    update(camera: THREE.PerspectiveCamera, view: View, time: number, animate: boolean, heart: boolean) {
      ember.value = heart;
      const outside = Boolean(view.ground?.some(
        /** 지면 행 중 하늘에 노출된 곳을 찾는다. */
        row => row.some(
          /** 미관찰 지형과 천장이 없는 표면을 구별한다. */
          s => s?.ceiling === null)));
      sky.visible = outside;
      sky.position.copy(camera.position);
      const weather = view.campaign?.weather;
      const fog = heart ? cinders : weather === '밤' ? night : weather === '비' ? storm : weather === '안개' ? mist : outdoor;
      scene.fog = outside && (!view.campaign || weather) ? fog : indoor;
      tint.setHex(weather === '밤' ? 0x5363a0 : weather === '비' ? 0x9ab0cd : 0xffffff);
      rain.visible = weather === '비';
      rain.position.copy(camera.position);
      if (animate) rain.position.y -= time % 500 / 250;
      const far = outside ? 70 : 64;
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
    },
    /** 빗줄기와 하늘의 기하·재질을 GPU에서 해제한다. */
    dispose() {
      line.dispose();
      rain.material.dispose();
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
  box(x, level - 2, z, 5, 4, 2, 0x46495d);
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
