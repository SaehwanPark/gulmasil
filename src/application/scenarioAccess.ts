import { practiceStage } from '../content/stroll.ts';
import type { ScenarioDefinition } from '../content/schema.ts';

/** 기존 팩은 클래식 허용이 기본이며 모험은 명시적으로 허용한다. */
export function supportsMode(scenario: ScenarioDefinition | undefined, mode: 'classic' | 'adventure') {
  return !!scenario && (mode === 'classic' ? scenario.classic !== false : scenario.adventure === true);
}

const original = ['crypt_relic', 'deep_gauntlet', 'deep_campaign'];
const expanded = [...original, 'golden_abyss', 'forgotten_kingdom', 'seven_citadels'];

/** 이전 팩이 실제로 지원했던 모험만 승격한다. 최초 두 팩은 브라우저 규칙 1 전용이다. */
export function compatibleAdventurePack(from: string, to: string, id: string, rules: number): boolean {
  if ((practiceStage(id) || id === 'hell_stroll' || id === 'stroll_depths' || id === 'stroll_route' || id === 'broken_gate' || id === 'ash_market') && rules < 20) return false;
  if ((id === 'bell_court' || id === 'pulse_probe') && rules < 19 || id === 'ledge_probe' && rules < 17) return false;
  if (to === '1.1.6.3.6.1-stroll.1') {
    if (practiceStage(id) || id === 'hell_stroll') return from === to && rules >= 21;
    if (from !== to) return (expanded.includes(id) || id === 'mist_march') &&
      compatibleAdventurePack(from, '1.1.6.3.6.1', id, rules);
  }
  if (from === to) return true;
  const probes = Array.from({ length: 10 },
    /** 과거 실험 팩의 발표 순서를 비교하도록 1부터 10까지의 버전 문자열을 만든다. */
    (_, index) => '1.1.6.3.6.1-probe.' + (index + 1));
  const prior = probes.indexOf(from);
  if (prior >= 0 && probes.indexOf(to) > prior) {
    return prior >= 8 && id === 'hell_stroll' || prior >= 7 && id === 'stroll_depths' || prior >= 6 && id === 'stroll_route' || prior >= 5 && (id === 'broken_gate' || id === 'ash_market') ||
      prior >= 3 && id === 'pulse_probe' || prior >= 2 && id === 'bell_court' || prior >= 1 && id === 'ledge_probe' ||
      id === 'adventure_probe' || id === 'mist_march' || expanded.includes(id);
  }
  if (to === '1.1.6.3.6.1' && from === '1.1.5.2.5.1') return expanded.includes(id);
  if (to !== '1.1.6.3.6.1' && to !== '1.1.5.2.5.1' && to !== '1.1.5.2.4.1') return false;
  if (from === '1.1.5.2.4.1') return expanded.includes(id);
  if (!original.includes(id)) return false;
  return from === '1.1.4.2.3.1' ||
    (rules === 1 && ['1.1.3.2.2.1', '1.1.4.2.2.1'].includes(from));
}
