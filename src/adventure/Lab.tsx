import { tr, label as localText } from '../i18n/presentation.ts';
import { useState } from 'react';
import { channels, labMix, type Mix } from './feel.ts';
import type { connect, Hud } from './controller.ts';

const labels = { stop: tr('정지'), recoil: tr('반동'), shake: tr('시점'), sparks: tr('파편'), sound: tr('소리'), flinch: tr('피격'), flash: tr('섬광') };

export function Lab({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const [mix, set] = useState<Mix>(() => labMix(hud.settings.reduced));
  function change(next: Mix) {
    set(next);
    driver.setMix(next);
  }
  return <div className="feel-lab">
    <b>Combat Feel Lab · {hud.view.seed} · {hud.timeMs} ms</b>
    <div>{['warrior', 'rogue', 'paladin', 'ranger', 'pyromancer'].map((hero, index) =>
      <a href={`?mode=adventure&lab=1&hero=${hero}`} key={hero}>{[tr('검'), tr('단검'), tr('둔기'), tr('활'), tr('마법')][index]}</a>)}</div>
    <label>{tr('강도')} <select value={mix.level} onChange={e => change({ ...mix, level: Number(e.target.value) })}>
      <option value="0.35">{tr('최소')}</option><option value="1">{tr('중간')}</option>
      <option value="1.35">{tr('높음')}</option><option value="2.5">{tr('극단')}</option>
    </select></label>
    {channels.map(key => <label key={key}><input type="checkbox" checked={!mix.off.includes(key)}
      onChange={e => change({ ...mix, off: e.target.checked ? mix.off.filter(k => k !== key) : [...mix.off, key] })}/>
      {localText(labels[key])}</label>)}
    <div><button onClick={() => driver.replay(false)}>{tr('재현')}</button>
      <button onClick={() => driver.replay(true)}>{tr('명중 +55ms')}</button> {localText(hud.note)}</div>
  </div>;
}
