# 3D 모험 확장 설계 — 검사 · 카타나 · 쳐내기/저스트 디펜스 · 직업 리밸런싱

2026-12-21 · **상태: 구현 완료 (v2.125.0~v2.129.0, 규칙 84~88)** · [6직업 밸런스 검증](../audit/six-class-balance.md). [모험 확장 안내](README.md) · [후속 개선 방향](POST_MVP_DIRECTION.md) · [품질 기준](QUALITY_BENCHMARKS.md) · [수직 이동과 전투](VERTICAL_COMBAT.md) · [엔진 계약](ENGINE.md).

이 문서는 3D 모험 모드에 신규 클래스 **`swordsman`(검사)**, 전용 무기군 **`weaponType: 'katana'`(카타나)**, 검사·전사 공용 **막기/쳐내기 및 방패 저스트 디펜스**, 기존 5개 직업의 액션 리밸런싱을 도입하기 위한 구현 기준선입니다. 현재 코드와 충돌하는 전제를 미리 드러내고, 작은 수직 슬라이스 PR로 나누어 검증할 수 있게 정리합니다.

## 1. 확정된 제품 방향

- **모드 범위**: 3D 모험 모드 전용 신규 클래스 **`swordsman`(검사)**. 기존 `courtHeroes`/`heroFor` 구조([heroes.ts](../../src/content/heroes.ts))를 활용해 클래식 턴제 계약을 보존합니다.
- **세계관 톤**: 기존 선택 결투자 **백철 검사(`duelist`)**([duels.ts](../../src/application/duels.ts))의 계보를 잇는 동방풍 낭인 검사 컨셉으로 다크 판타지 톤에 자연스럽게 맞춥니다.
- **무기/능력치 범위**: 처음부터 **포괄적 구현** — `weaponType: 'katana'` 전용 무기군, 접사, 상점, 대장간, 드랍, 고유 카타나와 힘(STR)/민첩(DEX) 이중 보정을 함께 설계합니다.
- **시작 기술 3종**: **`발도 돌진`**, **`대공 검기`**, **`막기/쳐내기`**. `강베기`·`고속 연속베기` 등은 레벨 2/4/7/10 성장 선택지([classes.yaml](../../content/base/classes.yaml))로 배치합니다.
- **공용 쳐내기 체계**: **검사·전사 공용** 메커니즘으로 구현하되 정체성을 분리합니다.
  - **검사**: 날카로운 **칼 쳐내기(Deflect)** — 피해 무효/대폭 경감, 공격자 긴 경직, 다음 반격 강화, 스태미나 환급.
  - **전사**: 묵직한 **방패 저스트 디펜스(Just Defense)** — 피해 무효/대폭 경감, 근접 공격자 밀침·기절, 주변 짧은 충격파, 스태미나 환급.
- **호환성 및 품질 원칙**:
  - 정밀 에임·프레임 단위 반사신경보다 RPG 판단이 우선해야 합니다([QUALITY_BENCHMARKS.md](QUALITY_BENCHMARKS.md)).
  - 숫자키 없이 기본 공격 + 장착 기술 4칸(`Z/X/C/V` 및 우클릭) 안에서 완결되어야 합니다([loadout.ts](../../src/application/loadout.ts)).
  - 모든 런타임 변경과 리밸런싱은 새 `clockRules` 버전 뒤에서 적용해 기존 저장과 리플레이를 보존합니다([ENGINE.md](ENGINE.md)).

## 2. 검사(`swordsman`) 클래스 설계

### 2.1 초기 능력치 및 성장률 (가설)

| 항목 | 검사 (`swordsman`) | 비교: 전사 (`warrior`) | 비교: 독살자 (`rogue`, 조정안) | 비교: 사냥꾼 (`ranger`) |
|---|---:|---:|---:|---:|
| 기초 HP | **22** *(실효 ~26)* | 27 *(실효 32)* | 25 | 22 *(실효 24)* |
| 기초 STA | **10** *(실효 14)* | 10 *(실효 12)* | 8 | 9 *(실효 14)* |
| 기초 MP | **5** | 5 | 7 | 4 |
| 기초 DEF | **1** | 3 | 2 | 1 |
| STR / DEX / INT | **8 / 8 / 3** | 10 / 5 / 3 | 5 / 9 / 4 *(현행 7/8/3)* | 5 / 10 / 3 |
| 레벨당 성장 | **+1 / +2 / 0** *(또는 +2/+1 검증)* | +2 / +1 / 0 | +1 / +2 / 0 | +1 / +2 / 0 |

