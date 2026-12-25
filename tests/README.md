# 게임 계약과 회귀 검사

[프로젝트](../README.md)

저장소 루트에서 `pnpm test`로 Vitest를 실행한다. 예를 들어 `pnpm exec vitest run tests/legacyMovement.contract.test.ts`는 이전 모험의 이동 계약만 확인한다. 순수 규칙은 [엔진](../src/engine/README.md), 모드 간 동작은 [실제 세션](../src/application/README.md)으로 확인한다. 키보드와 화면 배치는 [브라우저 검사](../e2e/README.md)에서 다룬다.

- [fixtures](fixtures/README.md) — 반복해서 쓰는 초기 장면과 공개 입력 기록을 모은다.

## 실행 경계와 저장

- [agentGuides.test.ts](agentGuides.test.ts) — 저장소 지침과 스킬의 등록·참조 오류를 검출하는지 확인한다.
- [engineVersion.contract.test.ts](engineVersion.contract.test.ts) — 패키지·잠금 파일과 런에 기록되는 엔진 버전이 일치하는지 확인한다.
- [launch.contract.test.ts](launch.contract.test.ts) — 주소·모드·직업을 검증하고 지원하지 않는 팩 조합을 거부한다.
- [language.contract.test.ts](language.contract.test.ts) — 한영 치환 변수와 팩 정의 ID, 과거 저장의 표시 문구를 대조한다.
- [classicAdapters.contract.test.ts](classicAdapters.contract.test.ts) — 같은 클래식 입력의 CLI·MCP·세션 결과와 거부를 비교한다.
- [classicTurnBoundary.contract.test.ts](classicTurnBoundary.contract.test.ts) — 무료 전이와 턴 소비, 승리·사망 시점의 경계를 검증한다.
- [adventureContent.contract.test.ts](adventureContent.contract.test.ts) — 생성 지점 연결과 모험용 적의 외형, 이전 팩 호환을 확인한다.
- [adventureCampaigns.contract.test.ts](adventureCampaigns.contract.test.ts) — 장기 캠페인의 전투·보상·관문과 중간 복원 후 완주를 재생한다.
- [adventureSave.contract.test.ts](adventureSave.contract.test.ts) — 행동 도중·정지·보상 저장과 잘못된 시각·규칙의 거부를 검증한다.
- [experimentalClock.contract.test.ts](experimentalClock.contract.test.ts) — 준비·판정·회복의 순서와 논리 시각, 이전 모험 규칙을 대조한다.
- [clockMcp.contract.test.ts](clockMcp.contract.test.ts) — MCP의 모험 재개·명령 묶음·관찰이 직접 재생과 같은지 검사한다.
- [longReplay.contract.test.ts](longReplay.contract.test.ts) — 입력 개수·시간·문자열 크기 한도를 구분하고 긴 재생을 검증한다.
- [mcpPlayerEvents.contract.test.ts](mcpPlayerEvents.contract.test.ts) — 숨은 적의 움직임이 공개 사건·커서와 기록에 새지 않는지 확인한다.
- [mcpEquipmentPreview.contract.test.ts](mcpEquipmentPreview.contract.test.ts) — MCP의 장비 후보와 장착 예상값을 공개 관찰과 비교한다.
- [runHistory.contract.test.ts](runHistory.contract.test.ts) — 탐험 기록의 이관·순위·사망 원인과 오류 처리를 확인한다.

## 클래식과 공통 RPG

