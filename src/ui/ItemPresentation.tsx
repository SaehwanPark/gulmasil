import { tr, label as localText } from '../i18n/presentation.ts';
import type { SkillAoe } from '../content/schema.ts';
import {
  RARITY_LABELS,
  type EquipmentChangePreview,
  type EquipmentPreviewSnapshot,
  type ItemInstance,
} from '../engine/index.ts';

interface ItemPresentationProps {
  readonly item: ItemInstance;
  readonly classId: string;
  readonly preview?: EquipmentChangePreview | undefined;
  readonly showDetails?: boolean | undefined;
}

type EquipmentMetric =
  | 'meleePower'
  | 'rangedPower'
  | 'spellPower'
  | 'defense'
  | 'maxHp'
  | 'maxMana'
  | 'maxStamina'
  | 'poisonResist'
  | 'fireResist';

const METRIC_LABELS: Record<EquipmentMetric, string> = {
  meleePower: tr('근접 위력'),
  rangedPower: tr('원거리 위력'),
  spellPower: tr('주문 위력'),
  defense: tr('물리 방어'),
  maxHp: tr('최대 HP'),
  maxMana: tr('최대 MP'),
  maxStamina: tr('최대 ST'),
  poisonResist: tr('독 저항'),
  fireResist: tr('화염 저항'),
};

const DEFAULT_METRIC_ORDER: readonly EquipmentMetric[] = [
  'meleePower',
  'defense',
  'maxHp',
  'maxStamina',
  'maxMana',
  'rangedPower',
  'spellPower',
  'poisonResist',
  'fireResist',
];

const METRIC_ORDER_BY_CLASS: Readonly<Record<string, readonly EquipmentMetric[]>> = {
  warrior: DEFAULT_METRIC_ORDER,
  rogue: ['meleePower', 'rangedPower', 'defense', 'maxStamina', 'maxHp', 'spellPower', 'maxMana', 'poisonResist', 'fireResist'],
  ranger: ['rangedPower', 'maxStamina', 'defense', 'maxHp', 'meleePower', 'spellPower', 'maxMana', 'poisonResist', 'fireResist'],
  pyromancer: ['spellPower', 'maxMana', 'defense', 'maxHp', 'rangedPower', 'meleePower', 'maxStamina', 'poisonResist', 'fireResist'],
  paladin: ['meleePower', 'defense', 'maxHp', 'spellPower', 'maxMana', 'maxStamina', 'rangedPower', 'poisonResist', 'fireResist'],
};

