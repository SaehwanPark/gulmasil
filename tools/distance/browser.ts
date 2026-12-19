import { createCrypt } from '../../src/adventure/crypt.ts';
import { defaults, effectMix } from '../../src/adventure/options.ts';
import { distantScenery } from '../../src/application/scenery.ts';
import type { Frame } from './scenes.ts';
import { InstancedMesh, type Scene, type WebGLRenderer } from 'three';

declare global {
  var distanceScene: Scene;
  var distanceRenderer: WebGLRenderer;
}

const tick = () => new Promise<number>(resolve => requestAnimationFrame(resolve));

/** 프레임 상한을 벗어난 보조 측정이다. 이미지 복사 없이 일괄 제출한 GPU 작업의 완료를 기다린다. */
async function drain(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('WebGL 동기화 실패');
  gl.flush();
  const start = performance.now();
  try {
    do {
      await new Promise<void>(done => setTimeout(done, 0));
      const result = gl.clientWaitSync(fence, 0, 0);
      if (result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED) return;
      if (result === gl.WAIT_FAILED) throw new Error('WebGL 대기 실패');
    } while (performance.now() - start < 10000);
    throw new Error('WebGL 대기 시간 초과');
  } finally {
    gl.deleteSync(fence);
  }
}

/** 별도 진단 페이지 한 개가 WebGL 문맥과 장면을 소유한다. */
export async function setup(groups: Record<string, Frame[]>, all: boolean) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas, true, all ? 'all' : 'camera');
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('WebGL 2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu: unknown = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  const normal = effectMix(defaults(false)), reduced = effectMix(defaults(true));
  await tick();
  await tick();
  function draw({ view, floor, yaw, pitch, time, isolated }: Frame, low: boolean) {
    const { x, y } = view.position;
    scene.invalidate();
    scene.draw(x, y, yaw, pitch, view, () => isolated ? [] : distantScenery(floor.map, view.position, floor.explored),
      time, low ? reduced : normal, new Map(), new Map(), time);
  }
  return {
    gpu,
    /** 통계와 화면 읽기는 시간 측정 루프와 분리한다. */
    capture(name: string, i: number, fov: number, low: boolean, png: boolean) {
      const frame = groups[name]?.[i];
      if (!frame) throw new Error(name);
      scene.setFov(fov);
      distanceRenderer.info.autoReset = false;
      distanceRenderer.info.reset();
      draw(frame, low);
      const instances: number[] = [], limits: number[] = [];
      let points = 0;
      distanceScene.traverseVisible(object => {
        if (object.type === 'PointLight' && 'intensity' in object && object.intensity !== 0) points++;
        if (object instanceof InstancedMesh) {
          if (object.count > object.instanceMatrix.count) throw new Error(name + ' 인스턴스 초과 ' + object.count);
          instances.push(object.count);
          limits.push(object.instanceMatrix.count);
        }
      });
      const error = gl.getError();
      if (error) throw new Error('WebGL ' + error);
      return { calls: distanceRenderer.info.render.calls, instances, limits, points, width: canvas.width, height: canvas.height,
        image: png ? canvas.toDataURL().split(',')[1] : undefined };
    },
    /** 두 바퀴 이상 예열한 뒤 CPU 제출과 GPU 완료를 합친 묶음당 평균 비용을 기록한다. */
    async batch(name: string, n: number) {
      const frames = groups[name];
      if (!frames?.length) throw new Error(name);
      const render = (size: number) => {
        for (let i = 0; i < size; i++) {
          const frame = frames[i % frames.length];
          if (!frame) throw new Error(name);
          draw(frame, false);
        }
      };
      scene.setFov(72);
      render(Math.max(12, frames.length * 2));
      await drain(gl);
      const start = performance.now();
      render(n);
      await drain(gl);
      const elapsed = performance.now() - start;
      if (gl.getError()) throw new Error('WebGL');
      return elapsed / n;
    },
    /** 동일 관찰열을 먼저 두 바퀴 그린 뒤 rAF 시작 시각 차이만 모은다. */
    async measure(name: string, fov: number, low: boolean, n: number) {
      const frames = groups[name];
      if (!frames?.length) throw new Error(name);
      scene.setFov(fov);
      const times = [];
      let last = await tick();
      for (let i = -Math.max(12, frames.length * 2); i < n; i++) {
        const frame = frames[(i % frames.length + frames.length) % frames.length];
        if (!frame) throw new Error(name);
        draw(frame, low);
        const now = await tick();
        if (i >= 0) times.push(now - last);
        last = now;
      }
      if (gl.getError()) throw new Error('WebGL');
      return times;
    },
  };
}
