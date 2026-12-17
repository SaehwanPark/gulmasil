import { tr, label as localText } from '../i18n/presentation.ts';
import { groundWaypoint } from '../application/ground.ts';
import { cell } from '../application/motion.ts';
import { Warning } from './ThreatHud.tsx';
import { keyName } from './options.ts';
import type { connect, Hud } from './controller.ts';
import { threatened } from './threats.ts';
import { sameCoord } from '../engine/types.ts';

export function Casting({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { preview, view, tactical, paused } = hud;
  if (!preview) return null;
  const { center, skill } = preview;
  const point = center ? `(${Math.round(center.x)}, ${Math.round(center.y)})` : '';
  // 중심을 끝 칸에 두어도 장비로 늘어난 바깥 경계까지 같은 배율로 보여 준다.
  const radius = Math.max(5, skill.range + (skill.aoe?.shape === 'burst' ? skill.aoe.radius : 0));
  const { x: px, y: py } = view.player.pos;
  const left = Math.max(0, px - radius);
  const columns = Math.min(view.tiles[0]?.length ?? 0, px + radius + 1) - left;
  const rows = Math.min(view.tiles.length, py + radius + 1) - Math.max(0, py - radius);
  return <>
    {tactical && <div className="tactical" style={{ width: `min(94vw, ${54 * columns / rows}vh, 58vh)`, gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {view.tiles.map((row, y) => row.map((tile, x) => {
        const distance = Math.max(Math.abs(x - px), Math.abs(y - py));
        if (distance > radius) return null;
        const disabled = tile === 'unknown' || distance > Math.max(5, skill.range) || skill.target === 'self';
        const pos = { x, y };
        const player = sameCoord(view.player.pos, pos);
        const target = view.visibleEnemies.some(e => sameCoord(cell(e.pos), pos));
        const level = view.ground?.[y]?.[x]?.level;
        const stair = view.visiblePortals.find(p => sameCoord(p.pos, pos));
        const adjacent = distance === 1 && tile !== 'unknown' && tile !== 'wall';
        const blocked = adjacent && !groundWaypoint(view.tiles, view.ground, view.player.pos, pos, 0, view.armor?.buoyant);
        const mark = !view.campaign || level === undefined ? '' : stair ? '⇄' : blocked ? '×'
          : level > (view.ground?.[py]?.[px]?.level ?? 0) ? '↑' : level < (view.ground?.[py]?.[px]?.level ?? 0) ? '↓' : '';
        const covered = preview.tiles.some(t => sameCoord(t, pos));
        return <button key={x} aria-label={tr('지도 {0}, {1}', x, y)} disabled={disabled} tabIndex={-1}
          className={tile === 'wall' ? 'wall' : tile === 'unknown' ? 'unknown' : [covered ? 'covered' : '', threatened(view, pos) ? 'danger' : ''].join(' ')}
          aria-pressed={Boolean(center && sameCoord(center, pos))}
          onClick={() => driver.selectTile(pos)}>{localText(player ? '▲' : target ? '◆' : mark)}</button>;
      }))}
    </div>}
    <footer className="casting">
      <Warning {...hud}/>
      {view.campaign && tactical && <small>{tr('⇄ 관문 · ↑ 높은 곳 · ↓ 낮은 곳 · × 인접 통과 불가')}</small>}
      <p>{tr('조준 중 ·')} {localText(skill.name)} · MP {skill.manaCost} · ST {skill.staminaCost} · {localText(point)}　{localText(preview.error) ||
        tr('{0}칸 · 보이는 적 {1}명{2}', preview.tiles.length, preview.targets.length, preview.uncertain ? ' ' + tr('· 미확인 구역') : '')}</p>
      <button onClick={() => driver.command('Tab')}>{tactical ? tr('시점') : tr('전술 지도')} Tab</button>
      {skill.target !== 'self' && <button onClick={() => driver.command('KeyR')}>{tr('적 선택')} {keyName(hud.settings, 'KeyR')}</button>}
      <button disabled={Boolean(preview.error)} onClick={() => driver.command('Enter')}>{paused ? tr('예약') : tr('확정')} Enter</button>
      <button onClick={() => driver.command('Escape')}>{tr('취소 Esc')}</button>
      <button onClick={() => driver.command('KeyP')}>{paused ? tr('재개') : tr('정지')} {keyName(hud.settings, 'KeyP')}</button>
    </footer>
  </>;
}
