import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useState } from 'react';
import type { Loadout } from '../application/loadout.ts';
import type { connect, Hud } from './controller.ts';
import { combatKeys, inputCode, keyName } from './options.ts';

type Props = { hud: Hud; driver: ReturnType<typeof connect> };
type Binding = Loadout['bindings'][number];
const grades = { common: '', magic: tr('마법') + ' ', rare: tr('희귀') + ' ', unique: tr('고유') + ' ' };

/** 전투 입력 칸의 실제 키 이름에 왼쪽·오른쪽 버튼 표시를 덧붙인다. */
function inputName(hud: Hud, index: number) {
  const action = combatKeys[index];
  if (!action) return '';
  return (index === 0 ? tr('좌클릭') + ' ' : index === 1 ? tr('우클릭') + ' ' : '') + keyName(hud.settings, action);
}

/** 배정과 현재 기술 정보를 바탕으로 비용·대기·장착 필요 상태를 요약한다. */
function describe(hud: Hud, entry: Binding) {
  const { view } = hud;
  if (!entry) return { name: tr('미배정'), status: keyName(hud.settings, 'KeyK') + ' ' + tr('기술') };
  const id = entry === 'primary' ? view.basicSpell : entry.skillId;
  const skill = view.skills.find(/** 직업 기본 주문과 개별 배정 모두 실제 장착 기술에서 찾는다. */ s => s.id === id);
  const name = skill?.name ?? (view.combat.attackKind === 'ranged' ? tr('기본 사격') : id ? tr('기본 주문') : tr('기본 근접'));
  if (!skill) return { name, status: id ? tr('장착 필요') : tr('누르면 반복') };
  const cost = [skill.manaCost && 'MP ' + skill.manaCost, skill.staminaCost && 'ST ' + skill.staminaCost].filter(Boolean).join(' ');
  const status = skill.cooldownRemaining ? tr('대기') + ' ' + tr('{0}틱', skill.cooldownRemaining)
    : !skill.usableNow ? cost + ' ' + tr('부족') : cost || tr('비용 없음');
  return { name, status };
}

/** 배정은 장착과 분리한다. 같은 기술을 여러 입력으로 써도 이름과 사용 가능 상태는 한 곳에서 읽는다. */
export function Bindings({ hud, driver }: Props) {
  const { view } = hud;
  const [choice, choose] = useState<Binding>('primary');
  const skillId = choice && choice !== 'primary' ? choice.skillId : undefined;
  const missing = Boolean(skillId && !view.skills.some(
    /** 선택한 기술이 교체되면 다른 칸에 배정하기 전에 다시 선택하도록 한다. */
    s => s.id === skillId));
  useEffect(/** 배정 창에서만 현재 선택과 키 설정에 맞는 키보드 입력을 구독한다. */ () => {
    /** 키 반복과 브라우저 조합 키를 건너뛰고 유효한 입력에 현재 선택을 배정한다. */
    function bind(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || missing) return;
      const slot = combatKeys.findIndex(
        /** 사용자가 정한 물리 키를 전투 칸 번호로 해석한다. */
        code => code === inputCode(hud.settings, event.code));
      if (slot < 0) return;
      event.preventDefault();
      driver.manage({ type: 'bind_skill', slot, binding: choice });
    }
    window.addEventListener('keydown', bind);
    return /** 창을 떠나거나 선택이 바뀌면 이전 키 처리기를 제거한다. */ () => window.removeEventListener('keydown', bind);
  }, [driver, choice, hud.settings, missing]);
  return <div className="bindings">
    <h2>{tr('입력 배정')}</h2>
    <p>{tr('기술을 고르고 아래 칸을 클릭하거나 표시된 키를 누르세요. 기본 공격만 누르는 동안 반복합니다.')}</p>
    <div className="choices">
      <button aria-pressed={choice === 'primary'} onClick={
        /** 기본 공격을 다음 입력에 배정할 대상으로 고른다. */
        () => choose('primary')}>{tr('기본 공격')}</button>
      {view.skills.map(
        /** 현재 장착 기술을 선택 버튼으로 보여 준다. */
        skill => <button key={skill.id} aria-pressed={skillId === skill.id}
          onClick={
            /** 장착 순서가 바뀌어도 유지할 기술 ID를 선택한다. */
            () => choose({ skillId: skill.id })}>{localText(skill.name)}</button>)}
      <button aria-pressed={!choice} onClick={/** 다음 칸을 비우는 해제 동작을 선택한다. */ () => choose(null)}>{tr('해제')}</button>
    </div>
    <div className="assign-grid">
      {view.bindings.map(
        /** 입력별 현재 배정과 새 선택을 적용할 수 있는지 표시한다. */
        (entry, slot) => <button key={slot} disabled={missing}
          onClick={
            /** 선택 중인 기술 또는 해제 요청을 해당 입력 칸에 적용한다. */
            () => driver.manage({ type: 'bind_skill', slot, binding: choice })}>
        <b>{inputName(hud, slot)}</b>{localText(describe(hud, entry).name)}
        {entry === 'primary' && <small>{tr('기본')}</small>}
      </button>)}
    </div>
    {missing && <p>{tr('교체한 기술을 다시 선택하세요.')}</p>}
    <button onClick={
      /** 선택을 기본 공격으로 되돌리고 기본 키 배정을 복원한다. */
      () => { choose('primary'); driver.manage({ type: 'reset_bindings' }); }}>{tr('기본 배정 복원')}</button>
    {view.basicSpell && !view.skills.some(/** 장착 목록에 기본 주문이 빠져 있으면 안내한다. */ s => s.id === view.basicSpell) &&
      <p>{tr('기본 주문을 사용하려면 {0}을 장착하세요.', view.learnedSkills.find(
        /** 습득한 기술에서 장착해야 할 기본 주문 이름을 찾는다. */
        s => s.id === view.basicSpell)?.name)}</p>}
  </div>;
}

