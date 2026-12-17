# 콘텐츠 저작 가이드 (Content Authoring Guide)

굴마실(Gulmasil)의 직업, 스킬, 상태 이상, 적, 아이템, 시나리오 및 선택적 조우는 엔진 로직과 분리된 YAML 데이터 파일(`content/base/*.yaml`)로 정의됩니다.

## 모험 지원 기준

시나리오의 `adventure: true`는 모험 모드 선택을 허용한다. 모험 전용은 여기에 `classic: false`를 함께 지정한다. 클래식은 생략하면 허용하며 두 모드를 모두 끌 수 없다. 검증 중인 시나리오는 별도 테스트 팩에 둔다. 기본 팩에서 기존 여섯 곳은 두 모드, `mist_march`는 모험만 지원한다. 그래프의 관문과 인장, 대장간은 두 모드가 같은 정의를 쓴다. 모험 적에는 silhouette과 material을 지정한다. `adventureAttackRecoveryMs`는 규칙 2부터 적의 직접 공격 뒤 회복에 적용하는 정수 ms(400–2400, 기본 400)다. [엔진 계약](v2/ENGINE.md)과 [시드 감사](audit/v2-clock.md)를 함께 확인한다.

적의 `material`과 `silhouette`, 장비의 `meleeStyle`은 [스키마](../src/content/schema.ts)에 맞춘다. 시각·음향 표식은 공개 관찰에서만 만든다. 새 범위와 장비 보너스는 [판정](../tests/clockArea.contract.test.ts) 및 [브라우저 프리뷰](../e2e/threats.spec.ts)에서 대조한다.

## 1. 파일 구성

| 파일 경로 | 담당 도메인 | 주요 검증 규칙 |
| --- | --- | --- |
| `content/base/statuses.yaml` | 상태 이상 | 고유 `id`, 행동 차단 여부, 턴당 피해, 방어 보너스 |
| `content/base/skills.yaml` | 액티브 스킬 | `delivery` (`melee`/`ranged`/`spell`), `apply_status`의 `statusId` 실존 여부, `self` 타겟에 `knockback` 금지 |
| `content/base/enemies.yaml` | 적 및 보스 | 고유 `id`, `role`/`summonEnemyId`/`bossRewardIds`/`inflictStatusId` 참조 무결성 |
| `content/base/items.yaml` | 소비/장비·옵션 | 고유 `id`, `weaponType` (`melee`/`dagger`/`bow`/`staff`), `range`, `affixes` 접두/접미 호환성·상호 배제 그룹, `onHitStatusId` 참조 무결성; `forgeOnly`는 고유 무기/방어구에만 허용 |
| `content/base/classes.yaml` | 플레이어 직업 | `stats`/`statGrowth` (`str`/`dex`/`int`), `skillIds`, `skillProgression`(중복 레벨 금지), `startingItemIds` 참조 무결성 |
| `content/base/scenarios.yaml` | 시나리오·구역·조우 | `zones` 연속/중복/누락 층 검증, `relicFloor <= totalFloors`, `bossEnemyId`/`encounterIds` 참조, 선택적 `reforgeEnabled`/`forgePlacement` 및 그래프 노드 `placeForge` |

`forgeOnly: true`인 고유 아이템은 대장간 후보 전용이며 일반 주요 보상 풀에 넣을 수 없습니다. 구역 배치는 `forgePlacement: second_floor | seeded_non_boss | none`, 그래프 배치는 `placeForge: true`로 선언합니다. 배치 데이터만으로 재련이 활성화되지는 않으며 시나리오도 `reforgeEnabled: true`여야 합니다. 새 캠페인은 안전한 노드/구역과 정상 진행 경로를 검증하는 계약 테스트를 추가합니다.

## 2. 검증 및 테스트 방법

1. YAML 파일을 수정한 뒤 반드시 타입 검사 및 계약 테스트를 실행합니다:
   ```bash
   npm run typecheck
   npm test
   ```
2. 밸런스 변경 시 헤드리스 정책 시뮬레이터로 4종 정책과 4종 직업의 승률·평균 턴 변화를 확인합니다:
   ```bash
   npm run playtest
   ```
3. 새로운 시나리오나 조우를 추가할 때는 `tests/`에 도달 가능성 및 핵심 계약 테스트를 함께 추가합니다.

### 직접 설계하는 전장

[외곽 생성](../src/application/districts.ts)은 지역 좌표에 입구를 맞춘 뒤 [검증](../src/application/fieldPlan.ts)에서 통행·고립·배치 충돌과 잠긴 문을 확인한다. 배치가 잘못되면 최대 네 번 시도하고 실패한 시드와 이유를 남긴다. 지형을 추가할 때 전환 전후의 실제 지형과 목표를 함께 넘긴다.