- [phase0.contract.test.ts](phase0.contract.test.ts) — 한 층에서 시드 재현·이동·세션의 초기 계약을 검사한다.
- [phase1.contract.test.ts](phase1.contract.test.ts) — 여러 층의 계단 이동과 탐험 진행·보존을 확인한다.
- [phase2.contract.test.ts](phase2.contract.test.ts) — 기술·상태 효과·조준의 정의 검증과 전술 전이를 확인한다.
- [phase3.contract.test.ts](phase3.contract.test.ts) — 유물 회수·탈출 조건과 선택 조우를 검사한다.
- [phase4.contract.test.ts](phase4.contract.test.ts) — 직업별 초기 상태와 정책 시뮬레이션을 비교한다.
- [classesGear.contract.test.ts](classesGear.contract.test.ts) — 직업 분화, 특화 장비와 보스 보상의 관계를 검증한다.
- [experience.contract.test.ts](experience.contract.test.ts) — 누적 XP의 레벨 경계·다중 승급과 모험 관찰·복원을 대조한다.
- [combatModel.contract.test.ts](combatModel.contract.test.ts) — 능력치와 무기 유형에 따른 위력·기본 사격을 검사한다.
- [aoeCombat.contract.test.ts](aoeCombat.contract.test.ts) — 범위 기술의 대상·피해와 조준 결과를 대조한다.
- [bossRoleHud.contract.test.ts](bossRoleHud.contract.test.ts) — 적 역할·정예 특성과 보스 예고가 주는 대응 기회를 확인한다.
- [packsAndBosses.contract.test.ts](packsAndBosses.contract.test.ts) — 시드별 몬스터 무리·정예·구역 보스 배치를 검사한다.
- [finiteRespawn.contract.test.ts](finiteRespawn.contract.test.ts) — 유한 재출현·반복 보상과 자동 행동 중단을 확인한다.
- [skillProgression.contract.test.ts](skillProgression.contract.test.ts) — 다중 승급의 학습 대기열과 기술 슬롯 교체 제약을 확인한다.
- [equipmentPreview.contract.test.ts](equipmentPreview.contract.test.ts) — 장착 미리보기를 실제 교체 후 자원·효과와 대조한다.
- [eliteEquipmentDepth.contract.test.ts](eliteEquipmentDepth.contract.test.ts) — 정예 드롭이 진행 단계에 맞는 정의를 쓰는지 확인한다.
- [lootAffix.contract.test.ts](lootAffix.contract.test.ts) — 같은 장비 정의로 생성한 인스턴스의 접사와 재현성을 검사한다.
- [forgeEconomy.contract.test.ts](forgeEconomy.contract.test.ts) — 분해량과 제작 비용·횟수, 중복 장비와 실패 시 보존을 확인한다.
- [shopEconomy.contract.test.ts](shopEconomy.contract.test.ts) — 상점 배치·골드·구매와 판매, 재고 변화를 검사한다.
- [majorRewardSelection.contract.test.ts](majorRewardSelection.contract.test.ts) — 주요 보상 이력에 따른 후보 선택과 중복 방지를 확인한다.
- [campaignRewardDesign.contract.test.ts](campaignRewardDesign.contract.test.ts) — 캠페인별 보상 풀과 고유 장비의 저작 조건을 검사한다.
- [lootQaRepeatWeighting.contract.test.ts](lootQaRepeatWeighting.contract.test.ts) — 반복 가중치 비교에서 바뀌는 항목과 보존되는 보너스를 구분한다.
- [playtestExperienceMetrics.contract.test.ts](playtestExperienceMetrics.contract.test.ts) — 같은 관찰과 새로 제시된 보상의 집계 단위를 확인한다.
- [playtestCitadelRoute.contract.test.ts](playtestCitadelRoute.contract.test.ts) — 분기 귀환 뒤 같은 경로에 갇히지 않는지 정책 선택을 확인한다.

## 시나리오와 배치

- [c1RelationalEncounters.contract.test.ts](c1RelationalEncounters.contract.test.ts) — 조우 간 참조와 가변 배치, 선택 위험의 유효성을 검사한다.
- [c2RewardsAndUniques.contract.test.ts](c2RewardsAndUniques.contract.test.ts) — 보상 풀 참조와 고유 장비의 효과·진행을 확인한다.
- [c3NonlinearGraph.contract.test.ts](c3NonlinearGraph.contract.test.ts) — 관문 그래프의 인장 조건·도달 가능성과 저장 일관성을 대조한다.
- [zoneMapgen.contract.test.ts](zoneMapgen.contract.test.ts) — 구역별 생성과 적·지형 분포의 시드 불변식을 검사한다.
- [forgottenKingdomA0.contract.test.ts](forgottenKingdomA0.contract.test.ts) — 잊힌 왕국의 대표 분기·합류와 곁길을 검증한다.
- [forgottenKingdomA1.contract.test.ts](forgottenKingdomA1.contract.test.ts) — 잊힌 왕국 전체 지역의 연결·적·고유 보상을 확인한다.
- [goldenAbyssB0.contract.test.ts](goldenAbyssB0.contract.test.ts) — 황금의 심연 대표 4층에서 조우와 보상 진행을 검증한다.
- [goldenAbyssB1.contract.test.ts](goldenAbyssB1.contract.test.ts) — 다섯 구역 20층의 구성과 보스·고유 보상을 검사한다.
- [sevenCitadelsD0.contract.test.ts](sevenCitadelsD0.contract.test.ts) — 성채 순서와 거점·인장 관문의 대표 경로를 대조한다.
- [sevenCitadelsD1.contract.test.ts](sevenCitadelsD1.contract.test.ts) — 일곱 군주와 마왕의 성, 강화 도전의 전역 조건을 검증한다.
- [expedition.contract.test.ts](expedition.contract.test.ts) — 성채 퇴각·재입장과 강화 제단에 따른 최종 도전을 확인한다.
- [pass.contract.test.ts](pass.contract.test.ts) — 고갯길 양쪽 진입과 성소·퇴로의 연결을 검사한다.
- [sanctuary.contract.test.ts](sanctuary.contract.test.ts) — 성소 단상의 군주와 양측 진입·퇴각 경로를 확인한다.
- [village.contract.test.ts](village.contract.test.ts) — 거점 거래·제작 소진이 재방문과 복원 뒤에도 유지되는지 확인한다.
- [rooms.contract.test.ts](rooms.contract.test.ts) — 회전·반전한 지형의 연결, 배치 실패와 재시도를 검사한다.
- [march.contract.test.ts](march.contract.test.ts) — 영지의 첫 봉인·편도 경계와 영주를 거치는 경로를 확인한다.
- [journal.contract.test.ts](journal.contract.test.ts) — 지도와 일지 단서의 발견 조건·영지 연결을 대조한다.
- [settlements.contract.test.ts](settlements.contract.test.ts) — 안전 이동의 출발지·방문 기록과 제한을 검증한다.
- [survey.contract.test.ts](survey.contract.test.ts) — 수문·봉인과 숨은 관문이 공개 관찰에 주는 영향을 확인한다.
- [forest.contract.test.ts](forest.contract.test.ts) — 숲의 사선과 은폐, 왕실 납골당 기둥을 벗어났을 때의 식별과 대상 지정을 확인한다.
- [boots.contract.test.ts](boots.contract.test.ts) — 부유 장화로 이동 가능한 단차와 공개 경로가 일치하는지 확인한다.

