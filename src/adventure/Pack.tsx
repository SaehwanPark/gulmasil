import { label as localText, tr } from '../i18n/presentation.ts';
import { Belt, Bindings } from './QuickBar.tsx';
import { keyName } from './options.ts';
import { lockReason } from './guidance.ts';
import { MarchMap } from './MarchMap.tsx';
import { useEffect, useRef, useState } from 'react';
import { getReforgeShardValue, getItemSellPrice, itemPerformanceSignature, MAX_INVENTORY_SIZE, type ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from '../ui/ItemPresentation.tsx';
import type { connect, Hud } from './controller.ts';
import type { View } from './crypt.ts';

export function Encounter({ view, reserve, onChoice }: {
  view: View; reserve: boolean; onChoice: (choiceId: string) => void;
}) {
  const encounter = view.encounterHere;
  if (!encounter) return null;
  const full = !view.unlimitedInventory && view.inventory.length >= MAX_INVENTORY_SIZE;
  const choices = view.encounterChoicesHere.map(choice => ({
    ...choice,
    disabled: choice.unavailable || (full && !!choice.slots) || choice.hpCost >= view.player.hp || choice.staminaCost > view.player.stamina,
  }));
  const first = choices.find(choice => !choice.disabled);
  return <>
    {reserve ? <h2>{localText(encounter.name)}</h2> : <b>{localText(encounter.name)} {tr('· Tab 선택 · Enter 실행 · Esc 취소')}</b>}
    <p>{localText(encounter.description)} {localText(encounter.riskHint)} {localText(encounter.rewardCategory && ' · ' + encounter.rewardCategory)}</p>
    {choices.map(choice => <button key={choice.id} disabled={choice.disabled} autoFocus={!reserve && choice === first}
      onClick={() => onChoice(choice.id)}>
      {localText(choice.label)}{choice.hpCost > 0 && ' · HP −' + choice.hpCost}{choice.staminaCost > 0 && ' · ST −' + choice.staminaCost}
      {full && choice.slots ? ' ' + tr('· 가방 가득 참') : choice.unavailable ? ' ' + tr('· 보스 처치 완료') : reserve && ' ' + tr('예약')}</button>)}
  </>;
}

type Profile = NonNullable<View['meleeProfiles']>['current'];
const styles = { dagger: tr('단검'), sword: tr('표준'), heavy: tr('중량') };

function meleeSummary(profile: Profile) {
  const degrees = Math.round(profile.halfAngle * 360 / Math.PI);
  return tr('{0} · 거리 {1}칸 · 폭 {2}° · 타격 {3}ms · 주기 {4}ms', styles[profile.style], profile.reach, degrees, profile.impactMs, profile.cycleMs);
}

export function Comparison({ view, item }: { view: View; item: ItemInstance }) {
  const profiles = view.meleeProfiles;
  const next = profiles?.candidates.find(entry => entry.itemId === item.id);
  return <>
    {item.buoyant && <p>{tr('부유 · 푸른 턱 직행 및 가시 회피 · 일반 장비는 양옆 계단 이용')}</p>}
    {view.armor?.buoyant && item.kind === 'armor' && !item.buoyant && <p>{tr('교체하면 부유 길을 잃습니다. 양옆 계단을 이용하세요.')}</p>}
    <ItemPresentation item={item} classId={view.classId}
      preview={view.equipmentPreviews.find(preview => preview.itemId === item.id)}/>
    {profiles && next && <div className="melee-comparison">
      {next.style === profiles.current.style ? tr('기본 근접 범위·시간 동일') : <>
        <div>{tr('현재 근접 ·')} {localText(meleeSummary(profiles.current))}</div>
        <b>{tr('교체 후 ·')} {localText(meleeSummary(next))}</b>
      </>}
    </div>}
  </>;
}

function Connections({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { view, pin } = hud;
  return <details className="connections">
    <summary>{tr('지역 연결도 · 방문')} {tr('{0}곳', view.routes.length)}{!view.isHub && ' ' + tr('· 미니맵 목표 선택')}</summary>
    <p>{tr('↔ 왕복　→ 편도　✓ 방문')}　{!view.isHub && tr('현재 지역의 관문을 선택해 안내를 켜거나 끕니다.')}</p>
    {[...view.routes].sort((a, b) => Number(b.current) - Number(a.current)).map(region =>
      <div className="branch" key={region.name}>
        <b aria-current={region.current ? 'location' : undefined}>
          {region.current && tr('현재 ·') + ' '}{localText(region.name)}{region.cleared && ' ' + tr('· 인장 획득')}
        </b>
        <div>
          {!region.links.length && tr('확인한 관문 없음')}
          {region.links.map(link => {
            const portal = region.current && view.visiblePortals.find(p => p.id === link.id);
            const locked = portal && lockReason(view, portal);
            const label = link.visitedName ? '✓ ' + link.visitedName : link.label;
            return <div key={link.id}>
              {link.bidirectional ? '↔ ' : '→ '}
              {portal && !view.isHub && !locked
                ? <button aria-pressed={pin === link.id} onClick={() => driver.markPortal(link.id)}>
                  {localText(label)}{pin === link.id && ' ' + tr('· 안내 중')}
                </button>
                : localText(label)}
              {localText(locked && ' · ' + locked)}
            </div>;
          })}
        </div>
      </div>)}
  </details>;
}

function Routes({ view, driver }: { view: View; driver: ReturnType<typeof connect> }) {
  const [confirm, select] = useState('');
  const { x, y } = view.player.pos;
  return <>
    <h2>{localText(view.zoneName)} {tr('· 관문')} {tr('{0}곳', view.visiblePortals.length)}</h2>
    <p>{tr('현재 위치')} {x}, {y} · {view.isHub ? tr('거점 어디서나 이동 가능') : tr('관문 위에서 이동 가능')}
      {view.enhancedFinalChallenge && ' ' + tr('· 최종 도전 강화됨')}</p>
    {view.visiblePortals.map(portal => {
      const here = view.portalHere?.id === portal.id;
      const reason = lockReason(view, portal) || (!here && !view.isHub ? tr('관문까지 이동하세요') : '');
      const warning = !portal.bidirectional && confirm === portal.id;
      return <article key={portal.id}>
        <b>{localText(portal.label)}</b> · {here ? tr('발밑') : portal.pos.x + ', ' + portal.pos.y}
        {portal.stage && ' · ' + tr('{0}단계', portal.stage)}
        {portal.conquered ? ' ' + tr('· 정복 완료') : view.visitedNodeIds.includes(portal.targetNodeId) && ' ' + tr('· 방문함')}
        <div>{[portal.themeHint, portal.riskHint, portal.rewardHint].filter(Boolean).map(localText).join(' · ')}</div>
        {warning && <p role="alert">{localText(portal.oneWayWarning) ?? tr('이 관문은 일방통행입니다.')}</p>}
        <button disabled={!!reason} onClick={() => portal.bidirectional || warning ? driver.travel(portal) : select(portal.id)}>
          {reason || (warning ? tr('편도 이동 확정') : portal.bidirectional ? tr('이동 예약') : tr('편도 경로 확인'))}
        </button>
        {warning && <button onClick={() => select('')}>{tr('취소')}</button>}
      </article>;
    })}
  </>;
}

function SkillWindow({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { view } = hud;
  const tier = view.pendingSkillChoices[0];
  const locked = view.skillLock;
  return <>
    <Bindings hud={hud} driver={driver}/>
    {locked && <p role="status">{localText(locked)}</p>}
    {tier && <>
      <h2>Lv.{tier.level} {tr('기술 학습')}</h2>
      {tier.choices.map(skill => <article key={skill.id}>
        <button disabled={Boolean(locked)} onClick={() => driver.manage({ type: 'learn_skill', skillId: skill.id })}>{tr('{0} 학습', skill.name)}</button>
        {localText(skill.description)} · MP {skill.manaCost} · ST {skill.staminaCost} {tr('· 재사용')} {tr('{0}틱', skill.cooldown)}
      </article>)}
    </>}
    <h2>{tr('습득한 기술 · 장착')}</h2>
    <p>{tr('재사용 대기 중인 기술은 다른 칸으로 옮기거나 교체할 수 없습니다.')}</p>
    {view.learnedSkills.map(skill => <article key={skill.id}>
      <b>{localText(skill.name)}</b> · {localText(skill.description)} · MP {skill.manaCost} · ST {skill.staminaCost} {tr('· 재사용')} {tr('{0}틱', skill.cooldown)}
      {skill.cooldownRemaining > 0 && <b> {tr('· 대기')} {tr('{0}틱', skill.cooldownRemaining)}</b>}
      <div>{Array.from({ length: Math.min(4, view.skills.length + 1) }, (_, slotIndex) =>
        <button key={slotIndex} disabled={Boolean(locked || skill.cooldownRemaining || view.skills[slotIndex]?.cooldownRemaining) || view.skills[slotIndex]?.id === skill.id}
          onClick={() => driver.manage({ type: 'equip_skill', skillId: skill.id, slotIndex })}>
          {slotIndex + 1} · {localText(view.skills[slotIndex]?.name) ?? tr('빈 슬롯')}
        </button>)}</div>
    </article>)}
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
  const [salvage, selectSalvage] = useState('');
  const forge = view.forgeHere;
  const reward = view.pendingBossReward;
  const shop = view.shopHere;
  const encounter = view.encounterHere;
  const skills = hud.packOpen === 'KeyK';
  const danger = view.visibleEnemies.length > 0;
  if (view.lootChoice) return <dialog ref={dialog} className="pack" aria-label={tr('가방이 가득 찼습니다')}
    onCancel={event => { event.preventDefault(); driver.loot(); }}>
    <div className="pack-top">
      <b>{tr('가방이 가득 찼습니다 · 시간 정지')}</b>
      <button onClick={() => driver.loot()}>{tr('획득 포기 Esc')}</button>
    </div>
    <h2>{localText(view.lootChoice.name)}</h2>
    <Comparison view={view} item={view.lootChoice}/>
    <p>{tr('교환할 물건을 고르면 발밑에 내려놓습니다.')}</p>
    {view.inventory.map((item, index) => <article key={item.id}>
      <button onClick={() => driver.loot(item.id)}>{index + 1}. {localText(item.name)} {tr('내려놓고 획득')}</button>
      <Comparison view={view} item={item}/>
    </article>)}
  </dialog>;
  const full = !view.unlimitedInventory && view.inventory.length >= MAX_INVENTORY_SIZE;
  return <dialog ref={dialog} className="pack" aria-label={reward ? tr('보상 선택') : skills ? tr('기술') : tr('가방')}
    onCancel={event => { event.preventDefault(); if (!reward) driver.command('Escape'); }}>
    <div className="pack-top">
      {reward && !hud.fixture && <button onClick={() => driver.save()}>{tr('모험 저장')}</button>}
      {!reward && <button onClick={() => driver.command(skills ? 'KeyI' : 'KeyK')}>
        {skills ? keyName(hud.settings, 'KeyI') + ' ' + tr('가방') : keyName(hud.settings, 'KeyK') + ' ' + tr('기술')}
      </button>}
      {!reward && <button onClick={() => driver.command('Escape')}>{tr('닫기 Esc')}</button>}
      <b>{tr('시간 정지 ·')} {view.gold}G · Lv.{view.level}{view.reforgeShards !== null && ' ' + tr('· 재련 조각') + ' ' + view.reforgeShards}</b>
      <div role="status">{reward ? tr('보상 선택 ·') + ' ' + hud.note : hud.note}</div>
    </div>
    {!skills && view.meleeProfiles && <p className="melee-comparison">
      {tr('기본 근접 ·')} {localText(meleeSummary(view.meleeProfiles.current))}<br/>
      <small>{tr('거리는 몸체 반경을 제외한 값입니다. 주기는 다음 공격을 시작할 때까지의 시간입니다.')}</small>
    </p>}
    {reward?.shardAlternative && <button onClick={() => driver.manage({ type: 'claim_boss_reward_shards' })}>
      {tr('장비 대신 재련 조각')} {reward.shardAlternative}{tr('개 받기')}
    </button>}
    {reward && full && <label>{tr('가방이 가득 찼습니다. 보상과 교환할 물건은 발밑에 놓입니다.')}
      <select value={dropId} onChange={event => selectDrop(event.target.value)}>
        <option value="">{tr('내려놓을 물건 선택')}</option>
        {view.inventory.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {localText(item.name)}</option>)}
      </select>
    </label>}
    {reward ? reward.choices.map(item => <article key={item.index}>
      <button disabled={full && !view.inventory.some(entry => entry.id === dropId)}
        onClick={() => driver.command(item.index, full ? dropId : undefined)}>{localText(item.name)}</button>
      {item.kind !== 'consumable' && [view.weapon, view.armor, ...view.inventory].some(owned =>
        owned && itemPerformanceSignature(owned) === itemPerformanceSignature(item)) &&
        <small>{tr('이미 보유한 장비와 같은 효과·옵션입니다.')}</small>}
      <Comparison view={view} item={item}/>
    </article>) : skills ? <SkillWindow hud={hud} driver={driver}/> : <>
      {forge && <>
        <h2>{tr('대장간 · 남은 제작 {0}회', forge.remainingUses)}</h2>
        {forge.remainingUses > 0 && forge.offers.map(({ tier, cost, choices }) => <div key={tier}>
          <h3>{{ magic: tr('마법'), rare: tr('희귀'), unique: tr('고유') }[tier]} {tr('· 조각 {0}개', cost)}</h3>
          {choices.map(item => <article key={item.id}>
            <button disabled={danger || full || (view.reforgeShards ?? 0) < cost}
              onClick={() => driver.manage({ type: 'craft_forge_item', forgeId: forge.id, tier, itemId: item.id })}>
              {localText(item.name)} · {danger ? tr('적 발견') : full ? tr('가방 가득 참') : (view.reforgeShards ?? 0) < cost ? tr('조각 부족') : tr('제작')}
            </button>
            <Comparison view={view} item={item}/>
          </article>)}
        </div>)}
      </>}
      {shop && <>
        <h2>{localText(shop.name)}</h2>
        {danger && <p>{tr('적이 보이면 거래할 수 없습니다.')}</p>}
        {shop.stock.map(({ item, sold, price }) => <article key={item.id}>
          <b>{localText(item.name)}</b>
          <button disabled={danger || sold || full || view.gold < price}
            onClick={() => driver.manage({ type: 'buy_item', itemId: item.id })}>
            {sold ? tr('품절') : full ? tr('가방 가득 참') : tr('구매') + ' ' + price + 'G'}
          </button>
          <Comparison view={view} item={item}/>
        </article>)}
      </>}
      {view.currentNodeId && <Connections hud={hud} driver={driver}/>}
      <MarchMap view={view}/>
      {view.campaign?.returns.map(r => <button key={r.id} onClick={() => driver.revisit(r.id)}>
        {localText(r.name)} {tr('· 안전 이동 예약')}
      </button>)}
      {view.currentNodeId && <Routes view={view} driver={driver}/>}
      {encounter && <Encounter view={view} reserve onChoice={choiceId => driver.field({ type: 'interact', choiceId })}/>}
      <Belt hud={hud} driver={driver}/>
      <h2>{tr('가방')} {view.inventory.length}/{view.unlimitedInventory ? tr('무제한') : MAX_INVENTORY_SIZE}</h2>
      <p>{tr('장착 중 ·')} {localText(view.weapon?.name) ?? tr('맨손')} / {localText(view.armor?.name) ?? tr('갑옷 없음')}</p>
      {view.itemsHere.length > 0 && <button onClick={driver.pickup}>{tr('줍기 예약 ·')} {view.itemsHere.map(i => localText(i.name)).join(', ')}</button>}
      {view.inventory.map(item => <article key={item.id}>
        <b>{localText(item.name)}</b>
        <button onClick={() => driver.field({ type: item.kind === 'consumable' ? 'use_item' : 'equip_item', itemId: item.id })}>
          {item.kind === 'consumable' ? tr('사용 예약') : tr('장착 예약')}
        </button>
        <button onClick={() => driver.field({ type: 'drop_item', itemId: item.id })}>{tr('버리기 예약')}</button>
        {view.reforgeShards !== null && item.kind !== 'consumable' && <button onClick={() => {
          if (salvage !== item.id) return selectSalvage(item.id);
          selectSalvage('');
          driver.manage({ type: 'salvage_item', itemId: item.id });
        }}>{salvage === item.id ? tr('분해 확인') : tr('분해')} · +{getReforgeShardValue(item)}{tr('조각')}</button>}
        {shop && <button disabled={danger} onClick={() => driver.manage({ type: 'sell_item', itemId: item.id })}>
          {tr('판매 +')}{getItemSellPrice(item)}G</button>}
        <Comparison view={view} item={item}/>
      </article>)}
    </>}
  </dialog>;
}
