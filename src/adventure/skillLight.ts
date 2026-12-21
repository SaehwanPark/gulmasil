/** 장식용 동작·색·기준 주파수(Hz). 대상, 피해 속성이나 판정 범위를 결정하지 않는다. */
const cues = {
  shield_bash: ['bash', 0x78dcff, 119],
  shield_throw: ['throw', 0x57deff, 645],
  iron_guard: ['guard', 0x65beff, 245],
  katana_deflect: ['guard', 0xdbeeff, 988],
  iaido_dash: ['stab', 0xe6f4ff, 880],
  sky_slash: ['pierce', 0x9de6ff, 1046],
  heavy_draw: ['chop', 0xffe49e, 260],
  rapid_flurry: ['sweep', 0xd8f0ff, 780],
  crescent_wave: ['pierce', 0x80dcff, 1120],
  mirror_stance: ['guard', 0xeef8ff, 1180],
  storm_flurry: ['spin', 0xb6e4ff, 920],
  sky_pierce: ['lance', 0xa8f0ff, 1240],
  final_iaido: ['stab', 0xfff1c4, 340],
  blade_tempest: ['spin', 0xcdefff, 490],
  sanctuary_aegis: ['guard', 0xffdf75, 523],
  arcane_barrier: ['barrier', 0x9687ff, 659],
  hunter_focus: ['focus', 0x78ffb6, 495],
  war_cry: ['cry', 0xff8742, 103],
  divine_renewal: ['heal', 0xfff799, 784],
  cleave_strike: ['sweep', 0xffbc6b, 290],
  whirlwind: ['spin', 0xffda9c, 380],
  execute_strike: ['chop', 0xff583c, 145],
  holy_smite: ['chop', 0xffdc52, 392],
  radiant_strike: ['sweep', 0xffff93, 587],
  judgment_hammer: ['hammer', 0xffcd39, 196],
  viper_fang: ['sweep', 0xaaff55, 688],
  shadow_ambush: ['stab', 0xc193ff, 330],
  poison_dart: ['dart', 0xafff44, 905],
  acid_flask: ['flask', 0x69eb49, 372],
  ember: ['bolt', 0xff983c, 330],
  firebolt: ['bolt', 0xff742a, 262],
  ember_lance: ['lance', 0xffae35, 466],
  cinder_storm: ['storm', 0xff6248, 155],
  flame_nova: ['nova', 0xff6425, 220],
  inferno_blast: ['blast', 0xff390f, 87],
  crippling_shot: ['arrow', 0xbcf569, 528],
  aimed_shot: ['arrow', 0xffe7a2, 740],
  piercing_shot: ['pierce', 0x82eaff, 988],
  multi_shot: ['volley', 0xedffa5, 831],
  suppressing_fire: ['arrow', 0xff9845, 310],
  deadeye_shot: ['pierce', 0xff6161, 1175],
} as const;

export type Cue = typeof cues[keyof typeof cues];

const byId = new Map<string, Cue>(Object.entries(cues));
/** 기술의 동작·색·기준 주파수(Hz)를 찾는다. 전용 연출이 없으면 undefined다. */
export function skillCue(id: string) {
  return byId.get(id);
}
