import { bodyRadius } from '../application/motion.ts';
import { DASH_GLIDE_MS, type Mix, type Strike } from './feel.ts';

export type VfxBox = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  tint: number,
  lit?: boolean,
) => void;

const WHITE_HOT = 0xfff8df;
const POST_IMPACT_MS = 280;

/** 수평 원형 고리를 발광 상자들로 배치한다. */
function ring(
  box: VfxBox,
  cx: number,
  cz: number,
  y: number,
  radius: number,
  segments: number,
  thick: number,
  height: number,
  tint: number,
) {
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    box(cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius, thick, height, thick, tint, true);
  }
}

/** 중심 각도와 반각을 따르는 수평 부채꼴 호를 그린다. 북쪽(-Z)이 yaw=0이다. */
function arc(
  box: VfxBox,
  cx: number,
  cz: number,
  y: number,
  yaw: number,
  halfAngle: number,
  radius: number,
  segments: number,
  thick: number,
  height: number,
  tint: number,
) {
  for (let i = 0; i <= segments; i += 1) {
    const u = segments === 0 ? 0 : i / segments * 2 - 1;
    const angle = yaw + u * halfAngle;
    const scale = 1 - Math.abs(u) * 0.28;
    const x = cx + Math.sin(angle) * radius;
    const z = cz - Math.cos(angle) * radius;
    box(x, y, z, thick * scale, height * scale, thick * scale, Math.abs(u) < 0.25 ? WHITE_HOT : tint, true);
  }
}

/** 두 월드 좌표 사이를 등간격 발광 점선(궤적)으로 잇는다. */
function streak(
  box: VfxBox,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  steps: number,
  size: number,
  tint: number,
  minDistFromStart = 0.72,
) {
  const total = Math.hypot(x2 - x1, z2 - z1);
  const count = Math.max(2, steps);
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    // 카메라 바로 앞(시전자 출발점 인접) 상자가 화면을 거대하게 가리지 않도록 제외한다.
    if (total * t < minDistFromStart) continue;
    const s = size * (i === count ? 1.15 : 0.68 + 0.32 * t);
    box(
      x1 + (x2 - x1) * t,
      y1 + (y2 - y1) * t,
      z1 + (z2 - z1) * t,
      s, s * 0.75, s,
      i === count ? WHITE_HOT : tint,
      true,
    );
  }
}

/** 피격 적 위치에 사선·교차 베기 선을 그린다. */
function slashLine(
  box: VfxBox,
  cx: number,
  cy: number,
  cz: number,
  yaw: number,
  length: number,
  tilt: number,
  size: number,
  tint: number,
) {
  const rx = Math.cos(yaw);
  const rz = Math.sin(yaw);
  const steps = 7;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps * 2 - 1;
    const offset = u * length * 0.5;
    const taper = 1 - Math.abs(u) * 0.55;
    const s = size * taper;
    box(cx + rx * offset, cy + offset * tilt, cz + rz * offset, s, s, s, Math.abs(u) < 0.22 ? WHITE_HOT : tint, true);
  }
}

/** 수직 기둥(신성 빛기둥·화염 기둥·산성 물보라)을 그린다. */
function pillar(box: VfxBox, cx: number, cz: number, bottom: number, height: number, width: number, tint: number) {
  const segments = 5;
  for (let i = 0; i < segments; i += 1) {
    const f = i / segments;
    const w = width * (1 - f * 0.4);
    box(cx, bottom + height * (f + 0.5 / segments), cz, w, height / segments * 1.15, w, i === 0 ? WHITE_HOT : tint, true);
  }
}

/** 명중 지점에 퍼지는 고리와 중심 섬광을 남긴다. */
function impactRing(box: VfxBox, cx: number, cz: number, t: number, tint: number, scale = 1) {
  const fade = Math.max(0, 1 - t);
  const r = (0.18 + 0.52 * (1 - fade * fade)) * scale;
  const thick = Math.max(0.014, 0.036 * fade * scale);
  ring(box, cx, cz, 0.72, r, 12, thick, thick * 0.8, tint);
  ring(box, cx, cz, 0.08, r * 1.05, 10, thick * 0.75, thick * 0.45, WHITE_HOT);
}