/** 가방의 소모품을 종류와 등급별로 묶어 물약 칸의 배정·해제를 제공한다. */
export function Belt({ hud, driver }: Props) {
  const { view } = hud;
  const stock = view.inventory.filter(/** 물약 칸에는 소모품만 지정할 수 있다. */ item => item.kind === 'consumable');
  const types = stock.filter(
    /** 같은 정의와 희귀도마다 첫 개체 하나로 선택지를 만든다. */
    (item, i) => stock.findIndex(
      /** 희귀도가 없는 소모품은 일반 등급으로 비교한다. */
      other => other.defId === item.defId &&
        (other.rarity ?? 'common') === (item.rarity ?? 'common')) === i);
  return <>
    <h2>{tr('물약 벨트')}</h2>
    <p>{tr('가방 재고에서 한 칸에 한 병씩 씁니다. 같은 종류·등급의 예비 재고는 첫 칸에만 합산합니다.')}</p>
    <div className="belt-grid">{view.belt.map(/** 각 물약 칸의 현재 종류와 남은 수량을 표시한다. */ (entry, slot) => {
      const current = types.find(
        /** 현재 배정과 같은 종류·등급의 대표 물품을 찾는다. */
        i => i.defId === entry?.defId && (i.rarity ?? 'common') === entry.rarity);
      return <label key={slot}>{slot + 1} · {entry ? entry.itemId ? tr('{0}병', entry.count) : tr('소진') : tr('미배정')}
        <select aria-label={tr('{0}번 물약', slot + 1)} value={current?.id ?? (entry ? 'empty' : '')}
          onChange={
            /** 선택한 물품 ID를 보내고 빈 선택은 수동 해제로 전달한다. */
            event => driver.manage({ type: 'assign_belt', slot, itemId: event.target.value || null })}>
          <option value="">{tr('배정 해제')}</option>
          {!current && entry && <option value="empty" disabled>{localText(grades[entry.rarity])}{localText(entry.name)}</option>}
          {types.map(
            /** 같은 이름이라도 희귀도를 구별할 선택지를 만든다. */
            item => <option key={item.id} value={item.id}>{localText(grades[item.rarity ?? 'common'])}{localText(item.name)}</option>)}
        </select>
      </label>;
    })}</div>
  </>;
}

/** 전투 입력과 물약 칸에 현재 비용·수량·사용 실패 상태를 표시한다. */
export function QuickBar({ hud, driver }: Props) {
  const { view } = hud;
  const skills = view.bindings.map(/** 각 전투 칸의 키와 현재 기술 상태를 버튼에 반영한다. */ (entry, slot) => {
    const { name, status } = describe(hud, entry);
    return <button className="quick" key={slot} data-empty={!entry} data-failed={hud.failedSlot === slot}
      onClick={/** 물리 키의 유지 없이 누른 칸을 한 번 활성화한다. */ () => driver.activate(slot)}>
      <kbd>{inputName(hud, slot)}</kbd><span>{localText(name)}</span><small>{hud.failedSlot === slot ? tr('실패 ·') + ' ' : ''}{localText(status)}</small>
    </button>;
  });
  return <div className="quickbar">
    <div role="group" aria-label={tr('물약')}>{view.belt.map(
      /** 물약 종류와 수량에 맞춰 빈칸과 사용 가능한 칸을 구분한다. */
      (entry, slot) =>
        <button key={slot} className="quick" data-empty={!entry} onClick={
          /** 보이는 물약 칸을 1부터 세는 숫자 키 명령으로 전환한다. */
          () => driver.command('Digit' + (slot + 1))}>
        <kbd>{slot + 1}</kbd><span>{entry ? grades[entry.rarity] + localText(entry.name) : tr('미배정')}</span>
        <small>{entry ? entry.itemId ? tr('{0}병', entry.count) : tr('소진') : keyName(hud.settings, 'KeyI') + ' ' + tr('가방')}</small>
      </button>)}</div>
    <div role="group" aria-label={tr('마우스 기술')}>{skills.slice(0, 2)}</div>
    <div role="group" aria-label={tr('단축 기술')}>{skills.slice(2)}</div>
  </div>;
}
