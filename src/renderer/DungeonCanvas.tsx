import { tr, label as localText } from '../i18n/presentation.ts';
import {
  Application,
  Assets,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
} from 'pixi.js';
import { useEffect, useRef, useState } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { Coord, GameEvent } from '../engine/index.ts';
import {
  computeCameraOffset,
  getCameraTileBounds,
  screenToTile,
  type CameraOffset,
  type CameraTileBounds,
} from './camera.ts';
import {
  DCSS_TEXTURE_PATHS,
  resolveActorTextureKey,
  resolveFeatureTextureKey,
  resolveFloorTextureKey,
  resolveItemTextureKey,
  resolveWallTextureKey,
  type TextureKey,
} from './visualRegistry.ts';

export type AnimationSpeed = 'normal' | 'fast' | 'instant';

export const ANIMATION_DURATION_MS: Record<AnimationSpeed, number> = {
  normal: 85,
  fast: 35,
  instant: 0,
};

export const AUTO_STEP_DURATION_MS: Record<AnimationSpeed, number> = {
  normal: 60,
  fast: 24,
  instant: 0,
};

export interface TurnTransition {
  readonly seq: number;
  readonly sceneKey: string;
  readonly before: PlayerObservation;
  readonly events: readonly GameEvent[];
  readonly after: PlayerObservation;
}

export type RendererStatus =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly sceneVersion: number }
  | { readonly status: 'error'; readonly message: string };

interface DungeonCanvasProps {
  readonly observation: PlayerObservation;
  readonly sceneKey?: string;
  readonly transitionSeq?: number;
  readonly lastEvents?: readonly GameEvent[];
  readonly isAutoStepping?: boolean;
  readonly reducedMotion?: boolean;
  readonly previewPath: readonly Coord[];
  readonly hoverTile: Coord | null;
  readonly targetCursor?: Coord | null;
  readonly aoePreviewTiles?: readonly Coord[];
  readonly targetRange?: number | null;
  readonly targetValid?: boolean;
  readonly cameraFocusTile?: Coord | null;
  readonly animationSpeed: AnimationSpeed;
  readonly onTileClick: (coord: Coord) => void;
  readonly onTileHover: (coord: Coord | null) => void;
  readonly onCameraChange?: (bounds: CameraTileBounds) => void;
  readonly onPresentationComplete?: (seq: number) => void;
}

export const TILE_SIZE = 32;

interface SpriteTween {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startTime: number;
  durationMs: number;
  linear: boolean;
}

interface PooledTileCell {
  bg: Sprite;
  feature: Sprite;
}

type ActiveFx =
  | {
      kind: 'lunge';
      target: Container;
      baseX: number;
      baseY: number;
      dx: number;
      dy: number;
      startTime: number;
      durationMs: number;
    }
  | {
      kind: 'flash';
      target: Container;
      startTime: number;
      durationMs: number;
    }
  | {
      kind: 'projectile';
      node: Graphics;
      startX: number;
      startY: number;
      targetX: number;
      targetY: number;
      startTime: number;
      durationMs: number;
    }
  | {
      kind: 'float_text';
      node: Text;
      startY: number;
      startTime: number;
      durationMs: number;
    }
  | {
      kind: 'death_fade';
      node: Container;
      startTime: number;
      durationMs: number;
    }
  | {
      kind: 'ring_burst';
      node: Graphics;
      startTime: number;
      durationMs: number;
    };

/** 등록된 텍스처를 병렬로 읽고 일부가 실패해도 나머지 리소스로 장면을 준비한다. */
async function preloadDcssTextures(): Promise<Map<TextureKey, Texture>> {
  const entries = Object.entries(DCSS_TEXTURE_PATHS) as [TextureKey, string][];
  const loaded = await Promise.all(
    entries.map(/** 픽셀 확대를 최근접 방식으로 설정하고 실패한 항목에는 빈 텍스처를 넣는다. */ async ([key, path]) => {
      try {
        const tex = await Assets.load<Texture>(path);
        tex.source.scaleMode = 'nearest';
        return [key, tex] as const;
      } catch {
        return [key, Texture.EMPTY] as const;
      }
    }),
  );
  return new Map(loaded);
}

/** 개체별 표식과 스프라이트를 담고 텍스처가 없으면 색 원으로 구분한다. */
function createActorVisual(
  kind: string,
  classId: string | undefined,
  textures: ReadonlyMap<TextureKey, Texture>,
): Container {
  const container = new Container();

  if (kind === 'player') {
    const ring = new Graphics();
    ring
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2 - 2)
      .stroke({ width: 1.5, color: 0x88c0d0, alpha: 0.75 });
    container.addChild(ring);
  } else if (kind === 'abyss_warden') {
    const aura = new Graphics();
    aura
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2 - 1)
      .stroke({ width: 2, color: 0xebcb8b, alpha: 0.8 });
    container.addChild(aura);
  }

  const key = resolveActorTextureKey(kind, classId);
  const texture = textures.get(key) ?? Texture.EMPTY;
  if (texture !== Texture.EMPTY) {
    const sprite = new Sprite(texture);
    sprite.width = TILE_SIZE;
    sprite.height = TILE_SIZE;
    container.addChild(sprite);
  } else {
    const fallback = new Graphics();
    fallback
      .circle(TILE_SIZE / 2, TILE_SIZE / 2, 10)
      .fill(kind === 'player' ? 0x88c0d0 : 0xbf616a);
    container.addChild(fallback);
  }

  return container;
}