- 현재 근접 직업 중 최하위 방어력(`DEF 1`)과 낮은 HP로 출발하므로, 생존력은 **기동(발도 돌진)과 막기/쳐내기**로 보완하되 이유 없는 즉사(한 방 급사)는 테스트플레이로 경계합니다.
- 기존 독살자(`rogue`)와 능력치(`7/8/3`)·역할이 겹치지 않도록 6단계 리밸런싱에서 독살자를 독·은신·투척 중심으로 분리합니다.

### 2.2 힘·민첩 이중 보정 공식

현재 [tactics.ts](../../src/engine/tactics.ts)에서 일반 `melee`는 `floor(str / 2)`, `dagger`는 `floor(max(str, dex) / 2)`만 반영합니다. `katana`에서 `floor((str + dex) / 2)`를 단순 합산하면 공격력이 타 직업 대비 1.5~2배 과도하게 높아집니다.

- **기준 가설 (`weaponType === 'katana'`)**:
  `Math.floor(Math.max(stats.str, stats.dex) / 2) + Math.floor(Math.min(stats.str, stats.dex) / 4)`
  *(대안 비교: `Math.floor((stats.str + stats.dex) / 3)`)*
- **시작 시점 예시**:
  - 전사(`STR 10, DEX 5`): `+5`
  - 독살자 단검(`STR 7, DEX 8`): `+4`
  - 검사 카타나(`STR 8, DEX 8`): `4 + 2 = +6` (단, 낮은 HP·DEF와 짝을 이뤄 트레이드오프 유지)
- **역할 분리**: `STR`은 강베기·발도 돌진 위력과 최대 HP에, `DEX`는 최대 STA·쳐내기 관용 폭 보너스·대공 검기 효율에 기여합니다.
- **방어구 선호**: `light`·`robe` 선호. 중갑(`heavy`) 착용 시 기동·쳐내기 관용 폭 패널티 여부를 함께 검증합니다.

## 3. 전용 무기군: 카타나 (`weaponType: 'katana'`)

### 3.1 모험 모드 근접 프로파일

기존 `dagger` / `sword` / `heavy` 사이의 **중장거리·고속 직선 절삭** 위치를 차지합니다.

| 스타일 | 사거리 | 반각 | 선딜 (`windup`) | 주기 (`total`) | 중단 버팀 ([pressure.ts](../../src/application/pressure.ts)) | 히트스톱 ([feel.ts](../../src/adventure/feel.ts)) |
|---|---:|---:|---:|---:|---:|---:|
| `dagger` | 0.90 | 22.5° | 130ms | 400ms | 150ms | 30ms |
| **`katana`** | **1.35** | **32°** | **165ms** | **520ms** | **110ms** | **42ms** |
| `sword` | 1.20 | 40° | 200ms | 600ms | 100ms | 55ms |
| `heavy` | 1.45 | 60° | 360ms | 900ms | 60ms | 90ms |

### 3.2 무기·접사 라인업 (초안, [items.yaml](../../content/base/items.yaml))

| ID (가칭) | 이름 | 단계 (`minDepth`) | 핵심 특성 |
|---|---|---:|---|
| `practice_katana` | 수련용 카타나 | 1 (시작) | 근접 위력 +3, `dexBonus: 1` |
| `white_iron_katana` | 백철 태도 | 2 | 근접 위력 +5 |
| `tempest_katana` | 질풍의 타치 | 4 | 근접 위력 +6, `dexBonus: 1`, `maxStaminaBonus: 2` |
| `obsidian_katana` | 흑요석 카타나 | 7 | 근접 위력 +9, `strBonus: 1`, `dexBonus: 1` |
| `unique_draw_blade` | 백철의 발도검 *(고유)* | 99 (고유 보상) | 근접 위력 +7, `dexBonus: 2`, `extraMeleeHit: 1` |
| `unique_crimson_edge` | 진홍 잔월도 *(고유)* | 99 (고유 보상) | 근접 위력 +7, 화상(3턴, 45%), 처치 시 HP +2 |
| `forge_moonlight_katana` | 월광 명도 *(대장간 고유)* | `forgeOnly` | 근접 위력 +6, `strBonus: 2`, `dexBonus: 2` |

