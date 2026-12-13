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
  try {
    await frame();
    await frame();
    const before = center(closed);
    const changed = center(open) !== before;
    const restored = center(closed) === before;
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
    return { changed, restored, timings };
  } finally {
    scene.dispose();
  }
}
