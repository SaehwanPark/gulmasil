import { Color, DataTexture, FloatType, RGBAFormat, type MeshLambertMaterial } from 'three';
import type { TileKind } from '../engine/types.ts';

/** 공개된 벽 칸의 x/z와 발광 높이 y, 바깥쪽 단위 법선. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
}

const slots = 4;

/** 발광면 앞 두 줄에만 빛을 준다. 모서리를 돌아가거나 열린 칸을 건너뛰지 않는다. */
function illuminateCells(data: Float32Array, width: number, lamps: readonly Lamp[],
  tileAt: (x: number, z: number) => TileKind | undefined) {
  data.fill(0);
  function open(x: number, z: number) {
    const tile = tileAt(x, z);
    return tile !== undefined && tile !== 'wall';
  }
  for (const { x, y, z, dx, dz } of lamps) {
    const a = x + dx, b = z + dz;
    for (const side of [-1, 0, 1]) {
      const u = a + dz * side, v = b + dx * side;
      if (!open(u, v)) continue;
      for (const step of [0, 1]) {
        if (step && (!open(a + dx, b + dz) || !open(u + dx, v + dz))) continue;
        const i = u + dx * step, j = v + dz * step;
        const ox = x + dx * .75 - i, oz = z + dz * .75 - j;
        // 한 칸당 중심에 가장 가까운 네 면만 쓴다. 같은 거리에서는 지형 순서를 보존한다.
        const offset = (j * width + i) * slots * 4;
        let at = offset;
        for (let k = offset; k < offset + slots * 4; k += 4) {
          if (!data[k + 3]) { at = k; break; }
          if ((data[k + 3] ?? 0) >= (data[at + 3] ?? 0)) at = k;
        }
        const d = ox * ox + oz * oz;
        const previous = data[at + 3] ?? 0;
        if (previous > 0 && previous <= d) continue;
        data[at] = ox;
        data[at + 1] = y;
        data[at + 2] = oz;
        data[at + 3] = d;
      }
    }
  }
}

// 벽돌·띠의 두께만큼 바깥 공기 칸을 조회한다. 같은 빛을 바닥, 벽, 지나가는 몸체에 한 번만 적용한다.
const lighting = `
  vec3 world = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 n = normal * mat3(viewMatrix);
  vec2 cell = floor(world.xz + n.xz * .08 + .5);
  ivec2 start = ivec2(cell) * ivec2(${slots}, 1);
  float light = 0.;
  if (all(greaterThanEqual(start, ivec2(0))) && all(lessThan(start, textureSize(lampGrid, 0)))) {
    for (int i = 0; i < ${slots}; i++) {
      vec4 source = texelFetch(lampGrid, start + ivec2(i, 0), 0);
      if (source.w == 0.) break;
      vec3 ray = source.xyz + vec3(cell.x, 0., cell.y) - world;
      float r2 = dot(ray, ray);
      // 아래쪽 감쇠를 늦춰 바닥의 반사광을 넓힌다.
      float below = max(0., ray.y);
      float falloff = max(0., 1. - (r2 - .78 * below * below) / 2.19);
      float facing = max(0., dot(n, ray)) * inversesqrt(.01 + r2);
      light += (.24 + 1.65 * facing) * falloff * falloff / (.19 + r2);
    }
  }
  reflectedLight.directDiffuse += diffuseColor.rgb * lampTint * min(light, 7.);
`;

/** 지형이 바뀌면 장면 소유의 조회표를 다시 채운다. 카메라 거리와 무관하며 프레임 이력은 없다. */
export function lampGrid(material: MeshLambertMaterial) {
  const tint = new Color();
  let data = new Float32Array();
  const grid = { value: new DataTexture() };
  material.onBeforeCompile = shader => {
    shader.uniforms.lampGrid = grid;
    shader.uniforms.lampTint = { value: tint };
    shader.fragmentShader = 'uniform highp sampler2D lampGrid;\nuniform vec3 lampTint;\n' +
      shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + lighting);
  };
  return {
    update(width: number, height: number, color: number, lamps: readonly Lamp[],
      tileAt: (x: number, z: number) => TileKind | undefined) {
      tint.setHex(color);
      if (grid.value.image.width !== width * slots || grid.value.image.height !== height) {
        grid.value.dispose();
        data = new Float32Array(width * height * slots * 4);
        grid.value = new DataTexture(data, width * slots, height, RGBAFormat, FloatType);
      }
      illuminateCells(data, width, lamps, tileAt);
      grid.value.needsUpdate = true;
    },
    dispose() { grid.value.dispose(); },
  };
}
