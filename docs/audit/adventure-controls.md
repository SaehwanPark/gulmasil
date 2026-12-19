# 3D 모험의 점프와 큰 지도 적용 범위

> 이 글은 규칙 55의 동작을 기록한다. 규칙 56부터의 큰 지도, 57부터의 점프와 구 저장의 경계는 [현재 적용표](scenario-coverage.md)를 따른다.

2026-12-18 · main `18d3e4b` · 2.96.0 · 정식 팩 `1.1.6.3.6.1-stroll.1` · 새 모험 규칙 55

[이전 조사](scenario-coverage.md)와 [#393](https://github.com/SaehwanPark/gulmasil/issues/393)의 결론을 연대기 도입 후의 새 게임에서 다시 확인한다. [6화 지옥 마실](../hell-stroll/README.md)과 연습 01~10을 1~5화 및 단기 테스트 2개와 비교한다. 클래식과 개발 팩은 제외한다.

[이동 계약](../../tests/legacyMovement.contract.test.ts)은 기존 일곱 모험 모두에서 이동 사격과 시선 변경을 허용하고 점프 명령은 거부하도록 명시한다. [플레이 가이드](../../public/manual/index.html)는 기존 모험의 Space 정지와 지옥 마실의 점프·큰 지도를 구분한다.

## 새 게임에서 확인한 차이

같은 규칙 55로 시작해도 시나리오에 따라 달라진다. 시드 `parity-1`, 직업 `warrior`, 한국어, 기본 설정으로 아래 각 ID를 별도 Chromium 컨텍스트에서 열었다. 정식 팩의 모험 18개를 모두 확인했다.

|대상|진행 중 Space|정지 중 및 진행 중 M|P 화면의 전장 지도 보기|점프 설정|잠행|
|---|---|---|---|---|---|
|1~3화 `deep_campaign`, `golden_abyss`, `forgotten_kingdom`|정지|안 열림|없음|없음|가능|
|4~5화 `mist_march`, `seven_citadels`|정지|안 열림|없음|없음|가능|
|테스트 `crypt_relic`, `deep_gauntlet`|정지|안 열림|없음|없음|가능|
|6화 `hell_stroll`|점프|열림|있음|있음|가능|
|연습 `practice_01`~`practice_10`|점프|열림|있음|있음|가능|

- [브라우저](../../e2e/shortScenario.ts)에서 테스트 모드를 켜고 `/?lang=ko&mode=adventure&hero=warrior&scenario=deep_campaign&seed=parity-1`의 ID를 교체한다. 시작 정지 화면에서 지도 버튼과 설정 항목을 확인하고 M을 누른다. 열리면 M으로 닫는다. P로 시작해 가상 시계 100ms 후 M을 반복한다. 진행 상태에서 Space를 누르고 100ms 뒤 정지창을 확인한다.
- [엔진 재생](../../src/application/clockReplay.ts)은 같은 시드로 각 입력을 독립 실행했다. 0ms에 `{"at":0,"command":"jump","down":true}`를 보내면 기존 7종은 입력 0에서 `unavailable`, 나머지 11종은 100ms에 공개 수직 속도 약 +2.8칸/초였다. `{"at":0,"command":"steer","yaw":0,"sneak":true}`를 보내면 18종 모두 100ms에 `sneaking=true`였다.

## 플레이어에게 혼란을 주는 두 곳

1. **보이지 않는 지도 키도 교환된다(P1).** 한 브라우저에서 6화의 전진 W·큰 전장 지도 M을 확인한 뒤 1화 도움말·설정에서 전진을 M으로 바꾸고 적용했다. 1화에는 큰 지도 항목이 없다. 6화를 다시 열면 전진 M·큰 지도 W가 되고 W로 실제 지도가 열렸다. [Settings](../../src/adventure/Settings.tsx) 57~66행은 항목만 숨기고 [rebind](../../src/adventure/options.ts)는 모든 동작을 교환해 공통 설정으로 저장한다. 같은 키를 교환한다는 규칙은 지키지만 영향을 받을 다른 화의 동작을 알 수 없다. 공통 설정을 유지한다면 적용 전에 숨은 동작과 바뀔 키를 표시하고 취소·재진입을 검증한다.
2. **점프가 없는 모험도 점프 후 은폐를 설명한다(P2).** 기존 7종 모두 잠행 안내에 점프와 착지 0.3초 설명이 있었다. 1화에서 도움말을 열어 직접 확인했다. [Settings](../../src/adventure/Settings.tsx) 36~37행의 정지 설명은 점프 가능 여부를 따르지만 잠행 문단은 잠행 지원만 검사한다. 한국어·영어에서 점프가 없으면 공격 후 은폐 설명만 남기고 Space 정지 설명과 맞추는 것이 좋다.

## 어디서 갈리는가

|기능|구현과 영향|
|---|---|
|점프·낙하·턱 잡기|[정식 팩](../../src/content/strollPack.ts)에서 전편과 연습에만 `adventureCourse`를 준다. [관찰·이동](../../src/application/experimentalClock.ts) 547·2235행, [점프 입력](../../src/application/jump.ts) 22행, [저장 복원](../../src/application/adventureSave.ts) 419행에서 이 조건을 쓴다. [브라우저](../../src/adventure/controller.ts) 693~699행은 점프를 지원하지 않으면 Space를 정지로 보낸다.|
|큰 지도·핀·입구·마지막 목격|[controller](../../src/adventure/controller.ts) 98·212·647·813행의 `fieldSigns`는 규칙 36 이상 전편·연습에서만 켜진다. [정지창](../../src/adventure/Adventure.tsx) 334~341행에서 M 버튼과 별도로 접이식 지도는 [확장 전장 목록](../../src/application/fieldShape.ts)을 검사한다. 조준 중 Tab은 별개의 전술 지도다.|
|미니맵과 위협|[MapPanel](../../src/adventure/Adventure.tsx) 115~174행은 양쪽 모두 13×13 범위에 방문 지형과 길 안내를 그린다. 기존 모험은 방문 칸 위의 가시 적만 점으로 표시한다. 전편·연습은 [직접 목격](../../src/adventure/sightings.ts)으로 현재와 마지막 위치를 구별하고 위협 명단도 거른다.|
|공통 전투와 전용 전투|[잠행·소리](../../src/application/awareness.ts), [거리 보정과 근접 보상](../../src/application/clockRules.ts)은 규칙 버전으로 열리며 이동 사격도 공통이다. [방향별 경계·수색](../../src/application/sentry.ts)과 [화살 오인 사격](../../src/application/volley.ts)은 각각 규칙 37·47부터 [수비대 조건](../../src/application/stroll.ts)도 필요하다. [전장 장비·직업](../../src/content/heroes.ts)도 따로 고른다.|

## 확대할 때 확인할 순서

1. 큰 지도부터 독립적으로 열 수 있다. `fieldSigns`를 일괄 활성화하면 적 목격과 위협 명단까지 바뀐다. [지도](../../src/adventure/FieldMap.tsx)의 계단·조우·유물 표시 외에 분기 관문과 거점, 영지의 알려진 목적지를 구별해야 한다. 다른 관문으로 돌아왔을 때 최초 방문 칸과 이번 진입점, 핀 초기화, 미탐색 정보, 정지·초점 복귀를 확인한다.
2. 점프는 기존 Space 사용자와 이전 저장의 입력을 어떻게 유지할지 먼저 정한다. [은광 지름길](../hell-stroll/VALIDATION.md#은광의-지름길)에서 일반 보행 10걸음과 장화 3걸음의 차이, 가시·봉인 우회, 착지와 공중 저장 복원, 지상 완주를 비교한다. 전장 배치를 선택하는 [startAdventure](../../src/application/experimentalClock.ts)에 기존 지형을 다른 코스로 등록하면 시작 동작도 바뀔 수 있다.

## 검증 범위

- `npm run quality` 통과. `npx vitest run tests/legacyMovement.contract.test.ts` 21개 통과. 은광 비교는 적을 제외하고 지형을 공개한 진단이다.
- `.agents/check.sh browser e2e/atlas.spec.ts e2e/adventure.spec.ts e2e/options.spec.ts --workers=1` 새 빌드에서 21개 통과. 핀·확대·포인터 잠금·공중 경로는 해당 대표 전장으로 한정한다.
- 18종 대조는 첫 장면의 입력과 관찰 범위다. 전투별 피해·수색은 코드 경로를 확인했다. 모든 분기의 완주, 구 저장 전체, 타 브라우저와 배포 사이트는 재검증하지 않았다. [이번 감사](https://github.com/SaehwanPark/gulmasil/pull/491)는 문서만 변경한다.
