import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useState } from 'react';
import type { Loadout } from '../application/loadout.ts';
import type { connect, Hud } from './controller.ts';
import { combatKeys, inputCode, keyName } from './options.ts';

type Props = { hud: Hud; driver: ReturnType<typeof connect> };
type Binding = Loadout['bindings'][number];
const grades = { common: '', magic: tr('마법') + ' ', rare: tr('희귀') + ' ', unique: tr('고유') + ' ' };

function inputName(hud: Hud, index: number) {
  const action = combatKeys[index];
  if (!action) return '';
  return (index === 0 ? tr('좌클릭') + ' ' : index === 1 ? tr('우클릭') + ' ' : '') + keyName(hud.settings, action);
}

function describe(hud: Hud, entry: Binding) {
  const { view } = hud;
  if (!entry) return { name: tr('미배정'), status: keyName(hud.settings, 'KeyK') + ' ' + tr('기술') };
  const id = entry === 'primary' ? view.basicSpell : entry.skillId;
  const skill = view.skills.find(s => s.id === id);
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
  const missing = Boolean(skillId && !view.skills.some(s => s.id === skillId));
  useEffect(() => {
    function bind(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || missing) return;
      const slot = combatKeys.findIndex(code => code === inputCode(hud.settings, event.code));
      if (slot < 0) return;
      event.preventDefault();
      driver.manage({ type: 'bind_skill', slot, binding: choice });
    }
    window.addEventListener('keydown', bind);
    return () => window.removeEventListener('keydown', bind);
  }, [driver, choice, hud.settings, missing]);
  return <div className="bindings">
    <h2>{tr('입력 배정')}</h2>
    <p>{tr('기술을 고르고 아래 칸을 클릭하거나 표시된 키를 누르세요. 기본 공격만 누르는 동안 반복합니다.')}</p>
    <div className="choices">
      <button aria-pressed={choice === 'primary'} onClick={() => choose('primary')}>{tr('기본 공격')}</button>
      {view.skills.map(skill => <button key={skill.id} aria-pressed={skillId === skill.id}
        onClick={() => choose({ skillId: skill.id })}>{localText(skill.name)}</button>)}
      <button aria-pressed={!choice} onClick={() => choose(null)}>{tr('해제')}</button>
    </div>
    <div className="assign-grid">
      {view.bindings.map((entry, slot) => <button key={slot} disabled={missing}
        onClick={() => driver.manage({ type: 'bind_skill', slot, binding: choice })}>
        <b>{inputName(hud, slot)}</b>{localText(describe(hud, entry).name)}
        {entry === 'primary' && <small>{tr('기본')}</small>}
      </button>)}
    </div>
    {missing && <p>{tr('교체한 기술을 다시 선택하세요.')}</p>}
    <button onClick={() => { choose('primary'); driver.manage({ type: 'reset_bindings' }); }}>{tr('기본 배정 복원')}</button>
    {view.basicSpell && !view.skills.some(s => s.id === view.basicSpell) &&
      <p>{tr('기본 주문을 사용하려면 {0}을 장착하세요.', view.learnedSkills.find(s => s.id === view.basicSpell)?.name)}</p>}
  </div>;
}

export function Belt({ hud, driver }: Props) {
  const { view } = hud;
  const stock = view.inventory.filter(item => item.kind === 'consumable');
  const types = stock.filter((item, i) => stock.findIndex(other => other.defId === item.defId &&
    (other.rarity ?? 'common') === (item.rarity ?? 'common')) === i);
  return <>
    <h2>{tr('물약 벨트')}</h2>
    <p>{tr('가방 재고에서 한 칸에 한 병씩 씁니다. 같은 종류·등급의 예비 재고는 첫 칸에만 합산합니다.')}</p>
    <div className="belt-grid">{view.belt.map((entry, slot) => {
      const current = types.find(i => i.defId === entry?.defId && (i.rarity ?? 'common') === entry.rarity);
      return <label key={slot}>{slot + 1} · {entry ? entry.itemId ? tr('{0}병', entry.count) : tr('소진') : tr('미배정')}
        <select aria-label={tr('{0}번 물약', slot + 1)} value={current?.id ?? (entry ? 'empty' : '')}
          onChange={event => driver.manage({ type: 'assign_belt', slot, itemId: event.target.value || null })}>
          <option value="">{tr('배정 해제')}</option>
          {!current && entry && <option value="empty" disabled>{localText(grades[entry.rarity])}{localText(entry.name)}</option>}
          {types.map(item => <option key={item.id} value={item.id}>{localText(grades[item.rarity ?? 'common'])}{localText(item.name)}</option>)}
        </select>
      </label>;
    })}</div>
  </>;
}

export function QuickBar({ hud, driver }: Props) {
  const { view } = hud;
  const skills = view.bindings.map((entry, slot) => {
    const { name, status } = describe(hud, entry);
    return <button className="quick" key={slot} data-empty={!entry} data-failed={hud.failedSlot === slot}
      onClick={() => driver.activate(slot)}>
      <kbd>{inputName(hud, slot)}</kbd><span>{localText(name)}</span><small>{hud.failedSlot === slot ? tr('실패 ·') + ' ' : ''}{localText(status)}</small>
    </button>;
  });
  return <div className="quickbar">
    <div role="group" aria-label={tr('물약')}>{view.belt.map((entry, slot) =>
      <button key={slot} className="quick" data-empty={!entry} onClick={() => driver.command('Digit' + (slot + 1))}>
        <kbd>{slot + 1}</kbd><span>{entry ? grades[entry.rarity] + localText(entry.name) : tr('미배정')}</span>
        <small>{entry ? entry.itemId ? tr('{0}병', entry.count) : tr('소진') : keyName(hud.settings, 'KeyI') + ' ' + tr('가방')}</small>
      </button>)}</div>
    <div role="group" aria-label={tr('마우스 기술')}>{skills.slice(0, 2)}</div>
    <div role="group" aria-label={tr('단축 기술')}>{skills.slice(2)}</div>
  </div>;
}
