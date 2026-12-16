import { useEffect, useState } from 'react';
import type { Loadout } from '../application/loadout.ts';
import type { connect, Hud } from './controller.ts';
import { combatKeys, inputCode, keyName } from './options.ts';

type Props = { hud: Hud; driver: ReturnType<typeof connect> };
type Binding = Loadout['bindings'][number];
const grades = { common: '', magic: '마법 ', rare: '희귀 ', unique: '고유 ' };

function inputName(hud: Hud, index: number) {
  const action = combatKeys[index];
  if (!action) return '';
  return (index === 0 ? '좌클릭 ' : index === 1 ? '우클릭 ' : '') + keyName(hud.settings, action);
}

function describe(hud: Hud, entry: Binding) {
  const { view } = hud;
  if (!entry) return { name: '미배정', status: keyName(hud.settings, 'KeyK') + ' 기술' };
  const id = entry === 'primary' ? view.basicSpell : entry.skillId;
  const skill = view.skills.find(s => s.id === id);
  const name = skill?.name ?? (view.combat.attackKind === 'ranged' ? '기본 사격' : id ? '기본 주문' : '기본 근접');
  if (!skill) return { name, status: id ? '장착 필요' : '누르면 반복' };
  const cost = [skill.manaCost && 'MP ' + skill.manaCost, skill.staminaCost && 'ST ' + skill.staminaCost].filter(Boolean).join(' ');
  const status = skill.cooldownRemaining ? '대기 ' + skill.cooldownRemaining + '틱'
    : !skill.usableNow ? cost + ' 부족' : cost || '비용 없음';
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
    <h2>입력 배정</h2>
    <p>기술을 고르고 아래 칸을 클릭하거나 표시된 키를 누르세요. 기본 공격만 누르는 동안 반복합니다.</p>
    <div className="choices">
      <button aria-pressed={choice === 'primary'} onClick={() => choose('primary')}>기본 공격</button>
      {view.skills.map(skill => <button key={skill.id} aria-pressed={skillId === skill.id}
        onClick={() => choose({ skillId: skill.id })}>{skill.name}</button>)}
      <button aria-pressed={!choice} onClick={() => choose(null)}>해제</button>
    </div>
    <div className="assign-grid">
      {view.bindings.map((entry, slot) => <button key={slot} disabled={missing}
        onClick={() => driver.manage({ type: 'bind_skill', slot, binding: choice })}>
        <b>{inputName(hud, slot)}</b>{describe(hud, entry).name}
        {entry === 'primary' && <small>기본</small>}
      </button>)}
    </div>
    {missing && <p>교체한 기술을 다시 선택하세요.</p>}
    <button onClick={() => { choose('primary'); driver.manage({ type: 'reset_bindings' }); }}>기본 배정 복원</button>
    {view.basicSpell && !view.skills.some(s => s.id === view.basicSpell) &&
      <p>기본 주문을 사용하려면 {view.learnedSkills.find(s => s.id === view.basicSpell)?.name}을 장착하세요.</p>}
  </div>;
}

export function Belt({ hud, driver }: Props) {
  const { view } = hud;
  const stock = view.inventory.filter(item => item.kind === 'consumable');
  const types = stock.filter((item, i) => stock.findIndex(other => other.defId === item.defId &&
    (other.rarity ?? 'common') === (item.rarity ?? 'common')) === i);
  return <>
    <h2>물약 벨트</h2>
    <p>가방 재고에서 한 칸에 한 병씩 씁니다. 같은 종류·등급의 예비 재고는 첫 칸에만 합산합니다.</p>
    <div className="belt-grid">{view.belt.map((entry, slot) => {
      const current = types.find(i => i.defId === entry?.defId && (i.rarity ?? 'common') === entry.rarity);
      return <label key={slot}>{slot + 1} · {entry ? entry.itemId ? entry.count + '병' : '소진' : '미배정'}
        <select aria-label={slot + 1 + '번 물약'} value={current?.id ?? (entry ? 'empty' : '')}
          onChange={event => driver.manage({ type: 'assign_belt', slot, itemId: event.target.value || null })}>
          <option value="">배정 해제</option>
          {!current && entry && <option value="empty" disabled>{grades[entry.rarity]}{entry.name}</option>}
          {types.map(item => <option key={item.id} value={item.id}>{grades[item.rarity ?? 'common']}{item.name}</option>)}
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
      <kbd>{inputName(hud, slot)}</kbd><span>{name}</span><small>{hud.failedSlot === slot ? '실패 · ' : ''}{status}</small>
    </button>;
  });
  return <div className="quickbar">
    <div role="group" aria-label="물약">{view.belt.map((entry, slot) =>
      <button key={slot} className="quick" data-empty={!entry} onClick={() => driver.command('Digit' + (slot + 1))}>
        <kbd>{slot + 1}</kbd><span>{entry ? grades[entry.rarity] + entry.name : '미배정'}</span>
        <small>{entry ? entry.itemId ? entry.count + '병' : '소진' : keyName(hud.settings, 'KeyI') + ' 가방'}</small>
      </button>)}</div>
    <div role="group" aria-label="마우스 기술">{skills.slice(0, 2)}</div>
    <div role="group" aria-label="단축 기술">{skills.slice(2)}</div>
  </div>;
}
