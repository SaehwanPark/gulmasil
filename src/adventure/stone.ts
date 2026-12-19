import * as THREE from 'three';

/** 텍스처 좌표만 섞어 같은 돌결을 재현하고 게임 난수는 소비하지 않는다. */
const grain = (x: number, y: number) => {
  const n = Math.imul(x + y * 131, 0x45d9f3b);
  return ((n ^ (n >>> 16)) & 255) / 255;
};

/** 면마다 같은 UV를 써 이동 중에도 결이 고정된다. 먼 벽은 밉맵으로 잔떨림을 줄인다. */
export function stoneMap() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fleck = grain(x, y);
      const patch = grain(x >> 2, y >> 2);
      const bevel = y === 0 || x === size - 1 ? -62 : x === 0 || y === size - 1 ? 36 : 0;
      const chip = fleck < 0.036 ? -48 : fleck > 0.96 ? 24 : 0;
      const value = 179 + 30 * patch + 32 * grain(x >> 1, y >> 1) + 22 * fleck + bevel + chip;
      const shade = Math.min(255, value);
      data.set([shade, shade, shade, 255], 4 * (y * size + x));
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.generateMipmaps = true;
  map.minFilter = THREE.NearestMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

type Courses = 3 | 6;
const height = 1.8;
const bevel = .021;

/** 석재 한 면을 단별로 나눈다. 텍스처와 돌출 형상이 같은 경계를 사용한다. */
function bricks(rows: Courses, draw: (left: number, bottom: number, right: number, top: number, index: number) => void) {
  for (let row = 0; row < rows; row++) {
    const split = row % 2 ? .31 : .64;
    const bottom = row * height / rows, top = (row + 1) * height / rows;
    draw(0, bottom, split, top, row * 2);
    draw(split, bottom, 1, top, row * 2 + 1);
  }
}

/** 낮은 해상도에선 줄눈과 모서리의 평균색이 남도록 한 면 전체의 밉맵을 만든다. */
function coursesMap(rows: Courses) {
  const width = 128, size = 256;
  const data = new Uint8Array(width * size * 4);
  bricks(rows, (l, b, r, t, index) => {
    const tone = (index * 3 % 5 - 2) * (rows === 3 ? 4 : 10);
    for (let y = Math.round(b / height * size); y < Math.round(t / height * size); y++) {
      const v = (y + .5) * height / size;
      for (let x = Math.round(l * width); x < Math.round(r * width); x++) {
        const u = (x + .5) / width;
        const low = Math.min(u - l, t - v), high = Math.min(r - u, v - b);
        const edge = Math.min(low, high);
        const chip = grain(x >> 1, y >> 1);
        const rim = edge < .007 ? -91 : edge < bevel ? (low < high ? 27 : -42) : 0;
        const value = 190 + tone + 24 * grain(x >> 3, y >> 3) + 25 * chip + 14 * grain(x, y) + rim;
        const shade = Math.min(255, value - (chip < .04 ? 39 : 0));
        data.set([shade, shade, shade, 255], (y * width + x) * 4);
      }
    }
  });
  const map = new THREE.DataTexture(data, width, size);
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

/** 돌의 앞면과 빗면을 이어서 그린다. 깊이가 0에 가까워지면 평면과 같은 UV와 법선으로 수렴한다. */
function raisedFace(rows: Courses) {
  const positions: number[] = [], uv: number[] = [];
  type Vertex = readonly [number, number, number];
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    for (const [x, y, z] of [a, b, c, a, c, d]) {
      positions.push(x - .5, y - height / 2, z);
      uv.push(x, y / height);
    }
  }
  bricks(rows, (l, b, r, t) => {
    const a: Vertex = [l + bevel, b + bevel, 1], c: Vertex = [r - bevel, t - bevel, 1];
    const e: Vertex = [r - bevel, b + bevel, 1], f: Vertex = [l + bevel, t - bevel, 1];
    quad(a, e, c, f);
    quad([l, b, 0], [r, b, 0], e, a);
    quad([r, b, 0], [r, t, 0], c, e);
    quad([r, t, 0], [l, t, 0], f, c);
    quad([l, t, 0], [l, b, 0], a, f);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** 외곽 두 삼각형과 근접 부조는 같은 재질을 쓴다. 한 전장에는 단수가 한 종류뿐이다. */
export function stoneFaces(stone: THREE.MeshLambertMaterial,
  inView: (x: number, y: number, z: number, w: number, h: number, d: number) => boolean) {
  function surface(rows: Courses) {
    const map = coursesMap(rows);
    const material = new THREE.MeshLambertMaterial({ map });
    material.onBeforeCompile = stone.onBeforeCompile;
    return { map, material, geometry: raisedFace(rows) };
  }
  const broad = surface(3), regular = surface(6);
  const plane = new THREE.PlaneGeometry(1, height);
  const flat = new THREE.InstancedMesh(plane, regular.material, 4096);
  const raised = new THREE.InstancedMesh(regular.geometry, regular.material, 1024);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  // 입체 영역의 중심만 카메라보다 축마다 최대 0.25칸 늦게 따라간다. 칸이나 개체를 기억하지 않는다.
  const slack = .25;
  let centerX = 0, centerZ = 0;
  return {
    flat, raised,
    /** 실제 돌출은 항상 현재 거리를 쓴다. 여유 폭은 깊이가 0인 구간의 묶음 선택에만 영향을 준다. */
    reset(quiet: boolean, x: number, z: number) {
      centerX = THREE.MathUtils.clamp(centerX, x - slack, x + slack);
      centerZ = THREE.MathUtils.clamp(centerZ, z - slack, z + slack);
      const style = quiet ? broad : regular;
      flat.material = raised.material = style.material;
      raised.geometry = style.geometry;
      flat.count = raised.count = 0;
    },
    /** 바깥 법선을 로컬 +Z로 둔다. 4~8칸에서 돌출량만 0.017칸에서 0으로 줄인다. */
    add(x: number, y: number, z: number, dx: number, dz: number, tint: number, distance: number) {
      // 중심에서 0.503칸 떨어진 면과 최대 0.017칸의 돌출을 모두 포함한다.
      if (!inView(x, y + height / 2, z, 1.05, height, 1.05)) return;
      const depth = .017 * (1 - THREE.MathUtils.smoothstep(distance, 4, 8));
      const near = Math.max(Math.abs(x - centerX), Math.abs(z - centerZ)) < 8 + slack;
      const group = near ? raised : flat;
      // 8~8.5칸에서 평평해진 빗면의 법선 변환이 0으로 나누지 않게 한다.
      const length = near ? Math.max(depth, 1e-7) : 1;
      matrix.set(dz, 0, dx * length, x + dx * .503,
        0, 1, 0, y + height / 2, -dx, 0, dz * length, z + dz * .503, 0, 0, 0, 1);
      group.setMatrixAt(group.count, matrix);
      group.setColorAt(group.count++, color.setHex(tint));
    },
    dispose() {
      flat.dispose();
      raised.dispose();
      plane.dispose();
      for (const style of [broad, regular]) {
        style.geometry.dispose();
        style.map.dispose();
        style.material.dispose();
      }
    },
  };
}
