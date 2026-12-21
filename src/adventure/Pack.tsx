import { label as localText, tr } from '../i18n/presentation.ts';
import { Belt, Bindings } from './QuickBar.tsx';
import { keyName } from './options.ts';
import { lockReason } from './guidance.ts';
import { MarchMap } from './MarchMap.tsx';
import { useEffect, useRef, useState } from 'react';
import { encounterCostError, getReforgeShardValue, getItemSellPrice, itemPerformanceSignature, MAX_INVENTORY_SIZE, type ItemInstance } from '../engine/index.ts';
import { ItemPresentation } from '../ui/ItemPresentation.tsx';
import type { connect, Hud } from './controller.ts';
import type { View } from './crypt.ts';

/** 발밑 조우의 비용과 선택 조건을 표시하고 즉시 선택과 예약을 구분한다. 조우가 없으면 표시하지 않는다. */
export function Encounter({ view, reserve, onChoice }: {
  view: View; reserve: boolean; onChoice: (choiceId: string) => void;
}) {
  const encounter = view.encounterHere;
  if (!encounter) return null;
  const full = !view.unlimitedInventory && view.inventory.length >= MAX_INVENTORY_SIZE;
  const choices = view.encounterChoicesHere.map(
    /** 소지 한도와 지불 후 생존 여부, 스태미나와 진행 조건을 반영해 버튼을 비활성화한다. */
    choice => ({
      ...choice,
      disabled: choice.unavailable || (full && !!choice.slots) || Boolean(encounterCostError(view.player, choice)),
    }));
  const first = choices.find(/** 현장 선택 창에서 포커스를 받을 첫 실행 가능 항목을 찾는다. */ choice => !choice.disabled);
  return <>
    {reserve ? <h2>{localText(encounter.name)}</h2> : <b>{localText(encounter.name)} {tr('· Tab 선택 · Enter 실행 · Esc 취소')}</b>}
    <p>{localText(encounter.description)} {localText(encounter.riskHint)} {localText(encounter.rewardCategory && ' · ' + encounter.rewardCategory)}</p>
    {choices.map(
      /** 선택지의 비용·거절 사유와 예약 여부를 표시한다. */
      choice => <button key={choice.id} disabled={choice.disabled} autoFocus={!reserve && choice === first}
      onClick={/** 클릭한 선택의 ID만 상위 처리기에 넘긴다. */ () => onChoice(choice.id)}>
      {localText(choice.label)}{choice.hpCost > 0 && ' · HP −' + choice.hpCost}{choice.staminaCost > 0 && ' · ST −' + choice.staminaCost}
      {full && choice.slots ? ' ' + tr('· 가방 가득 참') : choice.unavailable ? ' ' + tr('· 보스 처치 완료') : reserve && ' ' + tr('예약')}</button>)}
  </>;
}

type Profile = NonNullable<View['meleeProfiles']>['current'];
const styles = { dagger: tr('단검'), katana: tr('카타나'), sword: tr('표준'), heavy: tr('중량') };

/** 근접 공격의 반각을 전체 각도로 바꾸고 칸 단위 거리와 밀리초 단위 준비·반복 시간을 표시한다. */
function meleeSummary(profile: Profile) {
  const degrees = Math.round(profile.halfAngle * 360 / Math.PI);
  return tr('{0} · 거리 {1}칸 · 폭 {2}° · 타격 {3}ms · 주기 {4}ms', styles[profile.style], profile.reach, degrees, profile.impactMs, profile.cycleMs);
}

/** 교체 미리보기와 무기의 근접 차이, 부력 장비 교체로 잃을 이동 능력을 함께 안내한다. */
export function Comparison({ view, item }: { view: View; item: ItemInstance }) {
  const profiles = view.meleeProfiles;
  const next = profiles?.candidates.find(
    /** 같은 종류의 다른 무기와 혼동하지 않도록 개체 ID로 근접 정보를 찾는다. */
    entry => entry.itemId === item.id);
  return <>
    {item.buoyant && <p>{tr('부유 · 푸른 턱 직행 및 가시 회피 · 일반 장비는 양옆 계단 이용')}</p>}
    {view.armor?.buoyant && item.kind === 'armor' && !item.buoyant && <p>{tr('교체하면 부유 길을 잃습니다. 양옆 계단을 이용하세요.')}</p>}
    <ItemPresentation item={item} classId={view.classId}
      preview={view.equipmentPreviews.find(
        /** 이미 공개된 장비 비교 결과를 해당 물품에 연결한다. */
        preview => preview.itemId === item.id)}/>
    {profiles && next && <div className="melee-comparison">
      {next.style === profiles.current.style ? tr('기본 근접 범위·시간 동일') : <>
        <div>{tr('현재 근접 ·')} {localText(meleeSummary(profiles.current))}</div>
        <b>{tr('교체 후 ·')} {localText(meleeSummary(next))}</b>
      </>}
    </div>}
  </>;
}

