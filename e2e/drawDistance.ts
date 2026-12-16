import { createCrypt, type View } from '../src/adventure/crypt.ts';
import { defaults, effectMix } from '../src/adventure/options.ts';
import { distantScenery } from '../src/application/scenery.ts';
import type { FloorState } from '../src/engine/types.ts';

export interface Sample {
  view: View;
  floor: Pick<FloorState, 'map' | 'explored'>;
}

/** 같은 WebGL 문맥에 관찰을 바꿔 넣는다. 픽셀 읽기는 시간 표본에서 제외한다. */
export async function measure(closed: Sample, open: Sample, storm: Sample) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas);
  const mix = effectMix(defaults(true));
  const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
  const draw = ({ view, floor }: Sample, time: number, retreat = 0, yaw = 0) => {
    const pos = { x: view.position.x, y: view.position.y + retreat };
    scene.invalidate();
    scene.draw(pos.x, pos.y, yaw, 0, view, () => distantScenery(floor.map, pos, floor.explored),
      time, mix, new Map(), new Map(), time);
  };
  const center = (sample: Sample) => {
    draw(sample, 0);
    const crop = document.createElement('canvas');
    crop.width = crop.height = 12;
    const context = crop.getContext('2d');
    if (!context) throw new Error('화면 표본을 읽을 수 없습니다');
    context.drawImage(canvas, canvas.width / 2 - 6, canvas.height / 2 - 6, 12, 12, 0, 0, 12, 12);
    return crop.toDataURL();
  };
  // 문틀 (2,15)의 남쪽 면을 정면에서 본다. 지도 기억만 바꾸거나 9칸 경계를 왕복한다.
  function lamp(distance: number, known: boolean, fungal: boolean) {
    const { view, floor } = open;
    const position = { ...view.position, x: 2, y: 15 + distance };
    draw({
      view: { ...view, position, biome: fungal ? 'fungal_cavern' : view.biome,
        tiles: known ? floor.map.tiles : view.tiles },
      floor: known ? { ...floor, explored: floor.explored.map(row => row.map(() => true)) } : floor,
    }, 0);
    const crop = document.createElement('canvas');
    const context = crop.getContext('2d');
    if (!context) throw new Error('등불 표본을 읽을 수 없습니다');
    context.drawImage(canvas, 470, 246, 20, 20, 0, 0, 20, 20);
    const pixels = context.getImageData(0, 0, 20, 20).data;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i] ?? 0, g = pixels[i + 1] ?? 0, b = pixels[i + 2] ?? 0;
      if (fungal ? b > 200 && g > 170 && r < 130 : r > 210 && g > 100 && b < 160) return true;
    }
    return false;
  }
  try {
    await frame();
    await frame();
    const before = center(closed);
    const changed = center(open) !== before;
    const restored = center(closed) === before;
    const lamps = [false, true].map(fungal => [
      lamp(12, false, fungal), lamp(9.01, true, fungal), lamp(8.99, true, fungal), lamp(12, true, fungal),
    ]);
    const timings = [];
    for (const fov of [55, 95]) {
      scene.setFov(fov);
      for (const action of ['door', 'retreat', 'turn'] as const) {
        const intervals = [];
        let last = await frame();
        for (let i = 0; i < 24; i++) {
          if (action === 'door') draw(i % 2 ? closed : open, last);
          else draw(storm, last, action === 'retreat' ? i / 48 : 0, action === 'turn' ? i * .025 : 0);
          const now = await frame();
          if (i >= 4) intervals.push(now - last);
          last = now;
        }
        intervals.sort((a, b) => a - b);
        timings.push({ fov, action, median: intervals[9], p95: intervals[18], max: intervals[19] });
      }
    }
    return { changed, restored, lamps, timings };
  } finally {
    scene.dispose();
  }
}

/** 최대 면적의 벽과 천장을 동시에 그린 뒤 WebGL 버퍼 업로드와 그리기 오류를 확인한다. */
export function fullField(view: View) {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 540;
  const scene = createCrypt(canvas, true);
  try {
    const context = canvas.getContext('webgl2');
    if (!context) throw new Error('WebGL 2 문맥 없음');
    scene.draw(view.position.x, view.position.y, 0, 0, view, () => [],
      0, effectMix(defaults(true)), new Map(), new Map(), 0);
    return context.getError() === context.NO_ERROR;
  } finally {
    scene.dispose();
  }
}
