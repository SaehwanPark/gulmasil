import { tr, label as localText } from '../i18n/presentation.ts';
import { useEffect, useRef } from 'react';
import type { PlayerObservation } from '../application/session.ts';
import type { ContentPack } from '../content/schema.ts';

interface CharacterModalProps {
  readonly observation: PlayerObservation;
  readonly contentPack: ContentPack;
  readonly onClose: () => void;
}

export function CharacterModal({
  observation,
  contentPack,
  onClose,
}: CharacterModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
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
        onClick={(e) => e.stopPropagation()}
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
                {observation.player.statuses.map((st) => {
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
            {observation.skills.map((skill, idx) => (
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