/** 돌진 준비 예고 레일과 질주 후 궤적·속도선·베기 호를 월드 공간에 그린다. */
function drawDashVfx(box: VfxBox, strike: Strike, now: number, mix: Mix) {
  const dash = strike.dash;
  if (!dash) return;
  const tint = strike.cue?.[1] ?? 0xe6f4ff;
  const fin = strike.skillId === 'final_iaido';
  const accent = fin ? 0xffdd78 : 0x8be9ff;
  const dx = Math.sin(dash.yaw);
  const dz = -Math.cos(dash.yaw);
  const rx = Math.cos(dash.yaw);
  const rz = Math.sin(dash.yaw);
  const reduced = mix.level <= 0.35;

  if (now < strike.impactAt) {
    const t = Math.min(1, Math.max(0, (now - strike.start) / Math.max(1, strike.impactAt - strike.start)));
    const dist = Math.hypot(dash.previewTo.x - dash.from.x, dash.previewTo.y - dash.from.y);
    const steps = Math.max(2, Math.round(dist / 0.28));
    // 바닥에 정확한 안전 정지 지점까지 두 줄 예고 레일 표시.
    for (let i = 1; i <= steps; i += 1) {
      const f = i / steps;
      const d = dist * f;
      const pulse = 0.025 + 0.022 * t;
      for (const side of [-1, 1]) {
        const px = dash.from.x + dx * d + rx * side * 0.22;
        const pz = dash.from.y + dz * d + rz * side * 0.22;
        box(px, 0.055, pz, pulse, 0.032, pulse * 1.4, f > 0.85 ? WHITE_HOT : accent, true);
      }
      if (i % 2 === 0) {
        box(dash.from.x + dx * d, 0.06, dash.from.y + dz * d, 0.06, 0.028, 0.06, tint, true);
      }
    }
    // 예상 정지 지점 표시 바.
    for (const side of [-0.34, -0.17, 0, 0.17, 0.34]) {
      box(dash.previewTo.x + rx * side, 0.085, dash.previewTo.y + rz * side, 0.075, 0.05 + 0.05 * t, 0.075, WHITE_HOT, true);
    }
    return;
  }

  const to = dash.to ?? dash.previewTo;
  const elapsed = now - strike.impactAt;
  const recoverySpan = Math.max(POST_IMPACT_MS, strike.ready - strike.impactAt);
  const t = Math.min(1, elapsed / recoverySpan);
  const fade = Math.max(0, 1 - t);
  const dist = Math.hypot(to.x - dash.from.x, to.y - dash.from.y);
  const steps = Math.max(4, Math.ceil(dist / 0.18));

  // 지나온 경로를 가로지르는 잔상 레일과 일섬 검선.
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const x = dash.from.x + (to.x - dash.from.x) * f;
    const z = dash.from.y + (to.y - dash.from.y) * f;
    const w = Math.max(0.015, (0.085 + (fin ? 0.035 : 0)) * fade * (0.45 + 0.55 * f));
    box(x, 0.065, z, w * 1.4, 0.035, w * 1.4, i % 3 === 0 ? WHITE_HOT : accent, true);
    box(x, 0.62 + 0.16 * f, z, w * 0.72, w * 0.42, w * 0.72, i % 2 === 0 ? WHITE_HOT : tint, true);
    if (!reduced && i % 2 === 0) {
      for (const side of [-1, 1]) {
        const spread = 0.28 + 0.12 * (1 - fade);
        box(x + rx * side * spread, 0.42, z + rz * side * spread, w * 0.55, 0.04, w * 0.55, accent, true);
      }
    }
  }

  // 질주 중 시야 주변을 스치는 수평 속도선 (저자극 모드에서는 생략).
  if (!reduced && elapsed < DASH_GLIDE_MS) {
    const g = elapsed / DASH_GLIDE_MS;
    const cx = dash.from.x + (to.x - dash.from.x) * (1 - (1 - g) ** 4);
    const cz = dash.from.y + (to.y - dash.from.y) * (1 - (1 - g) ** 4);
    const strength = Math.sin(Math.PI * g);
    for (let i = 0; i < 6; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const lateral = (0.48 + (i % 3) * 0.14) * side;
      const vertical = 0.66 + ((i * 3) % 5 - 2) * 0.14;
      const ahead = 0.8 + ((i * 7) % 4) * 0.35 - g * 0.7;
      const s = 0.025 + 0.022 * strength;
      streak(
        box,
        cx + dx * ahead + rx * lateral, vertical, cz + dz * ahead + rz * lateral,
        cx + dx * (ahead - 0.58) + rx * lateral, vertical, cz + dz * (ahead - 0.58) + rz * lateral,
        4, s, i % 3 === 0 ? WHITE_HOT : accent, 0,
      );
    }
  }

  // 도착 지점 발도 수평 베기 호.
  if (fade > 0.04) {
    const arcRadius = fin ? 1.25 : 0.98;
    const spreadAngle = Math.PI * (fin ? 0.52 : 0.42);
    arc(box, to.x, to.y, 0.78, dash.yaw, spreadAngle, arcRadius, 12, Math.max(0.025, 0.11 * fade), Math.max(0.02, 0.06 * fade), tint);
    ring(box, to.x, to.y, 0.1, 0.25 + (1 - fade) * (fin ? 1.2 : 0.88), 14, Math.max(0.02, 0.065 * fade), 0.04, accent);
  }
}

