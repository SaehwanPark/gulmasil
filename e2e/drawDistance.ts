import { createCrypt, type View } from '../src/adventure/crypt.ts';
import { defaults, effectMix } from '../src/adventure/options.ts';
import { distantScenery } from '../src/application/scenery.ts';
import type { FloorState } from '../src/engine/types.ts';

export interface Sample {
  view: View;
  floor: Pick<FloorState, 'map' | 'explored'>;
}

/** 같은 WebGL 문맥에 관찰을 바꿔 넣는다. 픽셀 읽기는 시간 표본에서 제외한다. */
export async function measure(closed: Sample, open: Sample, storm: Sample, battle: readonly Sample[]) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas);
  const mix = effectMix(defaults(true));
  /** 다음 화면 갱신의 타임스탬프를 밀리초로 받는다. */
  const frame = () => new Promise<number>(
    /** 브라우저가 프레임을 시작할 때 대기를 끝낸다. */
    resolve => requestAnimationFrame(resolve));
  /** 기존 장면을 무효화하고 후퇴 거리·회전·시각을 적용해 표본을 그린다. */
  const draw = ({ view, floor }: Sample, time: number, retreat = 0, yaw = 0) => {
    const pos = { x: view.position.x, y: view.position.y + retreat };
    scene.invalidate();
    scene.draw(pos.x, pos.y, yaw, 0, view,
      /** 변경한 관점에서 원경 지형을 요청할 때만 계산한다. */
      () => distantScenery(floor.map, pos, floor.explored),
      time, mix, new Map(), new Map(), time);
  };
  /**
   * 표본을 그려 중앙 12×12픽셀을 비교용 데이터 URL로 읽는다.
   * @throws 캔버스 복사에 실패하면 중단한다.
   */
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
  /**
   * 문틀까지의 거리와 탐색 기억 및 바이옴별로 등불 색이 보이는지 검사한다.
   * @throws 2D 표본을 읽지 못하면 실패한다.
   */
  function lamp(distance: number, known: boolean, fungal: boolean) {
    const { view, floor } = open;
    const position = { ...view.position, x: 2, y: 15 + distance };
    draw({
      view: { ...view, position, biome: fungal ? 'fungal_cavern' : view.biome,
        tiles: known ? floor.map.tiles : view.tiles },
      floor: known ? { ...floor, explored: floor.explored.map(
        /** 이미 발견한 복도를 그리기 위해 탐색 기억을 복제한다. */
        row => row.map(
          /** 복도의 전 영역을 탐색한 것으로 둔다. */
          () => true)) } : floor,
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
    const lamps = [false, true].map(/** 바이옴마다 9칸 경계 양쪽과 12칸의 미탐색·탐색 결과를 측정한다. */ fungal => [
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
        intervals.sort(/** 중앙값과 상위 지연을 읽기 위해 프레임 간격을 오름차순으로 정렬한다. */ (a, b) => a - b);
        timings.push({ fov, action, median: intervals[9], p95: intervals[18], max: intervals[19] });
      }
    }
    // 배치와 관점은 같고 광장에 적과 예고가 있는지만 다르다. 시간 표본에는 화면 읽기를 끼우지 않는다.
    scene.setFov(72);
    const empty = battle.map(({ view, floor }) => {
      const { fire: _fire, ...rest } = view;
      return { floor, view: { ...rest, visibleEnemies: rest.visibleEnemies.filter(e => !e.wyvern) } };
    });
    for (const [action, frames] of [['empty', empty], ['wyvern', battle]] as const) {
      const intervals = [];
      let last = await frame();
      for (const [i, sample] of frames.entries()) {
        draw(sample, last);
        const now = await frame();
        if (i >= 4) intervals.push(now - last);
        last = now;
      }
      intervals.sort((a, b) => a - b);
      timings.push({ fov: 72, action, median: intervals[19], p95: intervals[37], max: intervals[39] });
    }
    return { changed, restored, lamps, timings };
  } finally {
    scene.dispose();
  }
}

/** 같은 버퍼에 전장별로 모든 벽과 천장을 다시 넣고 매번 WebGL 오류를 확인한다. */
export function fullFields(views: readonly View[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 540;
  const scene = createCrypt(canvas, true, 'all');
  try {
    const context = canvas.getContext('webgl2');
    if (!context) throw new Error('WebGL 2 문맥 없음');
    const mix = effectMix(defaults(true));
    return views.map(view => {
      scene.invalidate();
      scene.draw(view.position.x, view.position.y, 0, 0, view, /** 모든 칸을 포함해 추가 원경이 없다. */ () => [],
        0, mix, new Map(), new Map(), 0);
      return context.getError() === context.NO_ERROR;
    });
  } finally {
    scene.dispose();
  }
}

/** 불꽃에서 비켜난 벽과 바닥의 색 차이를 읽는다. 북면을 열어도 남면 조도는 바뀌지 않아야 한다. */
export async function reflectedLamp({ view, floor }: Sample) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:960px;height:540px;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) throw new Error('반사광 표본 없음');
  try {
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const measure = (distance: number, back: boolean, fungal: boolean) => {
      const position = { x: 2, y: 15 + distance };
      const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) =>
        y < 15 && !(back && y === 14 && x === 2) || x === 0 || x === 6 ? 'unknown' as const : tile));
      scene.invalidate();
      scene.draw(2, position.y, 0, 0, { ...view, position, tiles, biome: fungal ? 'fungal_cavern' : 'crypt' },
        () => [], 0, effectMix(defaults(true)), new Map(), new Map(), 0);
      // 화면 중심 왼쪽으로 벽면 약 0.3칸, 문틀 앞 바닥 약 0.6칸을 표본으로 쓴다.
      const focal = 270 / Math.tan(Math.PI / 5);
      const sample = (x: number, y: number) => {
        ctx.drawImage(canvas, Math.round(x) - 2, Math.round(y) - 1, 5, 3, 0, 0, 5, 3);
        const data = ctx.getImageData(0, 0, 5, 3).data;
        let total = 0;
        for (let i = 0; i < data.length; i += 4) total += (data[i] ?? 0) - (data[i + 2] ?? 0);
        return (fungal ? -total : total) / 15;
      };
      return [sample(480 - focal * .3 / (distance - .5), 270 - focal * .34 / (distance - .5)),
        sample(480 - focal * .23 / (distance - 1.1), 270 + focal * .86 / (distance - 1.1))];
    };
    return [false, true].flatMap(fungal => [12, 9.01, 8.99].map(d => ({
      front: measure(d, false, fungal), both: measure(d, true, fungal),
    })));
  } finally {
    scene.dispose();
  }
}