- 전용 접사(`weaponTypes: [katana]`): `swift_prefix`(질풍의: `dexBonus`, `maxStaminaBonus`), `ronin_prefix`(낭인의: `strBonus`, `dexBonus`, `meleePowerBonus`).

### 3.3 스키마·생성·시드 호환 계약

`weaponType: 'katana'`와 `meleeStyle: 'katana'`를 추가할 때 함께 갱신할 지점:
- [schema.ts](../../src/content/schema.ts): `AffixDefinitionSchema.weaponTypes`, `ItemDefinitionSchema.weaponType`, `ItemDefinitionSchema.meleeStyle`.
- [types.ts](../../src/engine/types.ts), [save.ts](../../src/engine/save.ts): `WeaponType` 및 저장 스키마.
- [tactics.ts](../../src/engine/tactics.ts): `effectiveMeleePower` 이중 보정 및 `weaponMeleeBonus`.
- [loot.ts](../../src/engine/loot.ts): `isClassPreferredItem`, 비교/표시 문구.
- [forge.ts](../../src/engine/forge.ts), [mapgen.ts](../../src/engine/mapgen.ts): 카타나 풀 등록.

> [!IMPORTANT]
> **시드 난수열 보존**: [mapgen.ts](../../src/engine/mapgen.ts)의 상점 재고 추첨(`shopPools`)은 `meleePool, bowPool, staffPool, armorPool` 순서로 RNG를 소비합니다. 기존 클래식과 구 규칙 모험의 시드를 보존하려면 **`katanaPool`은 새 규칙 버전 뒤(또는 `swordsman` 런)에서만 추가**해야 합니다.

## 4. 검사 기술 구성 ([skills.yaml](../../content/base/skills.yaml))

### 4.1 시작 기술 3종

1. **`iaido_dash` · 발도 돌진** *(접근기)*
   - [draw.ts](../../src/application/draw.ts)의 10ms 보폭 전진 판정을 플레이어용으로 일반화합니다.
   - 방향 고정 후 선딜 `220ms` → 최대 `3.5~4칸` 고속 전진(적/벽 앞에서 정지) → 첫 접촉 적에게 `1.25배` 물리 피해 + 짧은 경직.
   - **안전 불변식**: 매 보폭마다 지형 보행면(`groundWaypoint`), 벽, 적 반경, 절벽 낙차, 독구름/함정 진입을 검사해 자동 추락이나 벽 끼임을 방지합니다.
   - 비용/쿨 가설: `STA 4`, `cooldown 3`.
2. **`sky_slash` · 대공 검기** *(원거리·대공기)*
   - `target: ranged_enemy, delivery: melee`(기존 `shield_throw` 패턴 재사용 → 근접 위력 스케일링) + `aoe: line_pierce`.
   - 현재 조준 `yaw`·`pitch`로 사거리 `5칸`, 최대 `3명` 관통 검기 발사(`0.95배` 물리 피해 + 기존 거리 감쇠).
   - 고공 비행 적([stature.ts](../../src/engine/stature.ts): `winged`, `raven`, `gallery`)을 착지 전에 직접 견제하는 **선택적 우위**를 제공하며([VERTICAL_COMBAT.md](VERTICAL_COMBAT.md)), 지상 복도에서도 일렬 관통기로 유효합니다.
   - 비용/쿨 가설: `STA 3, MP 2` (또는 `STA 4` 단독), `cooldown 2`.
3. **`katana_deflect` · 칼날 막기 / 쳐내기** *(방어·반격기 — §5 상세)*
   - 자세 유지 `650ms`(초반 `280ms` 쳐내기 윈도우 + 나머지 일반 막기).
   - 비용/쿨 가설: `STA 2`, `cooldown 2` (퍼펙트 성공 시 쿨다운 반환 또는 절반 단축).