/** 직선 관통 검기(초승달 파동)와 관통 사격(날카로운 장거리 빔)을 월드 공간에 그린다. */
function drawLinePierceVfx(
  box: VfxBox,
  strike: Strike,
  now: number,
  groundAt: (x: number, z: number) => number,
) {
  const path = strike.path;
  if (!path) return;
  const tint = strike.cue?.[1] ?? 0x9de6ff;
  const isWave = strike.delivery === 'melee' || strike.skillId === 'sky_slash' ||
    strike.skillId === 'crescent_wave' || strike.skillId === 'sky_pierce';
  const yaw = Math.atan2(path.dx, -path.dy);
  const end = strike.impactAt + POST_IMPACT_MS;
  if (now >= end) return;

  const origin = now >= strike.impactAt && strike.dash?.to ? strike.dash.to : path.origin;
  const heightAt = (d: number) =>
    path.height + path.slope * d - groundAt(origin.x + path.dx * d, origin.y + path.dy * d);

  if (now < strike.impactAt) {
    const t = Math.min(1, Math.max(0, (now - strike.start) / Math.max(1, strike.impactAt - strike.start)));
    const head = Math.max(0.3, path.distance * t);
    const y = heightAt(head);
    const hx = origin.x + path.dx * head;
    const hz = origin.y + path.dy * head;
    if (isWave) {
      const width = strike.skillId === 'crescent_wave' ? 0.68 : 0.56;
      arc(box, hx, hz, y, yaw, Math.PI * 0.42, width, 12, 0.11, 0.075, tint);
      arc(box, hx - path.dx * 0.18, hz - path.dy * 0.18, y - 0.04, yaw, Math.PI * 0.34, width * 0.85, 8, 0.06, 0.04, WHITE_HOT);
    } else {
      streak(box, origin.x + path.dx * Math.max(0.25, head - 1.1), heightAt(Math.max(0.25, head - 1.1)),
        origin.y + path.dy * Math.max(0.25, head - 1.1), hx, y, hz, 8, 0.065, tint);
      ring(box, hx, hz, y, 0.16, 8, 0.032, 0.032, WHITE_HOT);
    }
    return;
  }

  const t = Math.min(1, (now - strike.impactAt) / POST_IMPACT_MS);
  const fade = Math.max(0, 1 - t);
  const steps = Math.max(4, Math.round(path.distance / 0.38));
  for (let i = 1; i <= steps; i += 1) {
    const d = (i / steps) * path.distance;
    // 시점 바로 앞 잔상이 화면을 덮지 않도록 최소 거리를 둔다.
    if (d < 0.85) continue;
    const x = origin.x + path.dx * d;
    const z = origin.y + path.dy * d;
    const s = Math.max(0.018, (isWave ? 0.068 : 0.05) * fade);
    box(x, Math.max(0.12, heightAt(d)), z, s, s * (isWave ? 0.55 : 0.85), s, i % 3 === 0 ? WHITE_HOT : tint, true);
    if (isWave && i % 2 === 0) {
      box(x, 0.05, z, s * 2.0, 0.022, s * 2.0, tint, true);
    }
  }
  if (isWave) {
    const d = path.distance * (0.45 + 0.55 * t);
    const width = (strike.skillId === 'crescent_wave' ? 0.78 : 0.64) * (0.9 + 0.4 * t);
    arc(box, origin.x + path.dx * d, origin.y + path.dy * d, heightAt(d), yaw, Math.PI * 0.46,
      width, 14, Math.max(0.025, 0.12 * fade), Math.max(0.02, 0.08 * fade), tint);
  }
}

