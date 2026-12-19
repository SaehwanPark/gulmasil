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

/** 별도 진단 페이지 한 개가 WebGL 문맥과 장면을 소유한다. */
export async function setup(groups: Record<string, Frame[]>) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh;display:block';
  document.body.replaceChildren(canvas);
  const scene = createCrypt(canvas, true);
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
