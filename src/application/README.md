# 플레이 세션과 모험 시계

[상위 안내](../README.md) · [프로젝트](../../README.md)

클래식은 [session.ts](session.ts)의 GameSession, 모험은 [experimentalClock.ts](experimentalClock.ts)의 startAdventure에서 시작한다. [엔진](../engine/README.md)의 RPG 규칙과 [정의](../content/README.md)를 사용한다. 브라우저·CLI·MCP는 같은 모드의 세션을 호출한다. [모험 시계 계약](../../docs/v2/ENGINE.md)에서 시간과 공개 관찰의 범위를 확인할 수 있다.

## 진입·관찰·저장

클래식의 `encounterChoicesHere`는 번호와 지불 비용을 포함해 현재 칸의 모든 조우 선택지를 제공한다. `legal_actions`와 `legalActions`에는 체력이나 스태미나 비용을 낼 수 없는 선택을 넣지 않는다. 체력은 지불 뒤 1 이상, 스태미나는 0 이상이어야 한다. [엔진](../engine/step.ts)은 요청 때 다시 확인하고 부족하면 `insufficient_resource`로 거절한다. 거절은 턴을 쓰거나 조우를 끝내지 않는다.

- [launch.ts](launch.ts) — URL의 모드·시나리오·직업·시드를 검사해 시작 설정으로 바꾼다.
- [scenarioAccess.ts](scenarioAccess.ts) — 지원 모드와 과거 팩의 규칙별 호환 여부를 판정한다.
- [session.ts](session.ts) — 클래식 행동·자동 행동·저장과 플레이어 관찰, 알려진 경로 조회를 제공한다.
- [experimentalClock.ts](experimentalClock.ts) — 실시간 이동·공격·적 일정과 논리 시각, 정지·예약·보상과 공개 관찰을 조정한다.
- [experimentalObservation.ts](experimentalObservation.ts) — 인지한 액터와 허용된 사건만 모험 관찰에 남긴다.
- [clockRules.ts](clockRules.ts) — 현재 모험 규칙 번호와 복원 가능한 과거 번호를 선언한다.
- [clockReplay.ts](clockReplay.ts) — 시각을 붙인 입력을 검증하고 기록 순서대로 재생한다.
- [clockSession.ts](clockSession.ts) — CLI·MCP에서 입력 묶음과 진행 시각을 보존하고 기록을 다시 연다.
- [adventureSave.ts](adventureSave.ts) — 모험 상태와 시선을 저장하고 복원 시 시계·전장·예약의 일관성을 검사한다.
- [clockAuto.ts](clockAuto.ts) — 공개 경로로 자동 탐색·회복의 다음 한 걸음과 중단 이유를 결정한다.
- [clockLoot.ts](clockLoot.ts) — 진입한 칸의 자동 습득·장착과 가방이 찼을 때의 교환을 처리한다.
- [loadout.ts](loadout.ts) — 기술 입력·물약 배정을 초기화하고 소지품·습득 기술과 맞는지 확인한다.
- [combatTimeline.ts](combatTimeline.ts) — 전투 준비·명중과 상태 효과의 시각을 공개 사건 구간에 연결한다.

## 이동·조준·감지

- [motion.ts](motion.ts) — 연속 좌표의 몸체 간격과 통과 가능성을 확인하고 한 보폭을 적분한다.
- [ground.ts](ground.ts) — 지면 높이와 머리 위 여유를 반영해 인접 칸을 잇는 지점을 구한다.
- [jump.ts](jump.ts) — 도약 키의 눌림·해제와 착지 직전 입력, 공중 조향을 처리한다.
- [mantle.ts](mantle.ts) — 닿을 수 있는 턱을 찾고 매달림과 올라서기 시각을 계산한다.
- [direct.ts](direct.ts) — 직선 차폐·근접 휘두르기 접촉 대상·폭발 범위를 판정한다.
- [projectile.ts](projectile.ts) — 조준 광선과 벽·지면·적 몸체의 충돌 순서를 찾는다.
- [skillPreview.ts](skillPreview.ts) — 현재 공개된 지형과 적으로 기술의 예상 범위와 불확실한 칸을 구한다.
- [distantBodies.ts](distantBodies.ts) — 멀리서 보이는 몸체 표본과 사선 위 윤곽을 계산한다.
- [scenery.ts](scenery.ts) — 먼 지형의 표현에 필요한 표면과 차폐 정보를 선별한다.
- [awareness.ts](awareness.ts) — 잠행 속도·소음과 노출 누적, 추격·수색 기억을 갱신한다.
- [sentry.ts](sentry.ts) — 병종별 시야각과 노출 표본으로 발견·목격·마지막 위치 수색을 판정한다.
- [orders.ts](orders.ts) — 대장 명령과 지원·포위 목적지, 지휘 상실 시 해제를 처리한다.
- [volley.ts](volley.ts) — 화살 발사·비행·충돌·피해와 공개할 투사체를 계산한다.
- [soar.ts](soar.ts) — 비행 적의 고도와 급강하·착지 위치를 계산한다.
- [guardian.ts](guardian.ts) — 거대 수호자의 공격 예고와 몸체 접촉, 균열·약점 판정을 다룬다.
- [pulse.ts](pulse.ts) — 파동과 마력구의 진행 위치, 위험 범위와 피격을 계산한다.

## 캠페인과 전장 배치

- [expedition.ts](expedition.ts) — 성채의 성소와 고갯길 지형을 만들고 전장에 진입시킨다.
- [village.ts](village.ts) — 성채 거점의 광장과 시작 위치를 배치한다.
- [rooms.ts](rooms.ts) — 영지의 지형 조각을 회전·반사해 연결하고 접근 가능성을 확인한다.
- [journal.ts](journal.ts) — 방문한 영지와 알려진 단서를 일지·지역 연결도·영지 지도로 구성한다.
- [stroll.ts](stroll.ts) — 지옥 마실 전편과 연습의 전장 선택, 다음 목표와 진입 성장을 연결한다.
- [court.ts](court.ts) — 종탑 중정의 단차·종·출구와 작동 뒤 상태를 만든다.
- [streets.ts](streets.ts) — 성문·시장의 길과 지붕을 배치하고 도개교를 내린다.
- [depths.ts](depths.ts) — 감옥·광산·일곱 문 등 심층 전장의 구조와 개방 결과를 만든다.
- [heart.ts](heart.ts) — 요새·심장의 지형을 만들고 장치와 수호자에 따라 길을 연다.
- [districts.ts](districts.ts) — 기존 전장에 외곽 통로와 경비를 합치고 개방 뒤 배치를 맞춘다.
- [fieldShape.ts](fieldShape.ts) — 규칙과 전장별 확장 대상, 외곽 지면과 통로의 형태를 정한다.
- [fieldPlan.ts](fieldPlan.ts) — 시드별 배치 후보의 보행 경로와 필수 목표를 검증해 승인된 지형을 고른다.
- [garrisons.ts](garrisons.ts) — 초소·순찰 부대와 보급품을 전장에 배치한다.
- [vaults.ts](vaults.ts) — 지붕과 보관소의 단차를 파고 경비와 물건을 놓는다.
- [vaultRewards.ts](vaultRewards.ts) — 종족과 보관소 조건에 맞는 전용 보상 장비를 만든다.
- [ledge.ts](ledge.ts) — 낙하·도약 검증용 마당의 시작 상태를 만든다.