/** 플레이어 관찰을 클래식 격자로 그려 타일 입력과 전환 완료를 알린다. 장면 애니메이션은 게임 턴을 진행하지 않는다. */
export function DungeonCanvas({
  observation,
  sceneKey = 'default',
  transitionSeq = 0,
  lastEvents = [],
  isAutoStepping = false,
  reducedMotion = false,
  previewPath,
  hoverTile,
  targetCursor = null,
  aoePreviewTiles = [],
  targetRange = null,
  targetValid = false,
  cameraFocusTile = null,
  animationSpeed,
  onTileClick,
  onTileHover,
  onCameraChange,
  onPresentationComplete,
}: DungeonCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const worldContainerRef = useRef<Container | null>(null);
  const texturesRef = useRef<Map<TextureKey, Texture>>(new Map());
  const mapLayerRef = useRef<Container | null>(null);
  const tilePoolRef = useRef<PooledTileCell[]>([]);
  const poolDimsRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const itemLayerRef = useRef<Container | null>(null);
  const pathLayerRef = useRef<Graphics | null>(null);
  const actorLayerRef = useRef<Container | null>(null);
  const fxLayerRef = useRef<Container | null>(null);
  const actorContainersRef = useRef<Map<string, Container>>(new Map());
  const actorTweensRef = useRef<Map<string, SpriteTween>>(new Map());
  const activeEffectsRef = useRef<ActiveFx[]>([]);
  const lastFxSeqRef = useRef<number>(0);
  const lastSceneKeyRef = useRef<string>(sceneKey);
  const animSpeedRef = useRef<AnimationSpeed>(animationSpeed);
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  const pendingPresentationRef = useRef<{
    seq: number;
    timerId: number | null;
  } | null>(null);
  const onCompleteRef = useRef(onPresentationComplete);
  const onCameraChangeRef = useRef(onCameraChange);
  const cameraOffsetRef = useRef<CameraOffset>({ x: 0, y: 0 });
  const viewportSizeRef = useRef<{ width: number; height: number }>({
    width: 640,
    height: 480,
  });
  const cameraSceneKeyRef = useRef<string>(sceneKey);

  const [rendererState, setRendererState] = useState<RendererStatus>({
    status: 'loading',
  });

  animSpeedRef.current = animationSpeed;
  reducedMotionRef.current = reducedMotion;
  onCompleteRef.current = onPresentationComplete;
  onCameraChangeRef.current = onCameraChange;

  const readyVersion =
    rendererState.status === 'ready' ? rendererState.sceneVersion : 0;

  /** 대기 중인 전환 번호가 맞을 때만 타이머를 지우고 완료를 한 번 알린다. */
  function flushPresentation(seq: number): void {
    const pending = pendingPresentationRef.current;
    if (!pending || pending.seq !== seq) return;
    if (pending.timerId !== null) {
      window.clearTimeout(pending.timerId);
    }
    pendingPresentationRef.current = null;
    onCompleteRef.current?.(seq);
  }

  useEffect(/** 마운트된 호스트에 Pixi 애플리케이션을 준비하고 해제 시 비동기 초기화와 자원을 정리한다. */ () => {
    const host = containerRef.current;
    if (!host) return;

    /** 호스트의 정수 픽셀 크기를 읽되 최소 240×200으로 제한한다. */
    const measureHost = (): { width: number; height: number } => {
      const w = Math.max(240, Math.floor(host.clientWidth));
      const h = Math.max(200, Math.floor(host.clientHeight));
      return { width: w, height: h };
    };
    viewportSizeRef.current = measureHost();

    let destroyed = false;
    const app = new Application();
    setRendererState({ status: 'loading' });

    void app
      .init({
        width: viewportSizeRef.current.width,
        height: viewportSizeRef.current.height,
        backgroundColor: 0x07090d,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
        roundPixels: true,
      })
      .then(/** 텍스처 로드 후에도 화면이 남아 있을 때만 레이어와 프레임 갱신을 연결한다. */ async () => {
        const textures = await preloadDcssTextures();
        if (destroyed) {
          app.destroy(true, { children: true });
          return;
        }
        texturesRef.current = textures;
        viewportSizeRef.current = measureHost();
        app.renderer.resize(
          viewportSizeRef.current.width,
          viewportSizeRef.current.height,
        );
        host.replaceChildren(app.canvas);
        app.canvas.style.display = 'block';
        app.canvas.style.cursor = 'pointer';

        const worldContainer = new Container();
        const mapLayer = new Container();
        const itemLayer = new Container();
        const pathLayer = new Graphics();
        const actorLayer = new Container();
        const fxLayer = new Container();

        worldContainer.addChild(mapLayer);
        worldContainer.addChild(itemLayer);
        worldContainer.addChild(pathLayer);
        worldContainer.addChild(actorLayer);
        worldContainer.addChild(fxLayer);
        app.stage.addChild(worldContainer);

        appRef.current = app;
        worldContainerRef.current = worldContainer;
        mapLayerRef.current = mapLayer;
        itemLayerRef.current = itemLayer;
        pathLayerRef.current = pathLayer;
        actorLayerRef.current = actorLayer;
        fxLayerRef.current = fxLayer;

        app.ticker.add(/** 프레임마다 표시 위치와 일시 효과를 보간하고 끝난 연출을 제거한다. */ () => {
          const now = performance.now();
          for (const [id, container] of actorContainersRef.current.entries()) {
            const tween = actorTweensRef.current.get(id);
            if (!tween) continue;
            if (tween.durationMs <= 0) {
              container.x = tween.targetX;
              container.y = tween.targetY;
              actorTweensRef.current.delete(id);
              continue;
            }
            const progress = Math.min(
              1,
              (now - tween.startTime) / tween.durationMs,
            );
            const eased = tween.linear
              ? progress
              : 1 - Math.pow(1 - progress, 2);
            container.x = tween.startX + (tween.targetX - tween.startX) * eased;
            container.y = tween.startY + (tween.targetY - tween.startY) * eased;
            if (progress >= 1) {
              actorTweensRef.current.delete(id);
            }
          }
          if (
            actorTweensRef.current.size === 0 &&
            pendingPresentationRef.current !== null
          ) {
            flushPresentation(pendingPresentationRef.current.seq);
          }

          // 전투/환경 비차단 이펙트 업데이트
          if (activeEffectsRef.current.length > 0) {
            const remaining: ActiveFx[] = [];
            for (const fx of activeEffectsRef.current) {
              const t = Math.min(1, (now - fx.startTime) / fx.durationMs);
              if (fx.kind === 'lunge') {
                if (fx.target.destroyed) continue;
                const bell = Math.sin(t * Math.PI);
                fx.target.x = fx.baseX + fx.dx * bell;
                fx.target.y = fx.baseY + fx.dy * bell;
                if (t >= 1) {
                  fx.target.x = fx.baseX;
                  fx.target.y = fx.baseY;
                } else {
                  remaining.push(fx);
                }
              } else if (fx.kind === 'flash') {
                if (fx.target.destroyed) continue;
                fx.target.tint = t < 1 ? 0xff6b6b : 0xffffff;
                if (t < 1) remaining.push(fx);
              } else if (fx.kind === 'projectile') {
                if (fx.node.destroyed) continue;
                fx.node.x = fx.startX + (fx.targetX - fx.startX) * t;
                fx.node.y = fx.startY + (fx.targetY - fx.startY) * t;
                if (t >= 1) {
                  fx.node.parent?.removeChild(fx.node);
                  fx.node.destroy();
                } else {
                  remaining.push(fx);
                }
              } else if (fx.kind === 'float_text') {
                if (fx.node.destroyed) continue;
                fx.node.y = fx.startY - 18 * t;
                fx.node.alpha = 1 - Math.pow(t, 2);
                if (t >= 1) {
                  fx.node.parent?.removeChild(fx.node);
                  fx.node.destroy();
                } else {
                  remaining.push(fx);
                }
              } else if (fx.kind === 'death_fade') {
                if (fx.node.destroyed) continue;
                fx.node.alpha = 1 - t;
                const scale = 1 - 0.25 * t;
                fx.node.scale.set(scale);
                if (t >= 1) {
                  fx.node.parent?.removeChild(fx.node);
                  fx.node.destroy({
                    children: true,
                    texture: false,
                    textureSource: false,
                  });
                } else {
                  remaining.push(fx);
                }
              } else if (fx.kind === 'ring_burst') {
                if (fx.node.destroyed) continue;
                fx.node.scale.set(0.5 + 1.4 * t);
                fx.node.alpha = 1 - t;
                if (t >= 1) {
                  fx.node.parent?.removeChild(fx.node);
                  fx.node.destroy();
                } else {
                  remaining.push(fx);
                }
              }
            }
            activeEffectsRef.current = remaining;
          }
        });

        setRendererState(/** 새로 준비된 장면 번호를 발급해 그리기 효과를 갱신한다. */ (prev) => ({
          status: 'ready',
          sceneVersion: prev.status === 'ready' ? prev.sceneVersion + 1 : 1,
        }));
      })
      .catch(/** 화면이 살아 있을 때만 초기화 실패를 사용자에게 표시한다. */ (error: unknown) => {
        if (destroyed) return;
        const message =
          error instanceof Error ? error.message : tr('알 수 없는 렌더러 오류');
        setRendererState({ status: 'error', message });
      });

    return /** 늦게 끝나는 초기화를 무효화하고 연출 예약·장면 참조와 렌더러를 정리한다. */ () => {
      destroyed = true;
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      pendingPresentationRef.current = null;
      tilePoolRef.current = [];
      poolDimsRef.current = { width: 0, height: 0 };
      worldContainerRef.current = null;
      mapLayerRef.current = null;
      itemLayerRef.current = null;
      pathLayerRef.current = null;
      actorLayerRef.current = null;
      fxLayerRef.current = null;
      activeEffectsRef.current = [];
      actorContainersRef.current.clear();
      actorTweensRef.current.clear();
      texturesRef.current.clear();
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }
      host.replaceChildren();
    };
  }, []);

  // ResizeObserver로 부모 뷰포트 크기에 맞춰 Pixi 렌더러를 리사이즈하고 카메라를 갱신
  useEffect(/** 준비된 화면의 크기 변화를 관찰하고 해제 시 구독을 끊는다. */ () => {
    const host = containerRef.current;
    if (!host || readyVersion === 0) return;

    /** 실제 호스트에 맞춰 렌더러와 카메라를 갱신한다. */
    const applyResize = () => {
      const app = appRef.current;
      const world = worldContainerRef.current;
      if (!app || !world) return;
      const width = Math.max(240, Math.floor(host.clientWidth));
      const height = Math.max(200, Math.floor(host.clientHeight));
      viewportSizeRef.current = { width, height };
      app.renderer.resize(width, height);

      const focus = cameraFocusTile ?? observation.player.pos;
      const offset = computeCameraOffset({
        focusTile: focus,
        mapWidth: observation.mapWidth,
        mapHeight: observation.mapHeight,
        viewportWidth: width,
        viewportHeight: height,
        tileSize: TILE_SIZE,
      });
      cameraOffsetRef.current = offset;
      world.x = offset.x;
      world.y = offset.y;
      onCameraChangeRef.current?.(
        getCameraTileBounds(
          offset,
          width,
          height,
          1,
          TILE_SIZE,
          observation.mapWidth,
          observation.mapHeight,
        ),
      );
    };

    applyResize();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(/** 관찰자가 크기 변경을 알리면 현재 레이아웃을 다시 읽는다. */ () => applyResize());
    observer.observe(host);
    return /** 이전 호스트에서 더 이상 크기 갱신을 받지 않는다. */ () => observer.disconnect();
  }, [
    readyVersion,
    observation.mapWidth,
    observation.mapHeight,
    observation.player.pos,
    cameraFocusTile,
  ]);

  // 플레이어/커서 이동 및 씬 전환에 따른 자동 추적 카메라 갱신
  useEffect(/** 포커스 칸이나 플레이어를 따라가고 장면이 바뀌면 이전 카메라 기준을 버린다. */ () => {
    const world = worldContainerRef.current;
    if (readyVersion === 0 || !world) return;

    const sceneChanged = cameraSceneKeyRef.current !== sceneKey;
    cameraSceneKeyRef.current = sceneKey;

    const focus = cameraFocusTile ?? observation.player.pos;
    const { width, height } = viewportSizeRef.current;
    const offset = computeCameraOffset({
      focusTile: focus,
      mapWidth: observation.mapWidth,
      mapHeight: observation.mapHeight,
      viewportWidth: width,
      viewportHeight: height,
      tileSize: TILE_SIZE,
      currentOffset: sceneChanged ? undefined : cameraOffsetRef.current,
      deadzoneTiles: cameraFocusTile ? 0.5 : 1.5,
    });
    cameraOffsetRef.current = offset;
    world.x = offset.x;
    world.y = offset.y;
    onCameraChangeRef.current?.(
      getCameraTileBounds(
        offset,
        width,
        height,
        1,
        TILE_SIZE,
        observation.mapWidth,
        observation.mapHeight,
      ),
    );
  }, [
    readyVersion,
    sceneKey,
    observation.player.pos,
    observation.mapWidth,
    observation.mapHeight,
    cameraFocusTile,
  ]);

  // 맵 & 바닥 아이템 렌더링 (타일 풀 재사용으로 할당 최소화)
  useEffect(/** 탐색 기억과 현재 시야에 맞춰 타일과 바닥 물품 표시를 갱신한다. */ () => {
    const mapLayer = mapLayerRef.current;
    const itemLayer = itemLayerRef.current;
    if (readyVersion === 0 || !mapLayer || !itemLayer) return;

    const textures = texturesRef.current;
    if (
      poolDimsRef.current.width !== observation.mapWidth ||
      poolDimsRef.current.height !== observation.mapHeight
    ) {
      for (const child of mapLayer.removeChildren()) {
        child.destroy({ texture: false, textureSource: false });
      }
      const pool: PooledTileCell[] = [];
      for (let y = 0; y < observation.mapHeight; y += 1) {
        for (let x = 0; x < observation.mapWidth; x += 1) {
          const px = x * TILE_SIZE;
          const py = y * TILE_SIZE;
          const bg = new Sprite(Texture.EMPTY);
          bg.x = px;
          bg.y = py;
          bg.width = TILE_SIZE;
          bg.height = TILE_SIZE;
          bg.visible = false;

          const feature = new Sprite(Texture.EMPTY);
          feature.x = px;
          feature.y = py;
          feature.width = TILE_SIZE;
          feature.height = TILE_SIZE;
          feature.visible = false;

          mapLayer.addChild(bg);
          mapLayer.addChild(feature);
          pool.push({ bg, feature });
        }
      }
      tilePoolRef.current = pool;
      poolDimsRef.current = {
        width: observation.mapWidth,
        height: observation.mapHeight,
      };
    }

    const pool = tilePoolRef.current;
    for (let y = 0; y < observation.mapHeight; y += 1) {
      for (let x = 0; x < observation.mapWidth; x += 1) {
        const cell = pool[y * observation.mapWidth + x];
        if (!cell) continue;
        const tile = observation.tiles[y]?.[x] ?? 'unknown';
        if (tile === 'unknown') {
          cell.bg.visible = false;
          cell.feature.visible = false;
          continue;
        }

        const isVisible = Boolean(observation.visible[y]?.[x]);
        const bgKey =
          tile === 'wall'
            ? resolveWallTextureKey(observation.biome)
            : resolveFloorTextureKey(
                observation.biome,
                observation.seed,
                observation.currentFloor,
                x,
                y,
              );
        cell.bg.texture = textures.get(bgKey) ?? Texture.EMPTY;
        cell.bg.tint = isVisible ? 0xffffff : 0x525d73;
        cell.bg.visible = true;

        const featKey = resolveFeatureTextureKey(tile);
        if (featKey) {
          cell.feature.texture = textures.get(featKey) ?? Texture.EMPTY;
          cell.feature.tint = isVisible ? 0xffffff : 0x6b7488;
          cell.feature.visible = true;
        } else {
          cell.feature.visible = false;
        }
      }
    }

    for (const child of itemLayer.removeChildren()) {
      child.destroy({ texture: false, textureSource: false });
    }

    for (const g of observation.visibleGroundItems) {
      const px = g.pos.x * TILE_SIZE;
      const py = g.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[g.pos.y]?.[g.pos.x]);
      const itemKey = resolveItemTextureKey(g.item.defId, g.item.kind);
      const sprite = new Sprite(textures.get(itemKey) ?? Texture.EMPTY);
      sprite.x = px;
      sprite.y = py;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.55;
      itemLayer.addChild(sprite);
    }

    for (const enc of observation.visibleEncounters) {
      const px = enc.pos.x * TILE_SIZE;
      const py = enc.pos.y * TILE_SIZE;
      const isVisible = Boolean(observation.visible[enc.pos.y]?.[enc.pos.x]);
      const sprite = new Sprite(textures.get('encounter') ?? Texture.EMPTY);
      sprite.x = px;
      sprite.y = py;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.55;
      itemLayer.addChild(sprite);
    }

    if (observation.visibleShop) {
      const sp = observation.visibleShop.pos;
      const isVisible = Boolean(observation.visible[sp.y]?.[sp.x]);
      const sprite = new Sprite(textures.get('shrine') ?? Texture.EMPTY);
      sprite.x = sp.x * TILE_SIZE;
      sprite.y = sp.y * TILE_SIZE;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.tint = 0xebcb8b;
      sprite.alpha = isVisible ? 1 : 0.65;
      itemLayer.addChild(sprite);
    }

    if (observation.visibleForge) {
      const forgePos = observation.visibleForge.pos;
      const isVisible = Boolean(observation.visible[forgePos.y]?.[forgePos.x]);
      const sprite = new Sprite(textures.get('shrine') ?? Texture.EMPTY);
      sprite.x = forgePos.x * TILE_SIZE;
      sprite.y = forgePos.y * TILE_SIZE;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.tint = 0x88c0d0;
      sprite.alpha = isVisible ? 1 : 0.65;
      itemLayer.addChild(sprite);
    }

    if (observation.visibleRelicPos) {
      const rx = observation.visibleRelicPos.x * TILE_SIZE;
      const ry = observation.visibleRelicPos.y * TILE_SIZE;
      const isVisible = Boolean(
        observation.visible[observation.visibleRelicPos.y]?.[
          observation.visibleRelicPos.x
        ],
      );
      const sprite = new Sprite(textures.get('relic') ?? Texture.EMPTY);
      sprite.x = rx;
      sprite.y = ry;
      sprite.width = TILE_SIZE;
      sprite.height = TILE_SIZE;
      sprite.alpha = isVisible ? 1 : 0.65;
      itemLayer.addChild(sprite);
    }
  }, [observation, readyVersion]);

  // 경로 미리보기, 타겟팅 범위/커서 & 호버 하이라이트
  useEffect(/** 공개된 공격 예고·경로·조준 범위와 커서 표시를 한 레이어에 다시 그린다. */ () => {
    const pathLayer = pathLayerRef.current;
    if (readyVersion === 0 || !pathLayer) return;

    pathLayer.clear();

    for (const tel of observation.visibleTelegraphs) {
      const minX = Math.max(0, tel.targetPos.x - tel.radius);
      const maxX = Math.min(
        observation.mapWidth - 1,
        tel.targetPos.x + tel.radius,
      );
      const minY = Math.max(0, tel.targetPos.y - tel.radius);
      const maxY = Math.min(
        observation.mapHeight - 1,
        tel.targetPos.y + tel.radius,
      );
      for (let ty = minY; ty <= maxY; ty += 1) {
        for (let tx = minX; tx <= maxX; tx += 1) {
          const tile = observation.tiles[ty]?.[tx];
          if (!tile || tile === 'unknown' || tile === 'wall') continue;
          pathLayer
            .rect(tx * TILE_SIZE + 1, ty * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2)
            .fill({ color: 0xbf616a, alpha: 0.35 })
            .stroke({ color: 0xbf616a, width: 2, alpha: 0.85 });
        }
      }
    }

    if (targetRange !== null && targetRange > 0) {
      const origin = observation.player.pos;
      const minX = Math.max(0, origin.x - targetRange);
      const maxX = Math.min(observation.mapWidth - 1, origin.x + targetRange);
      const minY = Math.max(0, origin.y - targetRange);
      const maxY = Math.min(observation.mapHeight - 1, origin.y + targetRange);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (x === origin.x && y === origin.y) continue;
          if (!observation.visible[y]?.[x]) continue;
          const tile = observation.tiles[y]?.[x];
          if (!tile || tile === 'wall' || tile === 'unknown') continue;
          pathLayer
            .rect(x * TILE_SIZE + 1, y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2)
            .fill({ color: 0x88c0d0, alpha: 0.14 });
        }
      }
    }

    for (const c of previewPath) {
      const px = c.x * TILE_SIZE + TILE_SIZE / 2;
      const py = c.y * TILE_SIZE + TILE_SIZE / 2;
      pathLayer.circle(px, py, 4).fill({ color: 0x88c0d0, alpha: 0.75 });
    }

    if (hoverTile) {
      const px = hoverTile.x * TILE_SIZE;
      const py = hoverTile.y * TILE_SIZE;
      pathLayer
        .rect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2)
        .stroke({ width: 2, color: 0xebcb8b, alpha: 0.85 });
    }

    for (const tilePos of aoePreviewTiles) {
      const px = tilePos.x * TILE_SIZE;
      const py = tilePos.y * TILE_SIZE;
      pathLayer
        .rect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4)
        .fill({ color: 0x38bdf8, alpha: 0.28 })
        .stroke({ width: 1.5, color: 0x7dd3fc, alpha: 0.85 });
    }

    if (targetCursor) {
      const px = targetCursor.x * TILE_SIZE;
      const py = targetCursor.y * TILE_SIZE;
      const color = targetValid ? 0xa3be8c : 0xbf616a;
      pathLayer
        .rect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4)
        .stroke({ width: 2.5, color, alpha: 0.95 });
      const cx = px + TILE_SIZE / 2;
      const cy = py + TILE_SIZE / 2;
      pathLayer
        .circle(cx, cy, 3)
        .fill({ color, alpha: 0.9 });
    }
  }, [
    previewPath,
    hoverTile,
    targetCursor,
    aoePreviewTiles,
    targetRange,
    targetValid,
    observation.player.pos,
    observation.mapWidth,
    observation.mapHeight,
    observation.visible,
    observation.tiles,
    readyVersion,
  ]);

  // 액터 렌더링, 보간 및 이벤트 기반 전투/환경 이펙트
  useEffect(/** 관찰된 개체를 장면과 맞추고 마지막 사건을 연출한 뒤 전환 완료를 예약한다. */ () => {
    const actorLayer = actorLayerRef.current;
    const fxLayer = fxLayerRef.current;
    if (readyVersion === 0 || !actorLayer || !fxLayer) return;

    const sceneChanged = lastSceneKeyRef.current !== sceneKey;
    if (sceneChanged) {
      lastSceneKeyRef.current = sceneKey;
      lastFxSeqRef.current = 0;
      actorTweensRef.current.clear();
      activeEffectsRef.current = [];
      for (const child of fxLayer.removeChildren()) {
        child.destroy({
          children: true,
          texture: false,
          textureSource: false,
        });
      }
      for (const [id, container] of actorContainersRef.current.entries()) {
        actorLayer.removeChild(container);
        container.destroy({
          children: true,
          texture: false,
          textureSource: false,
        });
        actorContainersRef.current.delete(id);
      }
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      pendingPresentationRef.current = null;
    }

    const activeIds = new Set<string>();
    const actors = [observation.player, ...observation.visibleEnemies];
    const baseDuration = isAutoStepping
      ? AUTO_STEP_DURATION_MS[animSpeedRef.current]
      : ANIMATION_DURATION_MS[animSpeedRef.current];
    const durationMs =
      reducedMotionRef.current || sceneChanged ? 0 : baseDuration;
    const now = performance.now();
    const textures = texturesRef.current;

    for (const actor of actors) {
      activeIds.add(actor.id);
      let container = actorContainersRef.current.get(actor.id);
      const targetX = actor.pos.x * TILE_SIZE;
      const targetY = actor.pos.y * TILE_SIZE;

      if (!container) {
        container = createActorVisual(
          actor.kind,
          actor.kind === 'player' ? observation.classId : undefined,
          textures,
        );
        container.x = targetX;
        container.y = targetY;
        actorLayer.addChild(container);
        actorContainersRef.current.set(actor.id, container);
      } else {
        const existingTween = actorTweensRef.current.get(actor.id);
        const alreadyAtTarget =
          existingTween !== undefined
            ? existingTween.targetX === targetX &&
              existingTween.targetY === targetY
            : container.x === targetX && container.y === targetY;

        if (!alreadyAtTarget) {
          if (durationMs <= 0) {
            container.x = targetX;
            container.y = targetY;
            actorTweensRef.current.delete(actor.id);
          } else {
            actorTweensRef.current.set(actor.id, {
              startX: container.x,
              startY: container.y,
              targetX,
              targetY,
              startTime: now,
              durationMs,
              linear: isAutoStepping,
            });
          }
        }
      }
    }

    const shouldPlayFx =
      !sceneChanged &&
      !reducedMotionRef.current &&
      animSpeedRef.current !== 'instant' &&
      transitionSeq > 0 &&
      transitionSeq !== lastFxSeqRef.current;
    const fxScale = animSpeedRef.current === 'fast' ? 0.5 : 1;

    const diedPositions = new Map<string, { x: number; y: number }>();
    const diedIds = new Set<string>();
    if (shouldPlayFx) {
      for (const ev of lastEvents) {
        if (ev.type === 'actor_died') {
          diedIds.add(ev.actorId);
        }
      }
    }

    for (const [id, container] of actorContainersRef.current.entries()) {
      if (!activeIds.has(id)) {
        actorLayer.removeChild(container);
        if (shouldPlayFx && diedIds.has(id)) {
          diedPositions.set(id, { x: container.x, y: container.y });
          fxLayer.addChild(container);
          activeEffectsRef.current.push({
            kind: 'death_fade',
            node: container,
            startTime: now,
            durationMs: Math.round(160 * fxScale),
          });
        } else {
          container.destroy({
            children: true,
            texture: false,
            textureSource: false,
          });
        }
        actorContainersRef.current.delete(id);
        actorTweensRef.current.delete(id);
      }
    }

    if (shouldPlayFx) {
      lastFxSeqRef.current = transitionSeq;

      /** 지정한 픽셀 위치에 밀리초 단위 수명의 떠오르는 글자를 등록한다. */
      const spawnFloatText = (
        x: number,
        y: number,
        label: string,
        color: number,
        durationMs = Math.round(420 * fxScale),
      ) => {
        const text = new Text({
          text: label,
          style: {
            fontSize: 12,
            fontWeight: 'bold',
            fill: color,
            stroke: { color: 0x07090d, width: 3 },
          },
        });
        text.x = x + TILE_SIZE / 2 - text.width / 2;
        text.y = y - 2;
        fxLayer.addChild(text);
        activeEffectsRef.current.push({
          kind: 'float_text',
          node: text,
          startY: text.y,
          startTime: now,
          durationMs,
        });
      };

      /** 현재 표시 위치나 방금 사망한 지점을 구한다. 연출할 위치가 없으면 null이다. */
      const findActorPos = (id: string): { x: number; y: number } | null => {
        const c = actorContainersRef.current.get(id);
        if (c) return { x: c.x, y: c.y };
        return diedPositions.get(id) ?? null;
      };

      for (const ev of lastEvents) {
        if (ev.type === 'attacked') {
          const attackerPos = findActorPos(ev.attackerId);
          const targetPos = findActorPos(ev.targetId);
          const attackerContainer = actorContainersRef.current.get(
            ev.attackerId,
          );
          const targetContainer = actorContainersRef.current.get(ev.targetId);

          if (attackerPos && targetPos) {
            if (ev.isRanged) {
              const bolt = new Graphics();
              bolt.circle(0, 0, 4).fill(0xebcb8b);
              bolt.circle(0, 0, 2).fill(0xffffff);
              bolt.x = attackerPos.x + TILE_SIZE / 2;
              bolt.y = attackerPos.y + TILE_SIZE / 2;
              fxLayer.addChild(bolt);
              activeEffectsRef.current.push({
                kind: 'projectile',
                node: bolt,
                startX: bolt.x,
                startY: bolt.y,
                targetX: targetPos.x + TILE_SIZE / 2,
                targetY: targetPos.y + TILE_SIZE / 2,
                startTime: now,
                durationMs: Math.round(140 * fxScale),
              });
            } else if (
              attackerContainer &&
              !actorTweensRef.current.has(ev.attackerId)
            ) {
              const dx = Math.sign(targetPos.x - attackerPos.x) * 10;
              const dy = Math.sign(targetPos.y - attackerPos.y) * 10;
              if (dx !== 0 || dy !== 0) {
                activeEffectsRef.current.push({
                  kind: 'lunge',
                  target: attackerContainer,
                  baseX: attackerContainer.x,
                  baseY: attackerContainer.y,
                  dx,
                  dy,
                  startTime: now,
                  durationMs: Math.round(120 * fxScale),
                });
              }
            }
          }

          if (targetContainer && ev.damage > 0) {
            activeEffectsRef.current.push({
              kind: 'flash',
              target: targetContainer,
              startTime: now,
              durationMs: Math.round(80 * fxScale),
            });
          }
          if (targetPos) {
            spawnFloatText(
              targetPos.x,
              targetPos.y,
              ev.damage > 0 ? `-${ev.damage}` : '0',
              ev.targetId === 'player' ? 0xbf616a : 0xebcb8b,
            );
          }
        } else if (ev.type === 'status_ticked' && ev.damage > 0) {
          const pos = findActorPos(ev.targetId);
          const targetContainer = actorContainersRef.current.get(ev.targetId);
          if (targetContainer) {
            activeEffectsRef.current.push({
              kind: 'flash',
              target: targetContainer,
              startTime: now,
              durationMs: Math.round(70 * fxScale),
            });
          }
          if (pos) {
            spawnFloatText(pos.x, pos.y, `-${ev.damage}`, 0xa3be8c);
          }
        } else if (ev.type === 'terrain_triggered' && ev.damage > 0) {
          const pos = findActorPos(ev.actorId);
          const targetContainer = actorContainersRef.current.get(ev.actorId);
          if (targetContainer) {
            activeEffectsRef.current.push({
              kind: 'flash',
              target: targetContainer,
              startTime: now,
              durationMs: Math.round(75 * fxScale),
            });
          }
          if (pos) {
            spawnFloatText(pos.x, pos.y, `-${ev.damage}`, 0xd08770);
          }
        } else if (
          (ev.type === 'rested' || ev.type === 'item_used') &&
          ev.healed > 0
        ) {
          const pos = findActorPos('player');
          if (pos) {
            spawnFloatText(pos.x, pos.y, `+${ev.healed}`, 0xa3be8c);
          }
        } else if (ev.type === 'leveled_up') {
          const pos = findActorPos('player');
          if (pos) {
            const ring = new Graphics();
            ring
              .circle(0, 0, TILE_SIZE / 2)
              .stroke({ width: 2.5, color: 0xebcb8b });
            ring.x = pos.x + TILE_SIZE / 2;
            ring.y = pos.y + TILE_SIZE / 2;
            fxLayer.addChild(ring);
            activeEffectsRef.current.push({
              kind: 'ring_burst',
              node: ring,
              startTime: now,
              durationMs: Math.round(360 * fxScale),
            });
            spawnFloatText(
              pos.x,
              pos.y - 6,
              `Lv.${ev.newLevel}!`,
              0xebcb8b,
              Math.round(500 * fxScale),
            );
          }
        }
      }
    }

    if (transitionSeq > 0 && onCompleteRef.current) {
      if (pendingPresentationRef.current?.timerId != null) {
        window.clearTimeout(pendingPresentationRef.current.timerId);
      }
      if (durationMs <= 0) {
        pendingPresentationRef.current = { seq: transitionSeq, timerId: null };
        queueMicrotask(/** 동작을 생략해도 현재 호출이 끝난 다음에 전환을 완료한다. */ () => flushPresentation(transitionSeq));
      } else if (actorTweensRef.current.size === 0) {
        const cadence = isAutoStepping ? Math.min(35, durationMs) : 0;
        const timerId = window.setTimeout(
          /** 이동 보간이 없으면 자동 진행에 필요한 짧은 간격만 두고 완료한다. */
          () => flushPresentation(transitionSeq),
          cadence,
        );
        pendingPresentationRef.current = { seq: transitionSeq, timerId };
      } else {
        const timerId = window.setTimeout(
          /** 프레임 갱신이 지연돼도 연출 시간에 45ms를 더한 뒤 남은 대기를 해제한다. */
          () => flushPresentation(transitionSeq),
          durationMs + 45,
        );
        pendingPresentationRef.current = { seq: transitionSeq, timerId };
      }
    }
  }, [
    observation,
    sceneKey,
    transitionSeq,
    lastEvents,
    isAutoStepping,
    readyVersion,
  ]);

  /** 화면 좌표에서 호스트와 카메라의 이동량을 빼고 지도 밖은 null로 반환한다. */
  function coordFromPointerEvent(
    e: React.MouseEvent<HTMLDivElement>,
  ): Coord | null {
    const rect = e.currentTarget.getBoundingClientRect();
    return screenToTile(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraOffsetRef.current,
      1,
      TILE_SIZE,
      observation.mapWidth,
      observation.mapHeight,
    );
  }

  return (
    <div
      className="dungeon-viewport-frame"
      data-renderer-status={rendererState.status}
      data-rendered-turn={
        rendererState.status === 'ready' ? observation.turn : undefined
      }
      data-actor-count={
        rendererState.status === 'ready'
          ? 1 + observation.visibleEnemies.length
          : undefined
      }
    >
      <div
        ref={containerRef}
        className="dungeon-canvas-host"
        aria-label={tr('던전 맵 뷰포트')}
        onClick={/** 지도 안을 클릭했을 때만 타일 선택을 전달한다. */ (e) => {
          const coord = coordFromPointerEvent(e);
          if (coord) onTileClick(coord);
        }}
        onMouseMove={/** 포인터를 옮기면 해당 타일이나 지도 밖임을 알린다. */ (e) => {
          onTileHover(coordFromPointerEvent(e));
        }}
        onMouseLeave={/** 화면을 벗어난 포인터의 강조 표시를 지운다. */ () => onTileHover(null)}
      />
      {rendererState.status === 'loading' ? (
        <div className="dungeon-canvas-overlay" role="status">
          {tr('던전 화면을 초기화하는 중...')}
        </div>
      ) : null}
      {rendererState.status === 'error' ? (
        <div className="dungeon-canvas-overlay error" role="alert">
          {tr('렌더러 초기화 실패:')} {localText(rendererState.message)}
        </div>
      ) : null}
    </div>
  );
}
