import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { ContentPack } from '../content/schema.ts';

interface CharacterModalProps {
  readonly observation: PlayerObservation;
  readonly contentPack: ContentPack;
  readonly onClose: () => void;
}

/** 관찰된 성장·장비·상태와 기술을 한 화면에서 비교할 수 있게 한다. */
export function CharacterModal({
  observation,
  contentPack,
  onClose,
}: CharacterModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(/** 캐릭터 정보를 열자마자 키보드로 돌아갈 수 있도록 닫기에 초점을 둔다. */ () => {
    closeBtnRef.current?.focus();
  }, []);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="character-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-card character-modal"
        onClick={/** 능력치 영역을 클릭해도 캐릭터 창을 유지한다. */ (e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="character-modal-title">
            {tr('캐릭터 상세 —')} {localText(observation.className)} (Lv.{observation.player.level})
          </h2>
          <button ref={closeBtnRef} type="button" onClick={onClose}>
            {tr('닫기 (Esc)')}
          </button>
        </div>

        <div className="character-grid">
          <div className="hud-card">
            <h3>{tr('기본 능력치')}</h3>
            <div className="stat-row">
              <span>{tr('체력 (HP)')}</span>
              <strong>
                {observation.player.hp} / {observation.player.maxHp}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('스태미나 (ST)')}</span>
              <strong>
                {observation.player.stamina} / {observation.player.maxStamina}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('마나 (MP)')}</span>
              <strong>
                {observation.player.mana} / {observation.player.maxMana}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('힘 / 민첩 / 지능')}</span>
              <strong>
                {observation.stats.str} / {observation.stats.dex} /{' '}
                {observation.stats.int}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('근접 / 원거리 / 주문 위력')}</span>
              <strong>
                {observation.effectiveMeleePower} /{' '}
                {observation.effectiveRangedPower} /{' '}
                {observation.effectiveSpellPower}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('물리 방어 / 화염·독 저항')}</span>
              <strong>
                {observation.effectiveDefense} / {observation.effectiveFireResist}·
                {observation.effectivePoisonResist}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('경험치 (XP)')}</span>
              <strong>
                {observation.player.xp} / {observation.player.nextLevelXp}
              </strong>
            </div>
          </div>

          <div className="hud-card">
            <h3>{tr('장착 장비')}</h3>
            <div className="stat-row">
              <span>{tr('무기')}</span>
              <strong>
                {observation.player.equippedWeapon
                  ? `${localText(observation.player.equippedWeapon.name)} (${localText(observation.player.equippedWeapon.description)})`
                  : tr('없음')}
              </strong>
            </div>
            <div className="stat-row">
              <span>{tr('방어구')}</span>
              <strong>
                {observation.player.equippedArmor
                  ? `${localText(observation.player.equippedArmor.name)} (+${observation.player.equippedArmor.defenseBonus ?? 0})`
                  : tr('없음')}
              </strong>
            </div>
            <h3 style={{ marginTop: 12 }}>{tr('활성 상태이상')}</h3>
            {observation.player.statuses.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                {tr('적용된 상태이상이 없습니다.')}
              </p>
            ) : (
              <div className="status-pills">
                {observation.player.statuses.map(/** 상태 정의와 현재 인스턴스를 연결해 적용 중인 효과를 나열한다. */ (st) => {
                  const def = contentPack.statuses.get(st.statusId);
                  return (
                    <span key={st.statusId} className="status-pill">
                      {localText(def?.name ?? st.statusId)} ({tr('{0}턴', st.remainingTurns)})
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="hud-card" style={{ marginTop: 12 }}>
          <h3>{tr('보유 스킬')}</h3>
          <ul className="modal-item-list">
            {observation.skills.map(/** 기술을 현재 슬롯 순서대로 보여 준다. */ (skill, idx) => (
              <li key={skill.id} className="modal-item-row">
                <div className="modal-item-main">
                  <span className="slot-letter">[{idx + 1}]</span>
                  <strong>{localText(skill.name)}</strong>
                  <span className="kind-badge">
                    {tr('사거리')} {skill.range} · ST {skill.staminaCost} · MP{' '}
                    {skill.manaCost}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>
                  {localText(skill.description)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