/** 부채꼴 베기·주변 회전·지점 폭발의 실제 피해 범위를 정확하게 표시한다. */
function drawAreaVfx(box: VfxBox, strike: Strike, now: number) {
  const aoe = strike.aoe;
  if (!aoe) return;
  const tint = strike.burst?.tint ?? strike.cue?.[1] ?? 0xffbc6b;
  const center = strike.burst?.center ?? strike.origin;

  if (now < strike.impactAt) {
    const t = Math.min(1, Math.max(0, (now - strike.start) / Math.max(1, strike.impactAt - strike.start)));
    if (aoe.shape === 'burst') {
      const r = (aoe.radius + bodyRadius) * (1.0 - 0.18 * t);
      ring(box, center.x, center.y, 0.08, r, 18, 0.05 + 0.03 * t, 0.04, tint);
    } else if (aoe.shape === 'around_self') {
      const r = aoe.radius + bodyRadius * 0.5;
      ring(box, strike.origin.x, strike.origin.y, 0.07, r * (0.55 + 0.45 * t), 16, 0.045, 0.03, tint);
    } else if (aoe.shape === 'cleave') {
      const yaw = Math.atan2(center.x - strike.origin.x, strike.origin.y - center.y);
      const r = (strike.range ?? 1) + 0.2;
      arc(box, strike.origin.x, strike.origin.y, 0.08, yaw, Math.PI / 4, r, 12, 0.045 + 0.02 * t, 0.03, tint);
    }
    return;
  }

  const elapsed = now - strike.impactAt;
  const span = Math.max(POST_IMPACT_MS, strike.ready - strike.impactAt);
  const t = Math.min(1, elapsed / span);
  const fade = Math.max(0, 1 - t);
  if (fade <= 0.02) return;

  if (aoe.shape === 'cleave') {
    const yaw = Math.atan2(center.x - strike.origin.x, strike.origin.y - center.y);
    const radius = (strike.range ?? 1) + 0.2;
    const sweepThick = Math.max(0.03, 0.16 * fade);
    // 실제 명중 부채꼴(±45°)을 2겹 휩쓸기 호로 표시.
    arc(box, strike.origin.x, strike.origin.y, 0.68, yaw, Math.PI / 4, radius * (0.85 + 0.22 * t), 16, sweepThick, 0.09 * fade, tint);
    arc(box, strike.origin.x, strike.origin.y, 0.12, yaw, Math.PI / 4, radius, 14, sweepThick * 0.7, 0.04, WHITE_HOT);
    return;
  }

  if (aoe.shape === 'around_self') {
    const maxR = aoe.radius + bodyRadius * 0.6;
    const r = maxR * (0.35 + 0.72 * (1 - fade * fade));
    const spinYaw = t * Math.PI * 2.5;
    ring(box, center.x, center.y, 0.08, maxR, 24, Math.max(0.015, 0.045 * fade), 0.03, tint);
    ring(box, center.x, center.y, 0.68, r, 24, Math.max(0.018, 0.058 * fade), Math.max(0.015, 0.042 * fade), WHITE_HOT);
    arc(box, center.x, center.y, 0.85, spinYaw, Math.PI * 0.35, r * 0.92, 12, 0.055 * fade, 0.048 * fade, tint);
    arc(box, center.x, center.y, 0.85, spinYaw + Math.PI, Math.PI * 0.35, r * 0.92, 12, 0.055 * fade, 0.048 * fade, tint);
    return;
  }

  if (aoe.shape === 'burst') {
    const maxR = aoe.radius + bodyRadius;
    const r = maxR * (0.3 + 0.75 * (1 - fade * fade));
    const thick = Math.max(0.03, 0.14 * fade);
    // 실제 폭발 반경 경계 링 + 퍼지는 충격파.
    ring(box, center.x, center.y, 0.09, maxR, 24, thick * 0.85, 0.05, tint);
    ring(box, center.x, center.y, 0.22 + t * 0.45, r, 20, thick, thick * 1.3, WHITE_HOT);
    if (strike.skillId === 'inferno_blast') {
      ring(box, center.x, center.y, 0.14, maxR * 0.58 * (0.6 + 0.5 * t), 16, thick * 1.1, 0.09 * fade, 0xffae35);
      pillar(box, center.x, center.y, 0.05, 2.4 * (0.4 + 0.6 * fade), 0.48 * fade, tint);
    } else if (strike.skillId === 'cinder_storm') {
      for (let i = 0; i < 10; i += 1) {
        const a = i * 0.628 + t * 2;
        const rr = maxR * (0.25 + (i % 4) * 0.2);
        const y = Math.max(0.15, 1.85 - t * (1.2 + (i % 3) * 0.35));
        box(center.x + Math.cos(a) * rr, y, center.y + Math.sin(a) * rr, 0.08 * fade, 0.26 * fade, 0.08 * fade, i % 2 ? tint : WHITE_HOT, true);
      }
    } else if (strike.skillId === 'acid_flask') {
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const rr = maxR * 0.62;
        pillar(box, center.x + Math.cos(a) * rr, center.y + Math.sin(a) * rr, 0.05, 0.72 * Math.sin(Math.PI * t), 0.12 * fade, tint);
      }
    } else {
      pillar(box, center.x, center.y, 0.05, 1.55 * fade, 0.28 * fade, tint);
    }
    return;
  }

  if (aoe.shape === 'visible_multi') {
    for (const hit of strike.hitEvents ?? []) {
      streak(box, strike.origin.x, 0.86, strike.origin.y, hit.pos.x, 0.82, hit.pos.y, 12, Math.max(0.018, 0.044 * fade), tint, 0.78);
    }
  }
}

