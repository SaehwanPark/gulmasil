# 실행 도구와 재현 진입점

[프로젝트](../README.md)

저장소 루트에서 실행한다. 게임 명령은 [애플리케이션 세션](../src/application/README.md)에 보낸다. 플레이어 관찰을 쓰는 정책, 경로를 제공한 진단, 실행 뒤 내부 상태 집계를 구분한다. [시나리오 감사](../docs/audit/scenario-coverage.md)와 [지옥 마실 실험 절차](../docs/hell-stroll/EXPERIMENTS.md)에 재현 조건이 있다.

- [stroll](stroll/README.md) — 전장별 정책·경로·계측을 구현한다.
- `node --import tsx tools/chronicleAudit.ts --stdio`는 [모험 30개·클래식 20개 완주](../docs/audit/chronicle.md)와 선택 보상 생략·장비 제한을 비교한다. 옵션을 빼면 외부 CLI와 MCP 대조만 생략한다. [새 지형 비교](../docs/audit/remaster-routes.md)에서 `comparison: "step"`은 최초 실패 조건을 유지한 재생이다.
- `node --import tsx tools/scenarioAudit.ts`는 모험 18종의 복원과 완주를 검사한다. `--stdio`로 CLI와 MCP를 대조하고 `capture`와 `check`로 [버전 간 저장과 입력](../docs/audit/remaster-compat.md)을 검증한다.
- `node --import tsx tools/strollReplay.ts hell_stroll orc bonus route-1 clear`는 보상 경유 전편을 재생한다.

## 명령과 정책

- [cli.ts](cli.ts) — pnpm run cli로 받은 클래식 행동을 파싱하고 세션의 결과를 출력한다.
- [virtual-clock.ts](virtual-clock.ts) — pnpm run experiment:clock에서 모험 입력과 시각·저장을 읽고 공개 관찰을 출력한다.
- [mcp-server.ts](mcp-server.ts) — pnpm run mcp로 두 모드의 세션·명령·저장·사건 조회를 stdio에 제공한다.
- [player-ascii-map.ts](player-ascii-map.ts) — 플레이어에게 알려진 지도만 문자 격자로 표현한다.
- [playtest.ts](playtest.ts) — pnpm run playtest에서 클래식 정책의 행동을 고르고 진행·보상 결과를 집계한다.
- [clock-audit.ts](clock-audit.ts) — pnpm run audit:clock에서 모험 정책·시드·지연·규칙별 입력과 결과를 기록한다.
- [clockPolicy.ts](clockPolicy.ts) — 공개 관찰에서 고른 행동을 조준·이동·관리 명령으로 바꿔 모험을 실행한다.

## 계약과 캠페인 비교

- [distance/run.ts](distance/run.ts) — 같은 관찰과 시점을 여러 버전의 렌더러에 보내 [거리별 화면·프레임 간격·그리기 비용](../docs/audit/distance-final.md)을 비교한다.
- [check-agents.ts](check-agents.ts) — 저장소 스킬 등록과 지침의 로컬 참조·pnpm 실행 예시를 검사한다.
- [check-tsdoc.ts](check-tsdoc.ts) — 추적 TypeScript 함수와 선언의 TSDoc 연결을 경로별로 검사한다. [사용법과 기준](../docs/audit/function-docs.md)
- [check-quality.ts](check-quality.ts) — TypeScript 프로그램에서 품질 규범 위반 후보를 찾아 기준표와 대조한다.
- [classic-enemy-trace.ts](classic-enemy-trace.ts) — 클래식 정책의 결정별 상태·관찰을 기록해 버전 간 차이를 추적한다.
- [chronicleAudit.ts](chronicleAudit.ts) — 정규 화별 공개 입력과 중간 저장, 구간별 시간 또는 턴, 종료 사유를 한 실행당 한 줄의 JSON으로 출력한다.
- [verifyAdventure.ts](verifyAdventure.ts) — 모험의 입력 저장과 브라우저 상태 저장을 각각 복원해 전체 재생과 대조한다.
- [verifyTransport.ts](verifyTransport.ts) — CLI와 stdio MCP에 별도 프로세스로 입력을 보내고 관찰·공개 사건을 확인한다.
- [scenarioAudit.ts](scenarioAudit.ts) — 정식 모험별 입력·브라우저 저장과 공개 세션 재생의 종료 결과를 대조한다.
- [remasterAudit.ts](remasterAudit.ts) — `scenarioAudit.ts capture` 출력을 표준 입력으로 받아 [시작 배치와 세 장면의 교전](../docs/audit/remaster-action.md)을 같은 간격으로 측정한다.
- [loot-qa.ts](loot-qa.ts) — 보상 가중치와 기준 콘텐츠를 바꿔 캠페인별 장비 결과를 집계한다.
- [expeditionAudit.ts](expeditionAudit.ts) — 폭풍 성채의 능선과 골짜기를 통과하며 교전·퇴각과 입력을 기록한다.
- [marchAudit.ts](marchAudit.ts) — 영지 경로의 결과를 계측하고 MCP 재생과 저장 복원을 대조한다.
- [marchRoute.ts](marchRoute.ts) — 첫 봉인과 북부 경로를 지정해 영지의 이동·교전·탈출 입력을 만든다.
- [surveyRoute.ts](surveyRoute.ts) — 미리 아는 경로에서 측량도·주민 정보와 관문 방문 순서를 비교한다.

## 지옥 마실 실행기

- [strollAudit.ts](strollAudit.ts) — 마지막 전장의 이동·회피 정책별 노출과 사격·생존을 비교한다.
- [strollBalance.ts](strollBalance.ts) — 전편·연습의 직업·이전 종족과 경로별 시간·장비·피해·처치를 요약한다.
- [strollBrowser.ts](strollBrowser.ts) — 지정한 서버의 Chromium 초기 진입과 이동 중 렌더링 시간을 측정한다.
- [strollCompare.ts](strollCompare.ts) — 실행 계획과 기준 결과를 읽어 같은 조건의 쌍과 최초 분기를 비교한다.
- [strollFields.ts](strollFields.ts) — 여러 시드의 전장 배치와 보급·지형·보행 경로의 차이를 집계한다.
- [strollHistory.ts](strollHistory.ts) — 구 버전의 전편 저장·입력을 내보내거나 현행 엔진과 재생 결과를 대조한다.
- [strollPlayer.ts](strollPlayer.ts) — 검증한 전장·직업(이전 종족 포함)·정책·시드로 단일 제약 정책을 실행한다.
- [strollReplay.ts](strollReplay.ts) — 입력을 CLI와 MCP로 재생해 공개 관찰·사건과 전편 전환별 복원을 확인한다.
- [strollRoute.ts](strollRoute.ts) — 경로별 전편·연습 실행의 요약·입력 또는 사후 전투 분석을 출력한다.
- [strollSorties.ts](strollSorties.ts) — 보관소 진입과 복귀로를 바꿔 경비 접촉과 이동 결과를 비교한다. 시드 앞에 `--guarded`를 붙이면 귀환 도중의 정체에 대응한다. 전편에서는 `node --import tsx tools/strollReplay.ts hell_stroll fire_elemental rush court-1 guarded`로 재생한다.
- [strollVault.ts](strollVault.ts) — 중정의 다락에 접근하는 여러 경로에서 장비 회수와 귀환을 확인한다.
- [strollWatch.ts](strollWatch.ts) — 고정 입력을 다시 실행해 발견·추격·수색과 실제 이탈 시간을 구분한다.
