import { useEffect, useRef, useState } from 'react';
import { getItemSellPrice, itemPerformanceSignature, MAX_INVENTORY_SIZE, type ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from '../ui/ItemPresentation.tsx';
import type { connect, Hud } from './controller.ts';
import type { View } from './crypt.ts';

type Profile = NonNullable<View['meleeProfiles']>['current'];
const styles = { dagger: '단검', sword: '표준', heavy: '중량' };

function meleeSummary(profile: Profile) {
  const degrees = Math.round(profile.halfAngle * 360 / Math.PI);
  return `${styles[profile.style]} · 거리 ${profile.reach}칸 · 폭 ${degrees}° · 타격 ${profile.impactMs}ms · 주기 ${profile.cycleMs}ms`;
}

function Comparison({ view, item }: { view: View; item: ItemInstance }) {
  const profiles = view.meleeProfiles;
  const next = profiles?.candidates.find(entry => entry.itemId === item.id);
  return <>
    <ItemPresentation item={item} classId={view.classId}
      preview={view.equipmentPreviews.find(preview => preview.itemId === item.id)}/>
    {profiles && next && <div className="melee-comparison">
      {next.style === profiles.current.style ? '기본 근접 범위·시간 동일' : <>
        <div>현재 근접 · {meleeSummary(profiles.current)}</div>
        <b>교체 후 · {meleeSummary(next)}</b>
      </>}
    </div>}
  </>;
}

/** 보상은 필수 선택이다. 나머지 창은 닫은 뒤에도 사용자가 직접 시계를 재개한다. */
export function Pack({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);
  const { view } = hud;
  const [dropId, selectDrop] = useState('');
  const reward = view.pendingBossReward;
  const shop = view.shopHere;
  const encounter = view.encounterHere;
  const tier = view.pendingSkillChoices[0];
  const danger = view.visibleEnemies.length > 0;
  const full = view.inventory.length >= MAX_INVENTORY_SIZE;
  return <dialog ref={dialog} className="pack" aria-label={reward ? '보상 선택' : '가방과 성장'}
    onCancel={event => { event.preventDefault(); if (!reward) driver.command('Escape'); }}>
    <div className="pack-top">
      {reward && !hud.fixture && <button onClick={() => driver.save()}>모험 저장</button>}
      {!reward && <button onClick={() => driver.command('Escape')}>닫기 Esc</button>}
      <b>시간 정지 · {view.gold}G · Lv.{view.level}</b>
      <div role="status">{reward ? '보상 선택 · ' + hud.note : hud.note}</div>
    </div>
    {view.meleeProfiles && <p className="melee-comparison">
      기본 근접 · {meleeSummary(view.meleeProfiles.current)}<br/>
      <small>거리는 몸체 반경을 제외한 값입니다. 주기는 다음 공격을 시작할 때까지의 시간입니다.</small>
    </p>}
    {reward && full && <label>가방이 가득 찼습니다. 보상과 교환할 물건은 발밑에 놓입니다.
      <select value={dropId} onChange={event => selectDrop(event.target.value)}>
        <option value="">내려놓을 물건 선택</option>
        {view.inventory.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.name}</option>)}
      </select>
    </label>}
    {reward ? reward.choices.map(item => <article key={item.index}>
      <button disabled={full && !view.inventory.some(entry => entry.id === dropId)}
        onClick={() => driver.command(item.index, full ? dropId : undefined)}>{item.name}</button>
      {item.kind !== 'consumable' && [view.weapon, view.armor, ...view.inventory].some(owned =>
        owned && itemPerformanceSignature(owned) === itemPerformanceSignature(item)) &&
        <small>이미 보유한 장비와 같은 효과·옵션입니다.</small>}
      <Comparison view={view} item={item}/>
    </article>) : <>
      {encounter && <>
        <h2>{encounter.name}</h2>
        <p>{encounter.description} {encounter.riskHint}</p>
        {view.encounterChoicesHere.map(choice => <button key={choice.id}
          onClick={() => driver.field({ type: 'interact', choiceId: choice.id })}>{choice.label} 예약</button>)}
      </>}
      {shop && <>
        <h2>{shop.name}</h2>
        {danger && <p>적이 보이면 거래할 수 없습니다.</p>}
        {shop.stock.map(({ item, sold, price }) => <article key={item.id}>
          <b>{item.name}</b>
          <button disabled={danger || sold || full || view.gold < price}
            onClick={() => driver.manage({ type: 'buy_item', itemId: item.id })}>
            {sold ? '품절' : full ? '가방 가득 참' : '구매 ' + price + 'G'}
          </button>
          <Comparison view={view} item={item}/>
        </article>)}
      </>}
      {tier && <>
        <h2>Lv.{tier.level} 기술 학습</h2>
        {tier.choices.map(skill => <article key={skill.id}>
          <button onClick={() => driver.manage({ type: 'learn_skill', skillId: skill.id })}>{skill.name} 학습</button>
          {skill.description}
        </article>)}
      </>}
      <h2>가방 {view.inventory.length}/{MAX_INVENTORY_SIZE}</h2>
      <p>장착 중 · {view.weapon?.name ?? '맨손'} / {view.armor?.name ?? '갑옷 없음'}</p>
      {view.itemsHere.length > 0 && <button onClick={driver.pickup}>줍기 예약 · {view.itemsHere.map(i => i.name).join(', ')}</button>}
      {view.inventory.map(item => <article key={item.id}>
        <b>{item.name}</b>
        <button onClick={() => driver.field({ type: item.kind === 'consumable' ? 'use_item' : 'equip_item', itemId: item.id })}>
          {item.kind === 'consumable' ? '사용 예약' : '장착 예약'}
        </button>
        <button onClick={() => driver.field({ type: 'drop_item', itemId: item.id })}>버리기 예약</button>
        {shop && <button disabled={danger} onClick={() => driver.manage({ type: 'sell_item', itemId: item.id })}>
          판매 +{getItemSellPrice(item)}G</button>}
        <Comparison view={view} item={item}/>
      </article>)}
      <h2>기술 배치</h2>
      {!view.canSwapSkills && <p>적이 보이거나 기술이 회복 중이면 교체할 수 없습니다.</p>}
      {view.learnedSkills.map(skill => <article key={skill.id}>
        <b>{skill.name}</b> · {skill.description}
        <div>{Array.from({ length: Math.min(4, view.skills.length + 1) }, (_, slotIndex) =>
          <button key={slotIndex} disabled={!view.canSwapSkills || view.skills[slotIndex]?.id === skill.id}
            onClick={() => driver.manage({ type: 'equip_skill', skillId: skill.id, slotIndex })}>
            {slotIndex + 1} · {view.skills[slotIndex]?.name ?? '빈 슬롯'}
          </button>)}</div>
      </article>)}
    </>}
  </dialog>;
}