[지옥 마실 전장](hell-stroll/ENCOUNTERS.md#고정할-것과-바꿀-것)은 정식 전편과 연습이 같은 생성기를 쓴다. 중정은 [court](../src/application/court.ts), 일반 부대·시야·곁길 보급은 [garrisons](../src/application/garrisons.ts), 수호자와 귀환로는 [heart](../src/application/heart.ts)에서 정한다. ID·시작점·목표·보급·통행면 충돌을 검사하고 [전편 대조](audit/stroll-campaign.md)로 시드별 실제 배치와 저장을 확인한다. 출발 구도·시야선·안전한 지상 경로·목표 전환은 고정하고 같은 역할 안에서 적과 보상을 바꾼다. [검증 계획](hell-stroll/VALIDATION.md)에 따라 하강 뒤 복귀와 사건 전후 출구까지 확인한다. 새 필드는 로더와 스키마를 구현할 때 이 안내에 추가한다.

### 같은 층의 모험 전장

그래프 노드의 선택 필드 `adventureLayout: sanctuary`는 돌진을 피할 기둥과 양쪽 접근로가 있는 단상 전장이다. 군주와 두 퇴로가 있는 성소에만 사용한다. 지형을 처음 배치할 때 기존 시드에서 정한 적·전리품·조우 수와 ID를 유지한다. 재방문에는 이미 저장한 배치와 소진 상태를 쓴다.

`adventureLayout: pass`는 21×28 이상의 야외 지도에 양방향 입구와 전진 관문을 하나씩 배치한다. 시드로 골짜기의 굽이와 능선 엄폐물을 정한다. 기존 적 중 원거리 공격이 가능한 첫 개체가 능선을 지키며 별도 적이나 보상을 추가하지 않는다.

`adventureLayout: village`는 관문 여덟 개와 두 시설이 있는 시작 거점에 쓴다. 고정된 배치는 재고와 제작 기회, 이미 생성한 아이템과 조우를 그대로 옮긴다. 일곱 깃발은 각 관문이 속한 성채의 인장으로 결정한다.

고개의 `adventureFlight`는 기존 돌진 적에게만 부여한다. 첫 개체는 고정된 착지점을 예고하는 급강하형, 나머지는 낮은 단차를 넘는 부유형이다. 기존 적 예산과 전리품을 그대로 쓴다.

### 지역 간 단서

모험 전용 그래프에서 단서의 출처는 지역·조우·선택으로 식별한다. 지도나 탁본을 읽는 선택에는 물건 지급이나 보상 후보를 넣지 않는다. 목적지는 왕복 가능한 지역의 곁길로 한정한다. 지표물과 접근 방법만 서술하고 좌표와 적 정보는 포함하지 않는다. 직접 발견 여부는 탐험한 입구에서 확인하고 해결 여부는 현장에서 내린 선택으로 확인한다.

`graph.clues.sites`에는 입구 지역 `entrance`, 곁길 `destination`, 소문 `rumor`, 기록 `report`, 현장 해결 조건 `solution`을 둔다. `solution`은 `node`, `encounter`, `choice`로 지정한다. `graph.clues.sources`에는 같은 세 필드와 정보 등급 `kind`(rumor 또는 report), 후보 `destinations`를 둔다. 후보 순서는 같은 팩에서 유지한다. [검증 팩 예시](../tests/journal.contract.test.ts)처럼 기본 보행으로 왕복하는 경로와 해결 선택이 존재해야 한다.

### 조합형 지역

새 조각은 양 끝의 보행면과 통로 폭을 맞추고, 회전·반전 뒤 출입구와 회수 지점을 실제 지상 이동 판정으로 검사한다. 적과 보상은 공통 생성기의 예산을 그대로 사용한다. 기존 마을·고개·성소의 배치는 별도 규칙을 유지한다.

모험 전용 노드에 `rooms: [hall, workshop]`처럼 북쪽과 남쪽 조각을 순서대로 지정한다. 남쪽에서 진입하면 작업장 높은 발판으로 먼저 오르고, 순서를 바꾸면 전당의 기둥을 끼고 아래로 내려가 사선을 끊는다. `camp`는 야외 평지다. 조합 지도는 21×22칸이며 관문은 최대 여섯 곳이다. 편도 간선의 `entrySide`는 성의 서문(west)과 동문(east)을 구별한다. `sideEntry`는 해결한 곁길에 따라 첫 진입 위치를 옆 계단으로 바꾼다. 지표물은 mill·flag·rail·brazier 중에서 고른다. 공통 생성용 크기와 예산은 노드의 기존 필드를 쓴다.

[배치기](../src/application/rooms.ts)의 sample에 조각을 추가할 때 각 21×10칸의 남북 끝 중앙 세 칸을 높이 1로 연결한다. 좌우 반전과 180도 회전 후 천장 여유 1.3칸, 인접 단차 0.25칸 이내의 보행 경로를 확인한다. 임의 방향 세 번이 모두 실패하면 작업장 차양을 바깥에 두는 표준 방향으로 검사한다. [시드 검사](../tests/rooms.contract.test.ts)에 새 조합을 포함한다.

### 정착지 재방문

영지의 안전 이동은 도보로 먼저 방문한 정착지와 중간 지역에만 허용한다. 적·위험 지형을 생성하는 노드, 편도 또는 조건부 관문은 경로에서 제외한다. 서비스는 시설의 실제 재고나 조우 선택으로 소진을 보존한다.

### 부유의 장화

부유 장비는 방어구 칸을 쓰며 지정된 보행면에서만 지면 위험과 단차를 넘는다. 벽과 천장 높이, 봉인 조건은 유지한다. 일반 보행 검사는 장화가 없는 상태로 수행한다.

### 지역 사건

참여와 거절에 서로 다른 선택 ID를 쓴다. 지역을 떠나도 결과를 저장하고 같은 선택으로 두 번 보상하지 않는다. 정예 사건은 지역의 기존 적 예산에서 한 자리를 사용한다.

## 첫 원정의 야생견

규칙 39부터 첫 층 계단이 있는 선형 모험의 adventureIntro에 adventureForm이 hound인 일반 근접 적을 지정한다. 이 정의는 일반 생성과 재등장 추첨에서 제외된다. silhouette만 beast인 기존 적은 그대로다. 시작 방의 다른 적이 보이면 시야 밖 빈 바닥으로 옮긴다. 바닥·보상·조우와 겹치지 않는지 실제 생성에서 확인한다.

## 실거미와 철갑충

adventureForm에 weaver 또는 beetle을 지정한다. 첫 계단 또는 첫 관문으로 가는 출발 방에서 사방이 열린 바닥을 고른다. 좁은 곳에서는 통로를 따라 다음 넓은 바닥을 찾는다. 기존 spider 외형에만 거미줄을 부여하지 않는다.

## 짧은 비행과 착지 반격

비행형 adventureForm과 wingCourse를 함께 지정한다. prison, mine, doors, fort마다 근접 일반 병사 한 자리만 교체한다. 이동과 공격 조합은 stature.ts의 wingSchema가 검증한다. 광산 단차와 요새 진입로에서 천장·착지 공간을 확인한다. 급강하 망령은 종전 flight 속성을 쓴다.

## 공격이 닿은 거리

위력 계열과 실제 전달 경로를 구분한다. 방패 투척처럼 근접 위력을 쓰는 투사체에도 수평 충돌 거리를 적용한다. burst는 중심까지 한 번, line_pierce와 visible_multi는 적마다 센다. 범위 안에서의 추가 감쇠와 화상 틱의 재감쇠는 없다.

사선을 설계할 때 4칸 안의 엄폐 접근로와 14칸 이상에서 먼저 쏠 자리를 함께 확인한다. 원거리 위력에서 물리 방어 또는 해당 속성 저항을 먼저 적용하고 거리까지 반영한 뒤 한 번 반올림한다. 높은 저항과 긴 사선을 함께 둘 때는 [초기 장비의 실제 피해](audit/combat-verdict.md)로 필요한 타수를 확인한다. 범위기는 몸체와 바닥의 차폐를 따로 확인한다.

## 근접 접근과 버팀

meleeStyle은 준비·회복과 중단 가능 구간을 함께 정한다. 넓은 공격도 첫 적에게만 중단을 시도한다. 보스·정예와 고정 강하는 기본 경직에 의존하지 않고 회피·착지 후의 틈으로 반격하게 만든다.

## 단독 소개와 혼합 전장

adventurePatrol은 선형 원정의 2층에 den 또는 hive, 그래프 노드의 빈 북쪽 야영지에 summit, pass에 valley를 받는다. [직책별 명단](../src/content/patrol.ts)의 체형·보스 여부·사격 능력을 로드할 때 검증한다. court와 gallery는 전편과 연습이 같은 위치와 적을 사용한다. 두 자리를 모두 확보할 수 없으면 교체하지 않는다. 경사·거점·문지기와 보상 자리를 먼저 보존하고 기본·우회·복원 입력을 모두 확인한다.

## 폭풍 고개의 비룡 광장

폭 41칸·높이 28칸 이상의 모험 pass 노드에서 adventureRoost로 adventureForm이 wyvern인 일반 근접 적을 한 마리 지정한다. 보스·사수·도입부 체형과 겸할 수 없다. 이 배치는 기존 외곽의 동쪽 벽을 쓴다. x=18~21, y=16~17은 천장이 있는 접근로, x=22~39, y=4~26은 지붕 없는 전장이다. 기둥은 x=27·35, y=10·19의 네 교점이다. 광장에 다른 무리를 넣지 않는다. 일반 처치 경험치·골드·드롭 규칙을 사용한다. [배치와 부위·화염 검사](../tests/wyvern.contract.test.ts)를 함께 실행한다.