const ITEM_KIND_LABELS: Record<ItemInstance['kind'], string> = {
  consumable: tr('소모품'),
  weapon: tr('무기'),
  armor: tr('방어구'),
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function metricChange(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
  metric: EquipmentMetric,
): string | null {
  const beforeValue = before[metric];
  const afterValue = after[metric];
  if (beforeValue === afterValue) return null;
  return `${METRIC_LABELS[metric]} ${beforeValue}→${afterValue} (${signed(afterValue - beforeValue)})`;
}

function formatAoe(aoe: SkillAoe | undefined): string {
  if (!aoe) return tr('단일 대상');
  switch (aoe.shape) {
    case 'around_self':
      return tr('주변 반경 {0}', aoe.radius);
    case 'burst':
      return tr('폭발 반경 {0}', aoe.radius);
    case 'cleave':
      return tr('가르기 폭 {0}', aoe.width);
    case 'line_pierce':
      return tr('직선 관통{0}', aoe.maxTargets ? tr(' {0}명', aoe.maxTargets) : '');
    case 'visible_multi':
      return tr('시야 내 {0}명', aoe.maxTargets);
  }
}

function skillChanges(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
): string[] {
  const beforeById = new Map(before.skills.map((skill) => [skill.id, skill]));
  const changes: string[] = [];
  for (const skill of after.skills) {
    const previous = beforeById.get(skill.id);
    if (!previous) continue;
    if (JSON.stringify(previous.aoe) !== JSON.stringify(skill.aoe)) {
      changes.push(
        tr('{0} 범위 {1}→{2}', skill.name, formatAoe(previous.aoe), formatAoe(skill.aoe)),
      );
    }
    if (previous.hasResources !== skill.hasResources) {
      changes.push(
        `${localText(skill.name)} ${skill.hasResources ? tr('사용 가능') : tr('자원 부족')}`,
      );
    }
  }
  return changes;
}

function functionalChanges(
  before: EquipmentPreviewSnapshot,
  after: EquipmentPreviewSnapshot,
): string[] {
  const changes: string[] = [];
  if (before.canShoot !== after.canShoot) {
    changes.push(tr('기본 사격 {0}', after.canShoot ? tr('가능') : tr('불가')));
  }
  if (before.shootRange !== after.shootRange && (before.canShoot || after.canShoot)) {
    changes.push(tr('사거리 {0}→{1}', before.shootRange, after.shootRange));
  }
  if (before.hp !== after.hp) {
    changes.push(tr('현재 HP {0}→{1} (상한 적용)', before.hp, after.hp));
  }
  if (before.mana !== after.mana) {
    changes.push(tr('현재 MP {0}→{1} (상한 적용)', before.mana, after.mana));
  }
  if (before.stamina !== after.stamina) {
    changes.push(tr('현재 ST {0}→{1} (상한 적용)', before.stamina, after.stamina));
  }
  return [...changes, ...skillChanges(before, after)];
}

function equipmentSummary(preview: EquipmentChangePreview, classId: string): string {
  const order = METRIC_ORDER_BY_CLASS[classId] ?? DEFAULT_METRIC_ORDER;
  const changes = order
    .map((metric) => metricChange(preview.before, preview.after, metric))
    .filter((value): value is string => value !== null)
    .slice(0, 2);
  const functional = functionalChanges(preview.before, preview.after);
  const firstEffect = preview.effectChanges[0];
  if (changes.length > 0) {
    const firstFunctionalChange = functional[0];
    if (firstFunctionalChange) changes.push(firstFunctionalChange);
    else if (firstEffect) changes.push(`${localText(firstEffect.label)} ${firstEffect.kind === 'gained' ? tr('획득') : firstEffect.kind === 'lost' ? tr('상실') : tr('변경')}`);
    return changes.join(' · ');
  }
  if (functional.length > 0) return functional.slice(0, 2).join(' · ');
  if (firstEffect) {
    return `${localText(firstEffect.label)} ${firstEffect.kind === 'gained' ? tr('획득') : firstEffect.kind === 'lost' ? tr('상실') : tr('변경')}`;
  }
  return tr('실효 변화 없음');
}

function consumableSummary(item: ItemInstance): string {
  const effects: string[] = [];
  if ((item.healAmount ?? 0) > 0) effects.push(tr('HP +{0} 회복', item.healAmount));
  if ((item.manaAmount ?? 0) > 0) effects.push(tr('MP +{0} 회복', item.manaAmount));
  if (item.cleansesStatuses) effects.push(tr('상태 이상 해제'));
  return effects.length > 0 ? effects.join(' · ') : item.description;
}

function EquipmentPreviewDetails({ preview }: { readonly preview: EquipmentChangePreview }) {
  const metrics = (Object.keys(METRIC_LABELS) as EquipmentMetric[])
    .map((metric) => metricChange(preview.before, preview.after, metric))
    .filter((value): value is string => value !== null);
  const functional = functionalChanges(preview.before, preview.after);
  const statChanges = (['str', 'dex', 'int'] as const)
    .flatMap((stat) => {
      const before = preview.before.stats[stat];
      const after = preview.after.stats[stat];
      return before === after
        ? []
        : [`${stat.toUpperCase()} ${before}→${after} (${signed(after - before)})`];
    });

  return (
    <details className="item-preview-details">
      <summary>{tr('장착 결과 전체 보기')}</summary>
      {metrics.length > 0 || functional.length > 0 ? (
        <ul className="item-preview-list">
          {[...metrics, ...functional].map((change, index) => (
            <li key={`${change}-${index}`}>{localText(change)}</li>
          ))}
        </ul>
      ) : (
        <p className="muted">{tr('실효 수치 변화가 없습니다.')}</p>
      )}
      {preview.effectChanges.length > 0 && (
        <ul className="item-preview-list" aria-label={tr('특수 효과 변화')}>
          {preview.effectChanges.map((effect) => (
            <li key={effect.key}>
              <strong>
                {effect.kind === 'gained'
                  ? tr('효과 획득')
                  : effect.kind === 'lost'
                    ? tr('효과 상실')
                    : tr('효과 변경')}:
              </strong>{' '}
              {localText(effect.label)}{' '}
              {localText(effect.beforeValue && `${effect.beforeValue} → `)}
              {localText(effect.afterValue ?? '')}
            </li>
          ))}
        </ul>
      )}
      {statChanges.length > 0 && (
        <details className="item-raw-details">
          <summary>{tr('최종 능력치 상세')}</summary>
          <ul className="item-preview-list">
            {statChanges.map((change) => <li key={change}>{localText(change)}</li>)}
          </ul>
        </details>
      )}
    </details>
  );
}

export function ItemPresentation({
  item,
  classId,
  preview,
  showDetails = true,
}: ItemPresentationProps) {
  const isEquipment = item.kind === 'weapon' || item.kind === 'armor';

  return (
    <div className="item-presentation" data-item-id={item.id}>
      <div className="item-presentation-badges">
        <span className="kind-badge">{localText(ITEM_KIND_LABELS[item.kind])}</span>
        {isEquipment && (
          <span className="kind-badge">{localText(RARITY_LABELS[item.rarity ?? 'common'])}</span>
        )}
      </div>
      <p className="item-presentation-summary">
        {localText(isEquipment && preview
          ? equipmentSummary(preview, classId)
          : isEquipment
            ? item.description
            : consumableSummary(item))}
      </p>
      {showDetails && isEquipment && preview && (
        <EquipmentPreviewDetails preview={preview} />
      )}
      {showDetails && (
        <details className="item-raw-details">
          <summary>{isEquipment ? tr('상세 속성') : tr('아이템 효과')}</summary>
          <p>{localText(item.description)}</p>
        </details>
      )}
    </div>
  );
}

export function getInventoryDisplayItems(
  items: readonly ItemInstance[],
): ItemInstance[] {
  return [
    ...items.filter((item) => item.kind === 'consumable'),
    ...items.filter((item) => item.kind !== 'consumable'),
  ];
}

export function getInventoryShortcutLabel(index: number): string {
  return index >= 0 && index < 12
    ? `[${String.fromCharCode(97 + index)}]`
    : '[↑↓]';
}