/** 방문한 지역의 알려진 연결을 보여 주고 현재 지역에서는 관문 안내를 고정할 수 있게 한다. */
function Connections({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { view, pin } = hud;
  return <details className="connections">
    <summary>{tr('지역 연결도 · 방문')} {tr('{0}곳', view.routes.length)}{!view.isHub && ' ' + tr('· 미니맵 목표 선택')}</summary>
    <p>{tr('↔ 왕복　→ 편도　✓ 방문')}　{!view.isHub && tr('현재 지역의 관문을 선택해 안내를 켜거나 끕니다.')}</p>
    {[...view.routes].sort(
      /** 방문 순서 중 현재 지역을 맨 앞에 둔다. */
      (a, b) => Number(b.current) - Number(a.current)).map(
      /** 각 지역의 현재 위치와 공략 상태를 표시한다. */
      region =>
        <div className="branch" key={region.name}>
        <b aria-current={region.current ? 'location' : undefined}>
          {region.current && tr('현재 ·') + ' '}{localText(region.name)}{region.cleared && ' ' + tr('· 인장 획득')}
        </b>
        <div>
          {!region.links.length && tr('확인한 관문 없음')}
          {region.links.map(/** 방문한 목적지 이름과 현재 관문에서 공개한 정보를 합쳐 연결을 그린다. */ link => {
              const portal = region.current && view.visiblePortals.find(
                /** 현재 지역과 일치할 때만 같은 ID의 가시 관문을 조회한다. */
                p => p.id === link.id);
              const locked = portal && lockReason(view, portal);
              const label = link.visitedName ? '✓ ' + link.visitedName : link.label;
              return <div key={link.id}>
              {link.bidirectional ? '↔ ' : '→ '}
              {portal && !view.isHub && !locked
                  ? <button aria-pressed={pin === link.id} onClick={
                    /** 해당 관문으로 가는 길 안내의 고정 상태를 바꾼다. */
                    () => driver.markPortal(link.id)}>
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

/** 공개 관문의 단계·조건을 보여 주며 일방통행은 확인을 한 번 더 받는다. */
function Routes({ view, driver }: { view: View; driver: ReturnType<typeof connect> }) {
  const [confirm, select] = useState('');
  const { x, y } = view.player.pos;
  return <>
    <h2>{localText(view.zoneName)} {tr('· 관문')} {tr('{0}곳', view.visiblePortals.length)}</h2>
    <p>{tr('현재 위치')} {x}, {y} · {view.isHub ? tr('거점 어디서나 이동 가능') : tr('관문 위에서 이동 가능')}
      {view.enhancedFinalChallenge && ' ' + tr('· 최종 도전 강화됨')}</p>
    {view.visiblePortals.map(/** 발밑 또는 거점에서 이동 가능한지 판정해 경고와 잠금 이유를 안내한다. */ portal => {
      const here = view.portalHere?.id === portal.id;
      const reason = lockReason(view, portal) || (!here && !view.isHub ? tr('관문까지 이동하세요') : '');
      const warning = !portal.bidirectional && confirm === portal.id;
      return <article key={portal.id}>
        <b>{localText(portal.label)}</b> · {here ? tr('발밑') : portal.pos.x + ', ' + portal.pos.y}
        {portal.stage && ' · ' + tr('{0}단계', portal.stage)}
        {portal.conquered ? ' ' + tr('· 정복 완료') : view.visitedNodeIds.includes(portal.targetNodeId) && ' ' + tr('· 방문함')}
        <div>{[portal.themeHint, portal.riskHint, portal.rewardHint].filter(Boolean).map(localText).join(' · ')}</div>
        {warning && <p role="alert">{localText(portal.oneWayWarning) ?? tr('이 관문은 일방통행입니다.')}</p>}
        <button disabled={!!reason} onClick={
          /** 왕복이나 이미 경고를 확인한 경우에만 예약하고 첫 편도 요청에는 위험을 알린다. */
          () => portal.bidirectional || warning ? driver.travel(portal) : select(portal.id)}>
          {reason || (warning ? tr('편도 이동 확정') : portal.bidirectional ? tr('이동 예약') : tr('편도 경로 확인'))}
        </button>
        {warning && <button onClick={/** 편도 확인을 닫고 선택을 초기화한다. */ () => select('')}>{tr('취소')}</button>}
      </article>;
    })}
  </>;
}

/** 정지한 상태에서 습득과 기술 교체의 가능 여부를 보여 주고 관리 명령을 보낸다. */
function SkillWindow({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const { view } = hud;
  const tier = view.pendingSkillChoices[0];
  const locked = view.skillLock;
  return <>
    <Bindings hud={hud} driver={driver}/>
    {locked && <p role="status">{localText(locked)}</p>}
    {tier && <>
      <h2>Lv.{tier.level} {tr('기술 학습')}</h2>
      {tier.choices.map(/** 습득 가능한 기술 설명과 현재 잠금 조건을 표시한다. */ skill => <article key={skill.id}>
        <button disabled={Boolean(locked)} onClick={
          /** 선택한 기술 하나의 습득을 요청한다. */
          () => driver.manage({ type: 'learn_skill', skillId: skill.id })}>{tr('{0} 학습', skill.name)}</button>
        {localText(skill.description)} · MP {skill.manaCost} · ST {skill.staminaCost} {tr('· 재사용')} {tr('{0}틱', skill.cooldown)}
      </article>)}
    </>}
    <h2>{tr('습득한 기술 · 장착')}</h2>
    <p>{tr('재사용 대기 중인 기술은 다른 칸으로 옮기거나 교체할 수 없습니다.')}</p>
    {view.learnedSkills.map(/** 습득한 기술별로 현재 사용 상태와 교체 대상을 제시한다. */ skill => <article key={skill.id}>
      <b>{localText(skill.name)}</b> · {localText(skill.description)} · MP {skill.manaCost} · ST {skill.staminaCost} {tr('· 재사용')} {tr('{0}틱', skill.cooldown)}
      {skill.cooldownRemaining > 0 && <b> {tr('· 대기')} {tr('{0}틱', skill.cooldownRemaining)}</b>}
      <div>{Array.from({ length: Math.min(4, view.skills.length + 1) },
        /** 장착 위치별 교체 버튼에 기존 기술 또는 빈칸을 표시한다. */
        (_, slotIndex) =>
          <button key={slotIndex} disabled={Boolean(locked || skill.cooldownRemaining || view.skills[slotIndex]?.cooldownRemaining) || view.skills[slotIndex]?.id === skill.id}
            onClick={
              /** 선택한 기술과 교체할 칸 번호를 함께 제출한다. */
              () => driver.manage({ type: 'equip_skill', skillId: skill.id, slotIndex })}>
          {slotIndex + 1} · {localText(view.skills[slotIndex]?.name) ?? tr('빈 슬롯')}
        </button>)}</div>
    </article>)}
  </>;
}

/** 보상은 필수 선택이다. 나머지 창은 닫은 뒤에도 사용자가 직접 시계를 재개한다. */
export function Pack({ hud, driver }: { hud: Hud; driver: ReturnType<typeof connect> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(/** 가방과 필수 선택 화면을 모달로 열어 배경과 포커스를 분리한다. */ () => {
    const panel = dialog.current;
    panel?.showModal();
    return /** 패널이 해제되면 열었던 모달도 닫는다. */ () => panel?.close();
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
    onCancel={/** 브라우저 취소를 물품 포기로 처리해 교환 선택을 끝낸다. */ event => { event.preventDefault(); driver.loot(); }}>
    <div className="pack-top">
      <b>{tr('가방이 가득 찼습니다 · 시간 정지')}</b>
      <button onClick={/** 가방을 유지하고 새 물품을 발밑에 남긴다. */ () => driver.loot()}>{tr('획득 포기 Esc')}</button>
    </div>
    <h2>{localText(view.lootChoice.name)}</h2>
    <Comparison view={view} item={view.lootChoice}/>
    <p>{tr('교환할 물건을 고르면 발밑에 내려놓습니다.')}</p>
    {view.inventory.map(/** 가방을 비울 후보마다 현재 장비와의 차이를 보여 준다. */ (item, index) => <article key={item.id}>
      <button onClick={
        /** 선택한 가방 개체를 내려놓고 발밑 물품을 받도록 요청한다. */
        () => driver.loot(item.id)}>{index + 1}. {localText(item.name)} {tr('내려놓고 획득')}</button>
      <Comparison view={view} item={item}/>
    </article>)}
  </dialog>;
  const full = !view.unlimitedInventory && view.inventory.length >= MAX_INVENTORY_SIZE;
  return <dialog ref={dialog} className="pack" aria-label={reward ? tr('보상 선택') : skills ? tr('기술') : tr('가방')}
    onCancel={
      /** 필수 보상은 취소로 닫지 못하게 하고 일반 창은 정지 상태로 돌아간다. */
      event => { event.preventDefault(); if (!reward) driver.command('Escape'); }}>
    <div className="pack-top">
      {reward && !hud.fixture && <button onClick={
        /** 보상 결정을 미룬 채 모험을 저장한다. */
        () => driver.save()}>{tr('모험 저장')}</button>}
      {!reward && <button onClick={/** 가방과 기술 관리를 서로 전환한다. */ () => driver.command(skills ? 'KeyI' : 'KeyK')}>
        {skills ? keyName(hud.settings, 'KeyI') + ' ' + tr('가방') : keyName(hud.settings, 'KeyK') + ' ' + tr('기술')}
      </button>}
      {!reward && <button onClick={
        /** 창을 닫아도 시계를 자동으로 재개하지 않는다. */
        () => driver.command('Escape')}>{tr('닫기 Esc')}</button>}
      <b>{tr('시간 정지 ·')} {view.gold}G · Lv.{view.level}{view.reforgeShards !== null && ' ' + tr('· 재련 조각') + ' ' + view.reforgeShards}</b>
      <div role="status">{reward && tr('보상 선택 ·') + ' '}{localText(hud.note)}</div>
    </div>
    {!skills && view.meleeProfiles && <p className="melee-comparison">
      {tr('기본 근접 ·')} {localText(meleeSummary(view.meleeProfiles.current))}<br/>
      <small>{tr('거리는 몸체 반경을 제외한 값입니다. 주기는 다음 공격을 시작할 때까지의 시간입니다.')}</small>
    </p>}
    {reward?.shardAlternative && <button onClick={
      /** 제시한 장비 대신 재련 조각을 받는다. */
      () => driver.manage({ type: 'claim_boss_reward_shards' })}>
      {tr('장비 대신 재련 조각')} {reward.shardAlternative}{tr('개 받기')}
    </button>}
    {reward && full && <label>{tr('가방이 가득 찼습니다. 보상과 교환할 물건은 발밑에 놓입니다.')}
      <select value={dropId} onChange={/** 보상과 바꿀 가방 물품을 ID로 기억한다. */ event => selectDrop(event.target.value)}>
        <option value="">{tr('내려놓을 물건 선택')}</option>
        {view.inventory.map(
          /** 가방의 현 순서대로 교환 후보 이름을 표시한다. */
          (item, index) => <option key={item.id} value={item.id}>{index + 1}. {localText(item.name)}</option>)}
      </select>
    </label>}
    {reward ? reward.choices.map(/** 선택지별 장비 차이와 수령에 필요한 가방 조건을 보여 준다. */ item => <article key={item.index}>
      <button disabled={full && !view.inventory.some(
        /** 교환 대상으로 고른 물품이 지금도 있는지 확인한다. */
        entry => entry.id === dropId)}
        onClick={
          /** 보상 번호를 보내고 가방이 가득 찬 경우에만 교환 ID를 더한다. */
          () => driver.command(item.index, full ? dropId : undefined)}>{localText(item.name)}</button>
      {item.kind !== 'consumable' && [view.weapon, view.armor, ...view.inventory].some(
        /** 소유 장비의 성능 서명과 비교해 같은 성능의 보상을 알린다. */
        owned =>
          owned && itemPerformanceSignature(owned) === itemPerformanceSignature(item)) &&
        <small>{tr('이미 보유한 장비와 같은 효과·옵션입니다.')}</small>}
      <Comparison view={view} item={item}/>
    </article>) : skills ? <SkillWindow hud={hud} driver={driver}/> : <>
      {forge && <>
        <h2>{tr('대장간 · 남은 제작 {0}회', forge.remainingUses)}</h2>
        {forge.remainingUses > 0 && forge.offers.map(
          /** 제작 등급별 비용과 후보 목록을 구분한다. */
          ({ tier, cost, choices }) => <div key={tier}>
          <h3>{{ magic: tr('마법'), rare: tr('희귀'), unique: tr('고유') }[tier]} {tr('· 조각 {0}개', cost)}</h3>
          {choices.map(/** 위험·가방·조각 조건을 제작 버튼에 반영한다. */ item => <article key={item.id}>
            <button disabled={danger || full || (view.reforgeShards ?? 0) < cost}
                onClick={
                  /** 해당 대장간과 등급 안에서 선택한 장비만 제작 요청한다. */
                  () => driver.manage({ type: 'craft_forge_item', forgeId: forge.id, tier, itemId: item.id })}>
              {localText(item.name)} · {danger ? tr('적 발견') : full ? tr('가방 가득 참') : (view.reforgeShards ?? 0) < cost ? tr('조각 부족') : tr('제작')}
            </button>
            <Comparison view={view} item={item}/>
          </article>)}
        </div>)}
      </>}
      {shop && <>
        <h2>{localText(shop.name)}</h2>
        {danger && <p>{tr('적이 보이면 거래할 수 없습니다.')}</p>}
        {shop.stock.map(
          /** 재고의 가격과 판매 여부에 맞춰 구매 버튼과 비교 정보를 배치한다. */
          ({ item, sold, price }) => <article key={item.id}>
          <b>{localText(item.name)}</b>
          <button disabled={danger || sold || full || view.gold < price}
              onClick={/** 현재 상점에서 선택한 개체의 구매를 요청한다. */ () => driver.manage({ type: 'buy_item', itemId: item.id })}>
            {sold ? tr('품절') : full ? tr('가방 가득 참') : tr('구매') + ' ' + price + 'G'}
          </button>
          <Comparison view={view} item={item}/>
        </article>)}
      </>}
      {view.currentNodeId && <Connections hud={hud} driver={driver}/>}
      <MarchMap view={view}/>
      {view.campaign?.returns.map(
        /** 이동 가능한 안전한 귀환 경로를 이름으로 안내한다. */
        r => <button key={r.id} onClick={
          /** 표시한 경로 ID로 재방문을 예약한다. */
          () => driver.revisit(r.id)}>
        {localText(r.name)} {tr('· 안전 이동 예약')}
      </button>)}
      {view.currentNodeId && <Routes view={view} driver={driver}/>}
      {encounter && <Encounter view={view} reserve onChoice={
        /** 가방에서 고른 조우 선택을 현장 행동으로 예약한다. */
        choiceId => driver.field({ type: 'interact', choiceId })}/>}
      <Belt hud={hud} driver={driver}/>
      <h2>{tr('가방')} {view.inventory.length}/{view.unlimitedInventory ? tr('무제한') : MAX_INVENTORY_SIZE}</h2>
      <p>{tr('장착 중 ·')} {localText(view.weapon?.name) ?? tr('맨손')} / {localText(view.armor?.name) ?? tr('갑옷 없음')}</p>
      {view.itemsHere.length > 0 && <button onClick={driver.pickup}>{tr('줍기 예약 ·')} {view.itemsHere.map(
        /** 줍기 버튼에 발밑 물품 이름을 현재 언어로 나열한다. */
        i => localText(i.name)).join(', ')}</button>}
      {view.inventory.map(/** 소지품 한 점마다 예약할 행동과 즉시 관리할 행동을 구분한다. */ item => <article key={item.id}>
        <b>{localText(item.name)}</b>
        <button onClick={
          /** 소모품은 사용, 장비는 착용을 개체 ID로 예약한다. */
          () => driver.field({ type: item.kind === 'consumable' ? 'use_item' : 'equip_item', itemId: item.id })}>
          {item.kind === 'consumable' ? tr('사용 예약') : tr('장착 예약')}
        </button>
        <button onClick={
          /** 현재 선택한 물건을 내려놓는 행동을 예약한다. */
          () => driver.field({ type: 'drop_item', itemId: item.id })}>{tr('버리기 예약')}</button>
        {view.reforgeShards !== null && item.kind !== 'consumable' && <button onClick={
          /** 같은 장비에서 두 번째로 확인해야 분해 명령을 보낸다. */
          () => {
            if (salvage !== item.id) return selectSalvage(item.id);
            selectSalvage('');
            driver.manage({ type: 'salvage_item', itemId: item.id });
          }}>{salvage === item.id ? tr('분해 확인') : tr('분해')} · +{getReforgeShardValue(item)}{tr('조각')}</button>}
        {shop && <button disabled={danger} onClick={
          /** 가방 개체의 판매 요청을 현재 상점에 보낸다. */
          () => driver.manage({ type: 'sell_item', itemId: item.id })}>
          {tr('판매 +')}{getItemSellPrice(item)}G</button>}
        <Comparison view={view} item={item}/>
      </article>)}
    </>}
  </dialog>;
}