/** 같은 위치에서 빈 복도와 다른 픽셀로 몸체의 투영 범위를 잰다. 그림자보다 높은 어깨 폭도 따로 본다. */
export async function bodyBounds(samples: Sample[]) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:960px;height:540px;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) throw new Error('몸체 표본 없음');
  ctx.canvas.width = 360;
  ctx.canvas.height = 260;
  const mix = effectMix(defaults(false));
  try {
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    return samples.map(({ view, floor }) => {
      const { x, y } = view.position;
      const { width, height } = ctx.canvas;
      const pixels = (input: View) => {
        scene.invalidate();
        scene.draw(x, y, 0, 0, input, () => distantScenery(floor.map, view.position, floor.explored),
          0, mix, new Map(), new Map(), 0);
        ctx.drawImage(canvas, 300, 140, width, height, 0, 0, width, height);
        return ctx.getImageData(0, 0, width, height).data;
      };
      const empty = pixels({ ...view, outlines: [], visibleEnemies: [] });
      const body = pixels(view);
      let left = width, right = -1, top = height, foot = -1, min = width, max = -1;
      for (let i = 0; i < body.length; i += 4) {
        if (body[i] === empty[i] && body[i + 1] === empty[i + 1] && body[i + 2] === empty[i + 2]) continue;
        const x = i / 4 % width;
        const y = Math.floor(i / (width * 4));
        min = Math.min(min, x);
        max = Math.max(max, x);
        top = Math.min(top, y);
        foot = Math.max(foot, y);
        if (y >= height / 2 && y <= height / 2 + 6) {
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
      }
      return { left, right, top, foot, span: max - min + 1 };
    });
  } finally {
    scene.dispose();
  }
}

/** 횃불 없는 문틀(4,15)에서 수평 줄눈과 바로 위 돌의 밝기 차를 네 단에 걸쳐 잰다. */
export async function joints({ view, floor }: Sample) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:1920px;height:1080px;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) throw new Error('석벽 표본 없음');
  const tiles = floor.map.tiles.map((row, y) => row.map((tile, x) =>
    y < 15 || x === 0 || x === 6 ? 'unknown' as const : tile));
  try {
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    return [12, 9.01, 8.99, 8.01, 7.99, 3].map(d => {
      const position = { x: 4, y: 15 + d };
      scene.invalidate();
      scene.draw(4, position.y, 0, 0, { ...view, position, tiles }, () => [],
        0, effectMix(defaults(true)), new Map(), new Map(), 0);
      const scale = 540 / Math.tan(Math.PI / 5) / (d - .5);
      const width = Math.floor(.8 * scale);
      const line = (y: number) => {
        ctx.drawImage(canvas, 960 - Math.floor(width / 2), y, width, 1, 0, 0, width, 1);
        const { data } = ctx.getImageData(0, 0, width, 1);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += (data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0);
        return sum / (width * 3);
      };
      return [1, 2, 3, 4].map(row => {
        const y = Math.floor(540 + (.86 - row * .3) * scale);
        return line(y - Math.round(scale * .1)) - Math.min(line(y - 1), line(y), line(y + 1));
      });
    });
  } finally {
    scene.dispose();
  }
}

/** 같은 시각에 카메라만 돌렸을 때 화면 밖 상자를 생략해도 가장자리·조명까지 같은지 확인한다. */
export async function cameraSweep({ view, floor }: Sample) {
  const renderers = (['camera', 'all'] as const).map(extent => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:640px;height:360px;display:block';
    document.body.append(canvas);
    return { canvas, scene: createCrypt(canvas, true, extent) };
  });
  const mix = effectMix(defaults(false));
  const { x, y } = view.position;
  const scenery = distantScenery(floor.map, view.position, floor.explored);
  try {
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    for (const fov of [55, 95]) {
      for (const { scene } of renderers) scene.setFov(fov);
      for (const [yaw, pitch] of [[0, 0], [1.2, .25], [Math.PI, -.78], [-1.4, 1.18], [0, 0]] as const) {
        // invalidate를 생략해 정지 중 회전만으로 새로 드러나는 지형까지 검사한다.
        const [clipped, all] = renderers.map(({ canvas, scene }) => {
          scene.draw(x, y, yaw, pitch, view, () => scenery, 0, mix, new Map(), new Map(), 0);
          return canvas.toDataURL();
        });
        if (!clipped || clipped !== all) return { fov, yaw, pitch };
      }
    }
    return null;
  } finally {
    for (const { scene, canvas } of renderers) {
      scene.dispose();
      canvas.remove();
    }
  }
}
