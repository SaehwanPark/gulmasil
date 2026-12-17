import { tr, label as localText } from '../i18n/presentation.ts';
import { useState } from 'react';
import { channels, labMix, type Mix } from './feel.ts';
import type { connect, Hud } from './controller.ts';

const labels = { stop: tr('정지'), recoil: tr('반동'), shake: tr('시점'), sparks: tr('파편'), sound: tr('소리'), flinch: tr('피격'), flash: tr('섬광') };

/** 전투 연출 비교 장면의 강도·채널과 반복 재생을 제어한다. */
export function Lab({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const [mix, set] = useState<Mix>(
    /** 동작 감소 설정을 기준으로 실험용 효과 조합을 초기화한다. */
    () => labMix(hud.settings.reduced));
  /** 실험 UI와 장면에 같은 연출 설정을 즉시 적용한다. */
  function change(next: Mix) {
    set(next);
    driver.setMix(next);
  }
  return <div className="feel-lab">
    <b>Combat Feel Lab · {hud.view.seed} · {hud.timeMs} ms</b>
    <div>{['warrior', 'rogue', 'paladin', 'ranger', 'pyromancer'].map(
      /** 각 대표 무기의 직업으로 실험실을 다시 여는 링크를 만든다. */
      (hero, index) =>
        <a href={`?mode=adventure&lab=1&hero=${hero}`} key={hero}>{[tr('검'), tr('단검'), tr('둔기'), tr('활'), tr('마법')][index]}</a>)}</div>
    <label>{tr('강도')} <select value={mix.level} onChange={
      /** 선택한 수치를 연출 배율로 적용한다. */
      e => change({ ...mix, level: Number(e.target.value) })}>
      <option value="0.35">{tr('최소')}</option><option value="1">{tr('중간')}</option>
      <option value="1.35">{tr('높음')}</option><option value="2.5">{tr('극단')}</option>
    </select></label>
    {channels.map(
      /** 각 효과 채널의 활성 여부를 개별 체크박스로 표시한다. */
      key => <label key={key}><input type="checkbox" checked={!mix.off.includes(key)}
        onChange={
          /** 선택한 채널만 비활성 목록에서 추가하거나 제거한다. */
          e => change({ ...mix, off: e.target.checked ? mix.off.filter(
            /** 다시 켠 채널의 차단 기록을 삭제한다. */
            k => k !== key) : [...mix.off, key] })}/>
      {localText(labels[key])}</label>)}
    <div><button onClick={/** 전투 연출 비교 입력을 처음부터 재생한다. */ () => driver.replay(false)}>{tr('재현')}</button>
      <button onClick={
        /** 명중 55ms 뒤의 장면에서 멈추도록 재현한다. */
        () => driver.replay(true)}>{tr('명중 +55ms')}</button> {localText(hud.note)}</div>
  </div>;
}