## 모험 시간·이동·전투

- [clockArea.contract.test.ts](clockArea.contract.test.ts) — 광역 조준의 범위·벽 차폐와 시전 중 위치 변화를 확인한다.
- [clockAuto.contract.test.ts](clockAuto.contract.test.ts) — 자동 탐색·줍기·회복과 위험 감지 중단을 검사한다.
- [clockLoot.contract.test.ts](clockLoot.contract.test.ts) — 자동 장착 기준과 만석 정지·교환·포기 순서를 대조한다.
- [clockPack.contract.test.ts](clockPack.contract.test.ts) — 물약 사용과 정지 중 거래·학습의 시간 비용을 확인한다.
- [clockRanged.contract.test.ts](clockRanged.contract.test.ts) — 준비 중 사선을 잃거나 벽에 가린 원거리 공격을 검사한다.
- [clockTravel.contract.test.ts](clockTravel.contract.test.ts) — 층 이동 시 동결되는 적과 계속되는 플레이어 일정을 구분한다.
- [combatTimeline.contract.test.ts](combatTimeline.contract.test.ts) — 공개 사건 구간과 최근 전투 시각의 보존 한도를 확인한다.
- [experimentalRespawn.contract.test.ts](experimentalRespawn.contract.test.ts) — 모험 시계의 재출현 시점·시야와 예산을 확인한다.
- [direct.contract.test.ts](direct.contract.test.ts) — 근접 공격의 준비·회복과 몸체 접촉 순서를 검사한다.
- [primary.contract.test.ts](primary.contract.test.ts) — 기본 공격 유지·반복·해제에 따른 명중 주기와 방향을 대조한다.
- [motion.contract.test.ts](motion.contract.test.ts) — 연속 이동의 시간 분할, 충돌과 벽을 따른 이동을 확인한다.
- [ground.contract.test.ts](ground.contract.test.ts) — 경사·계단·절벽과 천장 통과, 중간 저장 위치를 검사한다.
- [elevation.contract.test.ts](elevation.contract.test.ts) — 지면 높이가 시야·화살·광역 위험을 가리는지 확인한다.
- [distantBodies.contract.test.ts](distantBodies.contract.test.ts) — 거리 경계와 가려진 몸체가 관찰과 조준에 드러나는 조건을 확인한다.
- [scenery.contract.test.ts](scenery.contract.test.ts) — 원경과 탐색 정보를 구분하고, 벽 가까이에서 왕복할 때 평면·입체 전환과 제거를 검사한다.
- [legacyMovement.contract.test.ts](legacyMovement.contract.test.ts) — 규칙 55의 이동 사격·점프 거부, 새 원정의 도약·공중 저장과 은광 왕복를 검사한다.
- [jump.contract.test.ts](jump.contract.test.ts) — 공중 저장·운동량과 입력 유지·선입력의 경계를 확인한다.
- [ledge.contract.test.ts](ledge.contract.test.ts) — 추락 방지와 공중 발자취, 착지 때 한 번만 발동하는 효과를 검사한다.
- [mantle.contract.test.ts](mantle.contract.test.ts) — 턱 잡기·놓기·올라서기의 입력과 복원을 대조한다.
- [flight.contract.test.ts](flight.contract.test.ts) — 급강하 예고의 고정 위치와 공중 표적의 높이 조준을 확인한다.
- [pursuit.contract.test.ts](pursuit.contract.test.ts) — 연속 거리와 시야 경계에서 추격·공격·기억이 바뀌는지 확인한다.
- [alertSearch.contract.test.ts](alertSearch.contract.test.ts) — 원거리 피격자·목격자의 수색과 안전 행동 제한을 검사한다.
- [hearing.contract.test.ts](hearing.contract.test.ts) — 벽과 모서리의 소음 감쇠, 숨은 적의 조사 정보 보호를 확인한다.
- [quietApproach.contract.test.ts](quietApproach.contract.test.ts) — 잠행 전환과 행동 준비가 이동 시점·속도에 주는 영향을 검사한다.
- [loadout.contract.test.ts](loadout.contract.test.ts) — 물약·입력 슬롯의 독립 소모와 예약·취소·잘못된 배정을 확인한다.

