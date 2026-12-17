import * as THREE from 'three';

/** 면마다 같은 UV를 써 이동 중에도 결이 고정된다. 먼 벽은 밉맵으로 잔떨림을 줄인다. */
export function stoneMap() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  /** 텍스처 좌표만 섞어 같은 돌결을 재현하고 게임 난수는 소비하지 않는다. */
  const grain = (x: number, y: number) => {
    const n = Math.imul(x + y * 131, 0x45d9f3b);
    return ((n ^ (n >>> 16)) & 255) / 255;
  };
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