/** 단일 근접·원거리 기술의 타격 형태와 명중 위치를 뚜렷하게 그린다. */
function drawTargetedSkillVfx(
  box: VfxBox,
  strike: Strike,
  now: number,
) {
  if (!strike.cue || strike.aoe) return;
  if (strike.dash && strike.skillId !== 'storm_flurry') return;
  const [action, tint] = strike.cue;
  const elapsed = now - strike.impactAt;
  if (elapsed < 0 || elapsed >= POST_IMPACT_MS) return;
  const t = Math.min(1, elapsed / POST_IMPACT_MS);
  const fade = Math.max(0, 1 - t);
  const hits = strike.hitEvents ?? [];

  // 자기 강화/방어 기술은 시전자 주변의 낮은 고리만 그려 시야를 가리지 않는다.
  if (action === 'guard' || action === 'barrier' || action === 'heal' || action === 'focus' || action === 'cry') {
    ring(box, strike.origin.x, strike.origin.y, 0.12 + t * 0.28, 0.55 + t * 0.45, 16, Math.max(0.02, 0.065 * fade), 0.04, tint);
    return;
  }

  // 원거리 단일 사격 빔/잔상.
  if (strike.path && (action === 'arrow' || action === 'dart' || action === 'bolt' || action === 'lance' || action === 'pierce' || action === 'throw' || action === 'hammer')) {
    const target = hits[0]?.pos ?? {
      x: strike.path.origin.x + strike.path.dx * Math.min(strike.path.distance, 4.5),
      y: strike.path.origin.y + strike.path.dy * Math.min(strike.path.distance, 4.5),
    };
    const thickness = action === 'lance' || action === 'pierce' ? 0.085 : 0.055;
    streak(box, strike.origin.x, 0.85, strike.origin.y, target.x, 0.82, target.y, 10, Math.max(0.015, thickness * fade), tint);
    if (action === 'hammer') {
      pillar(box, target.x, target.y, 0.05, 1.9 * fade, 0.24 * fade, tint);
    } else if (action === 'throw') {
      ring(box, target.x, target.y, 0.78, 0.45 + 0.55 * t, 12, Math.max(0.02, 0.085 * fade), 0.05, WHITE_HOT);
    }
  }

  for (const hit of hits) {
    const yaw = Math.atan2(hit.pos.x - strike.origin.x, strike.origin.y - hit.pos.y);
    if (strike.skillId === 'rapid_flurry' || strike.skillId === 'storm_flurry') {
      // 다단 연속베기: 타격 수만큼 시간차 교차 베기 궤적을 표시.
      const total = Math.max(hit.count, strike.skillId === 'storm_flurry' ? 4 : 3);
      for (let i = 0; i < total; i += 1) {
        const startMs = i * 52;
        if (elapsed < startMs || elapsed > startMs + 160) continue;
        const local = 1 - (elapsed - startMs) / 160;
        const tilt = i % 2 === 0 ? 0.68 : -0.68;
        slashLine(box, hit.pos.x, 0.8 + (i % 3 - 1) * 0.14, hit.pos.y, yaw, 0.92, tilt, Math.max(0.02, 0.08 * local), i === total - 1 ? WHITE_HOT : tint);
      }
    } else if (strike.skillId === 'holy_smite' || strike.skillId === 'radiant_strike') {
      pillar(box, hit.pos.x, hit.pos.y, 0.05, 1.85 * fade, 0.22 * fade, tint);
      impactRing(box, hit.pos.x, hit.pos.y, t, tint, 1.0);
    } else if (strike.skillId === 'heavy_draw' || strike.skillId === 'execute_strike') {
      slashLine(box, hit.pos.x, 0.85, hit.pos.y, yaw, 1.32, 0.62, Math.max(0.025, 0.115 * fade), tint);
      slashLine(box, hit.pos.x, 0.85, hit.pos.y, yaw, 1.12, -0.48, Math.max(0.02, 0.085 * fade), WHITE_HOT);
      impactRing(box, hit.pos.x, hit.pos.y, t, tint, 1.18);
    } else if (strike.skillId === 'viper_fang' || strike.skillId === 'shadow_ambush') {
      slashLine(box, hit.pos.x, 0.84, hit.pos.y, yaw, 0.95, 0.75, Math.max(0.02, 0.09 * fade), tint);
      slashLine(box, hit.pos.x, 0.84, hit.pos.y, yaw, 0.95, -0.75, Math.max(0.02, 0.09 * fade), WHITE_HOT);
    } else if (strike.skillId === 'shield_bash') {
      arc(box, strike.origin.x, strike.origin.y, 0.75, yaw, Math.PI * 0.26, 0.5 + 0.68 * t, 10, Math.max(0.02, 0.1 * fade), 0.16 * fade, tint);
      impactRing(box, hit.pos.x, hit.pos.y, t, tint, 0.9);
    } else {
      impactRing(box, hit.pos.x, hit.pos.y, t, tint, 0.92);
    }
  }
}