## 지옥 마실

- [court.contract.test.ts](court.contract.test.ts) — 중정 양쪽 지상로와 종·보급·북문 상태를 확인한다.
- [streets.contract.test.ts](streets.contract.test.ts) — 성문·시장 지붕과 잠금의 우회 방지, 실패 뒤 복귀를 검사한다.
- [districts.contract.test.ts](districts.contract.test.ts) — 전장 확장 시 배치 충돌·고립·목표 단절과 이전 입력 호환을 검사한다.
- [vaults.contract.test.ts](vaults.contract.test.ts) — 두 단 도약·턱·보관소 보상과 복귀 중 저장을 확인한다.
- [companies.contract.test.ts](companies.contract.test.ts) — 규칙 버전별 부대 배치와 과거 중정 입력을 대조한다.
- [garrison.contract.test.ts](garrison.contract.test.ts) — 전편·연습의 수비대와 보급, 규칙별 배치를 비교한다.
- [orders.contract.test.ts](orders.contract.test.ts) — 대장 집결·측면 공격·지휘 상실과 비공개 부대를 확인한다.
- [guardian.contract.test.ts](guardian.contract.test.ts) — 대형 수호자의 이동·공격 예고와 착지 시점을 검사한다.
- [pulse.contract.test.ts](pulse.contract.test.ts) — 충격파와 마력구의 높이별 회피·피격과 복원을 확인한다.
- [sentry.contract.test.ts](sentry.contract.test.ts) — 병종별 시야, 노출 누적과 엄폐 후 수색을 검사한다.
- [strollPlayer.contract.test.ts](strollPlayer.contract.test.ts) — 제한된 지각·반응 정책의 재현과 진단용 관찰 분리를 확인한다.
- [strollCompare.contract.test.ts](strollCompare.contract.test.ts) — 비교 실행의 시드·배치·정책 조건과 분기 판정을 검사한다.

## 화면에 전달하는 정보

- [camera.contract.test.ts](camera.contract.test.ts) — 화면과 칸의 변환·카메라 중심·경계 처리를 확인한다.
- [inputMode.contract.test.ts](inputMode.contract.test.ts) — 키 입력 모드와 대상 후보 순서·선택·취소를 검사한다.
- [messageLog.contract.test.ts](messageLog.contract.test.ts) — 사건 필터와 새 발견·현재 시야 요약을 검증한다.
- [uiStress.contract.test.ts](uiStress.contract.test.ts) — 큰 지도와 많은 UI 항목에서 좌표·선택 처리를 확인한다.
- [visualRegistry.contract.test.ts](visualRegistry.contract.test.ts) — 텍스처 키와 실제 애셋 경로의 무결성을 대조한다.
- [feel.contract.test.ts](feel.contract.test.ts) — 공격 재질·동작과 타격 반응의 시작·종료를 확인한다.
- [models.contract.test.ts](models.contract.test.ts) — 아이템 모형 크기와 장비 외형 구분을 검사한다.
- [options.contract.test.ts](options.contract.test.ts) — 재지정 키와 동작 감소·음향 설정을 확인한다.
- [guidance.contract.test.ts](guidance.contract.test.ts) — 미발견 관문이 경로 안내와 연결도에 새지 않는지 검사한다.
- [sightings.contract.test.ts](sightings.contract.test.ts) — 마지막 목격의 소멸 시간과 공개 처치에 따른 삭제를 확인한다.
- [skillCues.contract.test.ts](skillCues.contract.test.ts) — 기술별 동작·빛·음향이 실제 발동과 맞는지 검사한다.
- [sky.contract.test.ts](sky.contract.test.ts) — 위치와 지형에 따라 성채 원경이 가려지는지 확인한다.
- [threats.contract.test.ts](threats.contract.test.ts) — 겹친 위험 예고와 보스 재생 정보를 정렬·표시하는 조건을 검사한다.
- [walk.contract.test.ts](walk.contract.test.ts) — 이동·피격 보간과 시야 이탈 후 이전 동작 정리를 확인한다.