### 4.2 성장 선택지 (레벨 2 / 4 / 7 / 10)

| 레벨 | 선택지 A | 선택지 B |
|---|---|---|
| 2 | **`heavy_draw` 강베기** *(좁고 긴 고위력 베기 + 철갑/방패 감면 무시)* | **`rapid_flurry` 고속 연속베기** *(3연타: 0.65 / 0.65 / 1.10배)* |
| 4 | **`crescent_wave` 쌍월 검기** *(대공 검기 강화 — 폭·사거리·경직)* | **`mirror_stance` 명경지수** *(쳐내기 윈도우/반격 보너스 강화)* |
| 7 | **`storm_flurry` 섬광 난무** *(4연타 + 짧은 전진)* | **`sky_pierce` 파공 일섬** *(돌진 + 관통 검기)* |
| 10 | **`final_iaido` 절명 발도** *(장거리 고위력 일격, 처치 시 쿨 초기화)* | **`blade_tempest` 검풍** *(주변 다중 베기)* |

- **연속베기 방어력 함정 회피**: [tactics.ts](../../src/engine/tactics.ts)의 피해 공식은 감산식(`power - defense`)이므로, `0.4 × 3`처럼 낮게 쪼개면 고방어 적 상대로 매 타격 `1`만 들어갑니다. 막타 집중형(`0.65 / 0.65 / 1.10`) 또는 막타 방어 일부 무시를 적용합니다.
- 현재 `extraMeleeHit`은 클래식([step.ts](../../src/engine/step.ts))에만 연결돼 있으므로, 모험 [experimentalClock.ts](../../src/application/experimentalClock.ts)의 다단 타격 타임라인 및 `directImpact`에도 함께 연결합니다.
- 좌클릭(Q) 길게 누르기는 이미 기본 공격 반복(`primaryHeld`) 규약이므로, 강베기는 차지 평타가 아니라 별도 스킬 슬롯으로 분리합니다.

## 5. 공용 막기·쳐내기(검사) vs 방패 저스트 디펜스(전사)

| 축 | 검사: **칼날 막기 / 쳐내기 (`deflect`)** | 전사: **방패 저스트 디펜스 (`shield`)** |
|---|---|---|
| 전체 자세 시간 | `650ms` | `750ms` |
| 퍼펙트 윈도우 | 초반 **`280ms`** *(DEX에 따라 최대 `340ms`)* | 초반 **`240ms`** *(명료한 방패 판정)* |
| 일반 막기 효과 | 물리 피해 **50% 경감**, 밀림 유지 | 물리 피해 **65% 경감**, 밀림 감소 |
| 퍼펙트 성공 효과 | 피해 **0**, 공격자 **`1,300ms` 경직**(강적/돌진 `750ms`), 2.5초 내 첫 공격 **+35% 반격**, STA **+2 환급** | 피해 **0**, 근접 공격자 **1칸 밀침 + 기절 1턴**(강적 제외 시), 반경 1.4칸 **충격파(피해+중단)**, STA **+3 환급** |
| 회복(후딜) 캔슬 | 기본 공격/스킬의 `recovery` 구간에서만 즉시 캔슬 허용 | 동일 |
| 방어 가능 공격 | 물리 근접, 돌진(`rush`), 발도(`duelist`), 일반 화살 | 물리 근접, 돌진(`rush`), 발도(`duelist`), 일반 화살, **장궁/탄막(일반 막기 40% 경감, 저스트 디펜스 시 무효)** |
| 방어 불가 공격 | 화염 폭발, 지면 충격파, 독구름, 비룡 브레스 *(회피·점프 유도)* | 화염 폭발, 지면 충격파, 독구름, 비룡 브레스 |
| 연출 피드백 | 칼날 불꽃 + 고음 금속 공명 + 히트스톱 **`95ms`** | 방패 황금 파동 + 저음 철 공명 + 히트스톱 **`110ms`** + 미세 충격 |