/** 확정된 기술의 예고·범위·관통·돌진·명중 연출을 월드 좌표에 그린다. */
export function drawSkillVfx(
  box: VfxBox,
  strike: Strike | undefined,
  now: number,
  mix: Mix,
  groundAt: (x: number, z: number) => number,
) {
  if (!strike || !strike.casting || now < strike.start || now >= strike.ready) return;
  if (strike.dash) {
    drawDashVfx(box, strike, now, mix);
  }
  if (strike.aoe?.shape === 'line_pierce') {
    drawLinePierceVfx(box, strike, now, groundAt);
  } else if (strike.aoe) {
    drawAreaVfx(box, strike, now);
  } else if (!strike.dash || strike.skillId === 'storm_flurry') {
    drawTargetedSkillVfx(box, strike, now);
  }
  // 돌진·관통·광역 기술도 실제 피해를 입은 각 적 위치에 명확한 적중 링을 남긴다.
  if (now >= strike.impactAt && now < strike.impactAt + POST_IMPACT_MS && (strike.dash || strike.aoe)) {
    const t = Math.min(1, (now - strike.impactAt) / POST_IMPACT_MS);
    const tint = strike.cue?.[1] ?? 0xfff0aa;
    for (const hit of strike.hitEvents ?? []) {
      impactRing(box, hit.pos.x, hit.pos.y, t, tint, hit.killed ? 1.25 : 0.95);
      if (strike.dash) {
        const yaw = Math.atan2(hit.pos.x - (strike.dash.from.x), (strike.dash.from.y) - hit.pos.y);
        slashLine(box, hit.pos.x, 0.85, hit.pos.y, yaw, strike.skillId === 'final_iaido' ? 1.4 : 1.05, 0.14, Math.max(0.025, 0.11 * (1 - t)), WHITE_HOT);
      }
    }
  }
}
