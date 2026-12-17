import type { EnemyDefinition } from './schema.ts';
import type { Form } from '../engine/stature.ts';

/** 교체 순서가 앞줄과 뒷줄을 정한다. 전장은 같은 명단을 연습과 전편에서 공유한다. */
export const patrols = {
  den: [['wild_hound', 'hound'], ['goblin_archer', 'bow']],
  hive: [['sky_wasp', 'wasp']],
  summit: [['sky_winged', 'winged']],
  valley: [['iron_beetle', 'beetle'], ['sky_wasp', 'wasp']],
  court: [['crypt_weaver', 'weaver'], ['sky_winged', 'winged']],
  gallery: [['iron_beetle', 'beetle'], ['sky_wasp', 'wasp']],
} as const satisfies Record<string, readonly [string, Form | 'bow'][]>;
export type Patrol = keyof typeof patrols;

/** 사수는 실제 사거리와 위력이 필요하며 특수 행동은 해당 체형의 일반 근접 적만 쓴다. */
export function validPatrol(post: Patrol, enemies: ReadonlyMap<string, EnemyDefinition>) {
  return patrols[post].every(([id, form]) => {
    const def = enemies.get(id);
    return def && !def.isBoss && (form === 'bow'
      ? def.role === 'ranged' && def.rangedRange > 0 && def.rangedDamage > 0 && !def.adventureForm
      : def.role === 'melee' && !def.rangedRange && def.adventureForm === form);
  });
}