- **공개 관찰 및 AI/MCP 동등성**: `observation`에 `guard: { startedAt, perfectUntil, endsAt, style: 'deflect' | 'shield' }`와 반격 버프(`riposteUntil`)를 공개합니다. 적 공격의 `warning.impactAt`이 이미 공개되므로 헤드리스/MCP 정책도 공정하게 검증할 수 있습니다.
- **전사 기술 통합**: 기술 칸 4개 한도를 고려해 기존 `iron_guard`를 방패 저스트 디펜스 기반으로 확장하는 방안을 우선 검토합니다([statuses.yaml](../../content/base/statuses.yaml)).

## 6. 1인칭 연출 · 시각 · 음향

- **[rig.ts](../../src/adventure/rig.ts)**:
  - `InstancedMesh` 파트 상한을 `80 → 128` 이상으로 확장.
  - `weaponType === 'katana'` 착용 시 왼손 방패를 숨기고 **칼집(납도 자세)**을 배치해 발도 돌진·강베기 모션을 표현.
  - 기본 베기를 우상단→좌하단 / 좌하단→우상단 교차로 구성해 단조로운 반복 방지.
- **[models.ts](../../src/adventure/models.ts)**: `weaponShape`에 `'katana'`(굽은 칼날, 얇은 등, 둥근 코등이, 칼집) 추가.
- **궤적 및 검기**: 반투명 초승달 슬래시 궤적과 비행하는 검기 메쉬, 쳐내기 성공 시 화면을 가리지 않는 가장자리 아크 섬광 추가.
- **[sound.ts](../../src/adventure/sound.ts)**: 기존 `sword('grip' | 'draw' | 'stop')` 재사용 + `deflect`, `justGuard`, `flurry` 합성음 추가.
- **저자극 모드 준수**: `reduced` 설정([feel.ts](../../src/adventure/feel.ts))에서도 성공 판정 자세·텍스트·음향은 남기고 강한 섬광·흔들림·히트스톱만 줄입니다.

## 7. 기존 5개 직업 리밸런싱 방향

| 직업 | 현재 기준 진단 | 리밸런싱 방향 |
|---|---|---|
| 방패 전사 (`warrior`) | 모험의 3타깃 스윕·방패 투척은 강하나 방어가 단순 버프 | `iron_guard`를 **방패 저스트 디펜스**로 고도화 |
| 독살자 (`rogue`) | 스탯(`7/8/3`)·경갑·기동·근접이 검사와 겹침 | `STR 5 / DEX 9 / INT 4`로 분리, **잠행(`Shift`) 기습 · 독/부식 DoT · 투척 암살자** 강화 |
| 화염 술사 (`pyromancer`) | [march.md](../audit/march.md) 등 감사에서 사망 비중 최다, 일반 캠페인 MP 압박 | 적중/처치 시 MP 소량 환급 + `arcane_barrier` 밀침/열파 반격 |
| 사냥꾼 (`ranger`) | `Q` 홀드 반복 카이팅에 치우칠 위험 | 짧은 회피 스텝/후퇴 도약 사격 또는 이동 직후 정밀 사격 보너스 |
| 성기사 (`paladin`) | `DEX 3(성장 0)`으로 가장 둔탁함 | 도약 징벌 찍기·신성 충격파 등 무게감 있는 타격 연출과 자원 순환 강화 |

## 8. 수직 슬라이스 구현 순서

1. **카타나 무기군 · 검사 데이터 · 힘/민첩 이중 보정 · 상점/대장간/저장 확장** (규칙 버전 분리 및 기존 시드 난수 보존)
2. **공용 막기/쳐내기(검사) 및 방패 저스트 디펜스(전사)** (관용 윈도우·회복 캔슬·공개 관찰·단위/경계 테스트)
3. **검사 시작 기술(`발도 돌진`, `대공 검기`)** (`draw.ts` 일반화·지형/낙차/독구름 안전 검사·`pitch` 연동 `line_pierce`)
4. **1인칭 카타나 모델 · 칼집/발도 자세 · 슬래시 궤적 · 음향 · 저자극 연출** (브라우저 연습장 검증)
5. **검사 성장 기술(`강베기`, `고속 연속베기` 다단 타임라인)** (모험 `extraMeleeHit` 연결 및 방어력 감산 검증)
6. **기존 5개 직업 액션 리밸런싱 및 6직업 통합 밸런스·호환 검증** (동일 시드 정책 비교·브라우저 GUI·`.agents/check.sh verify`)
