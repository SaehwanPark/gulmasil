import type { ScenarioDefinition } from '../content/schema.ts';

/** 기존 팩은 클래식 허용이 기본이며 모험은 명시적으로 허용한다. */
export function supportsMode(scenario: ScenarioDefinition | undefined, mode: 'classic' | 'adventure') {
  return !!scenario && (mode === 'classic' ? scenario.classic !== false : scenario.adventure === true);
}

const original = ['crypt_relic', 'deep_gauntlet', 'deep_campaign'];
const expanded = [...original, 'golden_abyss', 'forgotten_kingdom', 'seven_citadels'];

/** 이전 팩이 실제로 지원했던 모험만 승격한다. 최초 두 팩은 브라우저 규칙 1 전용이다. */
export function compatibleAdventurePack(from: string, to: string, id: string, rules: number) {
  if (id === 'bell_court' && rules < 19) return false;
  if (id === 'ledge_probe' && rules < 17) return false;
  if (from === to) return true;
  if (to === '1.1.6.3.6.1-probe.3' && from === '1.1.6.3.6.1-probe.2') {
    return id === 'ledge_probe' || id === 'adventure_probe' || id === 'mist_march' || expanded.includes(id);
  }
  if (from === '1.1.6.3.6.1-probe.1' && (to === '1.1.6.3.6.1-probe.2' || to === '1.1.6.3.6.1-probe.3')) {
    return id === 'adventure_probe' || id === 'mist_march' || expanded.includes(id);
  }
  if (to === '1.1.6.3.6.1' && from === '1.1.5.2.5.1') return expanded.includes(id);
  if (to !== '1.1.6.3.6.1' && to !== '1.1.5.2.5.1' && to !== '1.1.5.2.4.1') return false;
  if (from === '1.1.5.2.4.1') return expanded.includes(id);
  if (!original.includes(id)) return false;
  return from === '1.1.4.2.3.1' ||
    (rules === 1 && ['1.1.3.2.2.1', '1.1.4.2.2.1'].includes(from));
}
