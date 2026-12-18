import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef, useState } from 'react';
import { actions, defaults, labels, rebind, type Options } from './options.ts';

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const ranges = [
  ['sensitivity', tr('마우스 감도'), 0.25, 3, 0.25], ['fov', tr('수직 시야각'), 55, 95, 1], ['volume', tr('음량'), 0, 1, 0.05],
] as const;

/** 현재 전장에서 쓰는 조작과 연출 옵션만 편집하고 적용을 누르기 전까지 초안을 유지한다. */
export function Settings({ initial, apply, jump, sneak, fieldSigns, directional }: { directional: boolean; fieldSigns: boolean; jump: boolean; sneak: boolean; initial: Options; apply: (value: Options) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [settings, change] = useState(initial);
  useEffect(/** 외부에서 적용한 설정이 바뀌면 편집 초안도 맞춘다. */ () => { change(initial); }, [initial]);
  const hidden = [
    [!fieldSigns, labels.KeyM, initial.keys.KeyM, settings.keys.KeyM],
    [!jump, tr('점프'), initial.jump, settings.jump],
    [!sneak, tr('잠행'), initial.sneak, settings.sneak],
  ] as const;
  return <>
    <button onClick={
      /** 도움말과 설정을 모달로 열어 배경 입력을 막는다. */
      () => ref.current?.showModal()}>{tr('도움말·설정')}</button>
    <dialog className="pack options" aria-label={tr('도움말·설정')} ref={ref} onClose={
      /** 창을 닫으면 적용하지 않은 편집을 버린다. */
      () => change(initial)}>
      <div className="pack-top">
        <button onClick={
          /** 편집값을 세션에 반영한 다음 창을 닫는다. */
          () => { apply(settings); ref.current?.close(); }}>{tr('적용')}</button>
        <button onClick={/** 적용 콜백을 부르지 않고 취소한다. */ () => ref.current?.close()}>{tr('취소')}</button>
        <b>{tr('시간 정지 · 도움말과 설정')}</b>
        {hidden.map(/** 다른 원정에서만 쓰는 키의 초안 변경도 적용·취소 버튼과 함께 알린다. */
          ([absent, label, from, to]) => absent && from !== to && <span key={label} role="status">
            {tr('다른 모험의 {0} 키 변경 · {1} → {2}', label, from.replace(/^Key/, ''), to.replace(/^Key/, ''))}
          </span>)}
      </div>
      <h2>{tr('탐험')}</h2>
      <p>{tr('시나리오 목표를 달성한 뒤 출구로 탈출하세요. 지도에서 흰 점은 아이템, 보라색은 조우, 금색은 상점입니다. 방향키로 둘러보거나 화면을 클릭해 마우스를 잠급니다. Esc로 잠금을 풀면 시간이 멈춥니다.')}</p>
      <p>{tr('상태창은 장비와 강화 효과를 합산한 직업 주 공격력과 방어력을 표시합니다. 미니맵의 노란 표시는 시선, 청록색 꺾쇠는 다음 이동 방향입니다. 탐색은 아직 살피지 않은 곳 근처로 안내합니다. 가방의 지역 연결도에서 현재 지역의 관문을 선택하거나 다시 눌러 해제하세요. 지역을 옮기면 선택이 풀립니다.')}</p>
      {fieldSigns && <p>{tr('미니맵 가장자리의 흰 문은 이 전장에 들어온 방향을 가리킵니다. 벽이나 적이 가로막을 수 있습니다. 큰 전장 지도에서 발견한 칸을 누르면 분홍 깃발로 표시합니다. 화면 밖의 목적지는 분홍 꺾쇠로 표시합니다. 채운 점은 직접 본 적, 붉은 점에 흰 테두리는 추격, 빈 원은 마지막 목격 위치입니다. 정지 화면에서 전장 지도를 열면 입구와 청록색 발자취를 볼 수 있습니다. 희귀 장비가 보일 때 열면 착용 효과도 비교합니다.')}</p>}
      {directional && <p>{tr('적의 눈과 몸이 향한 쪽에서 오래 보이면 의심 → 경계 → 고도 경계 → 추격으로 바뀝니다. 정면 가까이에서는 곧바로 들킵니다. 엄폐하고 소리를 줄여 마지막으로 본 곳을 수색하는 적을 따돌리세요.')}</p>}
      <p>{tr('새 모험에서는 물건 위를 지나가면 자동으로 줍습니다. 직업에 맞는 무기와 방어구는 주 공격력이나 방어력이 오르면 자동 장착합니다. 정지 화면에서 가방을 12칸으로 제한하면 가방이 찼을 때 교환할 물건을 고르거나 Esc로 획득을 포기할 수 있습니다.')}</p>
      <p>{tr('장기 캠페인에서는 가방에서 여분 장비를 분해하고 모루에서 조각으로 장비를 제작합니다. 조사하면 장치가 바로 작동합니다. 선택지가 여럿이면 Tab으로 고르고 Enter로 실행합니다. 마름모는 관문입니다. 양방향은 바로 이동하고 편도는 경고를 확인합니다. 성채 거점에서는 어디서든 고를 수 있습니다. 주황색은 잠긴 관문, 금색 마름모는 정복한 성채입니다. 성채 난이도는 처음 들어갈 때 보유 인장 수에 따라 정해집니다. 군주 네 명을 처치하면 마왕의 성이 열립니다.')}</p>
      <p>{tr('가방에서 1~4에 물약을 배정하고 기술창에서 좌우 클릭과 단축 기술을 배정합니다. 마우스를 잠그면 기본 공격만 누르는 동안 반복합니다. 휠은 반복을 멈춥니다. 지점 조준 중 다시 같은 입력이나 좌우 클릭으로 확정합니다. 다중 사격은 표시된 대상을 확인한 뒤 확정하세요. 조준 중 Tab으로 지도를 열고 방향키로 이동한 뒤 Enter로 확정합니다. Esc로 조준이나 예약을 취소합니다.')} {jump ? tr('점프와 정지 키는 아래에서 따로 지정합니다.') : tr('Space로 정지·재개합니다.')} {tr('자동 탐색은 적이나 피해를 감지하면 멈춥니다.')}</p>
      {sneak && <p>{tr('잠행 키를 누른 채 이동하면 지상 속도가 45%로 줄고 발소리가 작아집니다. 가까이 다가가거나 오래 보이면 들킵니다. 적이 경계하면 엄폐하세요. 소리를 조사하는 적은 소리가 난 자리로 갑니다. 추격을 떨치려면 시야를 끊고 조용히 벗어나세요.')} {jump ? tr('점프와 공격이 은폐를 풉니다. 계속 누르면 착지 0.3초 뒤, 공격 효과 0.6초 뒤에 다시 숨습니다.') : tr('공격이 은폐를 풉니다. 계속 누르면 공격 효과 0.6초 뒤에 다시 숨습니다.')}</p>}
      <div className="option-grid">
        {ranges.map(
          /** 항목별 허용 범위와 간격에 맞는 조절기를 만든다. */
          ([key, label, min, max, step]) => <label key={key}>{localText(label)} {settings[key]}
          <input aria-label={localText(label)} type="range" min={min} max={max} step={step} value={settings[key]}
              onChange={
                /** 조절기에서 읽은 숫자만 해당 설정에 반영한다. */
                event => change({ ...settings, [key]: event.target.valueAsNumber })}/></label>)}
        {([['reduced', tr('동작 감소')], ['shake', tr('타격 흔들림')], ['bob', tr('걷기 시점 상하 이동')],
          ['flash', tr('명중 섬광')], ['particles', tr('타격 입자')]] as const).map(
            /** 독립적인 연출 옵션을 확인란으로 표시한다. */
            ([key, text]) =>
            <label key={key}>{localText(text)}<input type="checkbox" checked={settings[key]} disabled={key !== 'reduced' && settings.reduced}
              onChange={
                /** 다른 연출 설정은 유지하고 현재 항목만 켜거나 끈다. */
                event => change({ ...settings, [key]: event.target.checked })}/></label>)}
      </div>
      <h2>{tr('조작 키')}</h2>
      <p>{tr('같은 키를 고르면 두 동작의 키를 맞바꿉니다. 점프나 잠행 키를 가져오면 해당 동작은 기본 키로 돌아갑니다. 휴식 키는 조준 중 적 선택에 사용합니다.')}</p>
      <div className="option-grid">{actions.filter(
        /** 큰 지도를 지원하는 경우에만 지도 키를 노출한다. */
        action => fieldSigns || action !== 'KeyM').map(
        /** 현재 물리 키를 보여 주는 행동별 선택기를 만든다. */
        action => <label key={action}>{localText(labels[action])}
        <select aria-label={localText(labels[action])} value={settings.keys[action]} onChange={
          /** 중복 배정이면 이전 키와 맞바꾼 결과를 초안에 쓴다. */
          event => change(rebind(settings, action, event.target.value))}>
          {letters.map(
            /** 표시하는 알파벳에 대응하는 브라우저 키 코드를 옵션 값으로 쓴다. */
            letter => <option key={letter} value={'Key' + letter}>{localText(letter)}</option>)}
        </select>
      </label>)}</div>
      {jump && <label>{tr('점프')}
        <select aria-label={tr('점프')} value={settings.jump} onChange={
          /** 점프에 사용할 물리 키만 임시 변경한다. */
          event => change({ ...settings, jump: event.target.value })}>
          <option value="Space">Space</option>
          {letters.map(
            /** 잠행과 일반 행동이 쓰는 글자는 점프에 중복 배정하지 않는다. */
            letter => <option key={letter} disabled={settings.sneak === 'Key' + letter || Object.values(settings.keys).includes('Key' + letter)}
            value={'Key' + letter}>{localText(letter)}</option>)}
        </select>
      </label>}
      {sneak && <label>{tr('잠행')}
        <select aria-label={tr('잠행')} value={settings.sneak} onChange={
          /** 잠행을 유지할 키 선택을 초안에 반영한다. */
          event => change({ ...settings, sneak: event.target.value })}>
          <option value="Shift">Shift</option>
          {letters.map(
            /** 점프나 일반 행동에 이미 지정한 글자는 선택을 막는다. */
            letter => <option key={letter} disabled={settings.jump === 'Key' + letter || Object.values(settings.keys).includes('Key' + letter)}
            value={'Key' + letter}>{localText(letter)}</option>)}
        </select>
      </label>}
      <button onClick={
        /** 현재 시스템의 동작 감소 선호를 반영해 초안만 초기화한다. */
        () => change(defaults(matchMedia('(prefers-reduced-motion: reduce)').matches))}>{tr('초기값 복원')}</button>
    </dialog>
  </>;
}
