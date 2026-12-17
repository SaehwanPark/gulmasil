import type { PlayerObservation } from '../src/application/session.ts';

/** CLI와 MCP의 장비 기호를 보존하면서 공개 좌표를 같은 순서로 투영한다. */
export function renderPlayerAsciiMap(
  obs: PlayerObservation,
  equipmentGlyph: '!' | '/',
): string {
  const lines: string[] = [];
  for (let y = 0; y < obs.mapHeight; y += 1) {
    let rowStr = '';
    for (let x = 0; x < obs.mapWidth; x += 1) {
      if (obs.player.pos.x === x && obs.player.pos.y === y) {
        rowStr += '@';
        continue;
      }
      const enemy = obs.visibleEnemies.find(
        /** 현재 칸의 공개된 적을 바닥 물품보다 먼저 표시한다. */
        (e) => e.pos.x === x && e.pos.y === y,
      );
      if (enemy) {
        rowStr += 'g';
        continue;
      }
      const item = obs.visibleGroundItems.find(
        /** 플레이어와 적이 없는 칸에서 알려진 첫 물품을 찾는다. */
        (g) => g.pos.x === x && g.pos.y === y,
      );
      if (item) {
        rowStr += item.item.kind === 'consumable' ? '!' : equipmentGlyph;
        continue;
      }
      const tile = obs.tiles[y]?.[x];
      if (tile === 'unknown') {
        rowStr += ' ';
      } else if (tile === 'wall') {
        rowStr += '#';
      } else if (tile === 'stairs_exit' || tile === 'stairs_down') {
        rowStr += '>';
      } else if (tile === 'stairs_up') {
        rowStr += '<';
      } else {
        rowStr += obs.visible[y]?.[x] ? '.' : ',';
      }
    }
    lines.push(rowStr);
  }
  return lines.join('\n');
}
