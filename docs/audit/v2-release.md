# 3D 모험 리마스터 출시 검증

2026-12-19 · [총괄 #492](https://github.com/SaehwanPark/gulmasil/issues/492) · [최종 검증 #506](https://github.com/SaehwanPark/gulmasil/issues/506) · 2.124.4 · 팩 `1.1.6.3.6.1-stroll.1` · 모험 규칙 83

[18종 적용표](scenario-coverage.md) · [전후 교전과 영상](remaster-action.md) · [구판 저장과 재생](remaster-compat.md) · [직업과 경로별 실패 사례](remaster-routes.md) · [2.0.0 출시 당시 기록](#모험-mvp-출시-판정)

**판정**. 새 모험 18종 모두 지상으로 승리했다. 1~5화와 단기 두 편의 새 지형에서 점프, 특정 장비와 선택 보상 없이도 필수 목표를 달성하는 경로가 있다. 이동과 전투 조건이 바뀌면 같은 전략으로도 사망할 수 있다. 실제 브라우저 조작과 사람의 체감은 구분한다.

## 무엇을 비교했나

|질문|결과와 범위|
|---|---|
|처음부터 끝까지 같은 키를 쓰는가|정규 6화·단기 2종·연습 10곳에서 P 정지, M 큰 지도, Space 점프, 지점 조준 중 Tab 전술 지도다. 1~5화와 단기의 규칙 56 이하 저장은 Space로도 정지한다. 6화의 별도 종족과 부대·승급을 다른 모험에 넣지 않았다.|
|지형을 읽고 움직일 이득이 있는가|[같은 방패 전사와 시드](remaster-action.md#세-교전의-전후-비교)에서 납골당은 공격 사이 이동 6/23→14/26, 피격량 21→9, 다음 목표까지 10.7초 증가다. 뼈 외곽은 11/33→6/25, 36→15, 8.6초 감소다. 두 표본 모두 동시 위협 최대 2→3이다.|
|우회와 단축의 차이는 무엇인가|[시련 travel-1](gauntlet.md)에서 궁수를 공격하며 도랑을 뛰면 8.9초, 공격 없이 옆길로 걸으면 13.4초에 같은 HP 32로 탈출한다. [은광](march-seals.md)은 보행 10걸음·장화 3걸음과 점프 경로를 따로 확인했다.|
|성장과 분기를 지켰는가|[연대기](remaster-routes.md#다섯-직업의-연대기)의 모험 30건은 구판 조건 그대로 26승·4사망, 해당 네 건의 보행 또는 반응 시점 변경 후 30승이다. 선택 보상을 생략해도 30승이다. 새 [왕국 14경로](kingdom-crown.md)·[영지의 두 성문](march-north.md)·[네 인장 조합](citadel-throne.md)은 관문 직전과 직후의 저장을 포함해 검사했다.|
|전편과 연습은 그대로인가|6화와 연습 10곳의 기준 입력과 탈출 시각·종료 난수는 동일했다. 보이지 않는 적과 발사자의 공개 정보는 줄었다. 전편 세 종족과 다섯 직업의 지정 경로에서 직행·강화 생략·성소와 회랑 장비 획득이 각각 56승이다. [경비를 보고 대응](remaster-routes.md#경비에게-막혔을-때의-대조)하면 열 전장의 장착·포기 귀환 2,240회가 모두 성공했다.|
|기록을 이어갈 수 있는가|[2.96.0 원본 18종](remaster-compat.md)에서 입력 17,769개와 사건 19,847개를 대조했다. 전체 입력·중간 기록·브라우저 저장 모두 원래 규칙으로 승리했다. 클래식은 시나리오별 세 버전의 구 저장 18개와 새 게임 6개의 승리 턴이 같았다. 순위는 단기와 연습을 포함해 규칙별로 구분한다.|

## 완료 근거

|이슈|PR|결과|
|---|---|---|
|[#493](https://github.com/SaehwanPark/gulmasil/issues/493)|[#507](https://github.com/SaehwanPark/gulmasil/pull/507)|[2.96.0 기준선](remaster.md)과 새 규칙의 경계|
|[#494](https://github.com/SaehwanPark/gulmasil/issues/494)|[#508](https://github.com/SaehwanPark/gulmasil/pull/508)|[지도·키 교환](remaster-compat.md#조작과-거부), 현재 입구와 직접 목격한 적|
|[#495](https://github.com/SaehwanPark/gulmasil/issues/495)|[#509](https://github.com/SaehwanPark/gulmasil/pull/509)|[도약·턱·은광 입력](remaster.md), 자동 보행은 지상 경로 유지|
|[#496](https://github.com/SaehwanPark/gulmasil/issues/496)|[#510](https://github.com/SaehwanPark/gulmasil/pull/510)|[감지·수색과 화살](remaster.md), [타격 영상](remaster-action.md#실제-입력과-타격-반응)|
|[#497](https://github.com/SaehwanPark/gulmasil/issues/497)|[#511](https://github.com/SaehwanPark/gulmasil/pull/511)|[생성·도달 검사](remaster-layouts.md), 선형 층과 분기 지역의 배치 분리|
|[#498](https://github.com/SaehwanPark/gulmasil/issues/498)|[#512](https://github.com/SaehwanPark/gulmasil/pull/512)|[첫 납골당](ossuary.md), 야생견과 석관 뒤 우회|
|[#499](https://github.com/SaehwanPark/gulmasil/issues/499)|[#513](https://github.com/SaehwanPark/gulmasil/pull/513)|[묘지 정면과 측면](remaster-layouts.md), 첫 출정과 네 번째 출정|
|[#500](https://github.com/SaehwanPark/gulmasil/issues/500)|[#514](https://github.com/SaehwanPark/gulmasil/pull/514) · [#515](https://github.com/SaehwanPark/gulmasil/pull/515) · [#516](https://github.com/SaehwanPark/gulmasil/pull/516)|[회랑](deep-remaster.md) → [포자 동굴](fungal-cavern.md) → [성소](sanctum.md)|
|[#501](https://github.com/SaehwanPark/gulmasil/issues/501)|[#517](https://github.com/SaehwanPark/gulmasil/pull/517) · [#518](https://github.com/SaehwanPark/gulmasil/pull/518) · [#519](https://github.com/SaehwanPark/gulmasil/pull/519)|[광산과 도시](golden-mine.md) → [미궁과 금고](royal-vaults.md) → [보고](gold-treasury.md)|
|[#502](https://github.com/SaehwanPark/gulmasil/issues/502)|[#521](https://github.com/SaehwanPark/gulmasil/pull/521) · [#522](https://github.com/SaehwanPark/gulmasil/pull/522) · [#523](https://github.com/SaehwanPark/gulmasil/pull/523)|[광산과 묘지](kingdom-fork.md) → [호수·도시·병영](kingdom-crossing.md) → [왕의 성채](kingdom-crown.md)|
|[#503](https://github.com/SaehwanPark/gulmasil/issues/503)|[#524](https://github.com/SaehwanPark/gulmasil/pull/524) · [#526](https://github.com/SaehwanPark/gulmasil/pull/526) · [#527](https://github.com/SaehwanPark/gulmasil/pull/527)|[숲](march-scout.md) → [세 봉인](march-seals.md) → [산맥·요새·영주의 성](march-north.md)|
|[#504](https://github.com/SaehwanPark/gulmasil/issues/504)|[#528](https://github.com/SaehwanPark/gulmasil/pull/528) · [#529](https://github.com/SaehwanPark/gulmasil/pull/529) · [#530](https://github.com/SaehwanPark/gulmasil/pull/530) · [#532](https://github.com/SaehwanPark/gulmasil/pull/532) · [#533](https://github.com/SaehwanPark/gulmasil/pull/533) · [#534](https://github.com/SaehwanPark/gulmasil/pull/534) · [#535](https://github.com/SaehwanPark/gulmasil/pull/535) · [#536](https://github.com/SaehwanPark/gulmasil/pull/536)|[일곱 공성전과 옥좌](citadel-throne.md), 네 인장과 추가 도전|
|[#505](https://github.com/SaehwanPark/gulmasil/issues/505)|[#537](https://github.com/SaehwanPark/gulmasil/pull/537) · [#538](https://github.com/SaehwanPark/gulmasil/pull/538)|[성배를 들고 귀환](crypt-relic.md), [인장을 들고 전진](gauntlet.md)|
|[#506](https://github.com/SaehwanPark/gulmasil/issues/506)|[#539](https://github.com/SaehwanPark/gulmasil/pull/539) · [#540](https://github.com/SaehwanPark/gulmasil/pull/540) · [#541](https://github.com/SaehwanPark/gulmasil/pull/541) · [#543](https://github.com/SaehwanPark/gulmasil/pull/543) · [#545](https://github.com/SaehwanPark/gulmasil/pull/545) · [#542](https://github.com/SaehwanPark/gulmasil/pull/542)|[구 저장](remaster-compat.md), [경로](remaster-routes.md), [교전·화면](remaster-action.md), [밀침 직후 저장](combat-resume.md), [적용표](scenario-coverage.md)|
|[#492](https://github.com/SaehwanPark/gulmasil/issues/492)|[#520](https://github.com/SaehwanPark/gulmasil/pull/520) · [#525](https://github.com/SaehwanPark/gulmasil/pull/525) · [#531](https://github.com/SaehwanPark/gulmasil/pull/531) · [#544](https://github.com/SaehwanPark/gulmasil/pull/544)|[검사 부하](stroll-performance.md), [미니맵](remaster.md), [엄폐 뒤 휴식과 자동 행동](cover-rest.md)|

## 재현 방법

저장소 루트에서 [개발 안내](../../DEVELOPMENT.md)에 따라 의존성과 Chromium을 준비한다. 구판 기준은 [0fa62b7](https://github.com/SaehwanPark/gulmasil/tree/0fa62b7)이다. 원본 입력은 [생성·검사 명령](remaster-compat.md#18종-원본-재생)을 쓰고 새 원정은 아래 명령을 사용한다.

```sh
node --import tsx tools/scenarioAudit.ts --stdio
node --import tsx tools/chronicleAudit.ts --stdio
node --import tsx tools/shortAudit.ts crypt_relic 30
node --import tsx tools/shortAudit.ts deep_gauntlet 30
VITE_GULMASIL_PROBE=1 .agents/check.sh browser e2e/probe.spec.ts --workers=1
.agents/check.sh verify
.agents/check.sh docs
```

- `scenarioAudit.ts`는 시나리오마다 지상 경로를 하나 재생한다. 새 입력 15,599개와 공개 사건 15,304개다. 1·2·3·5화와 단기는 공개 관찰을 쓴다. 영지와 지옥 마실은 목적지 순서나 경유점을 알고 이동하는 진단이다. 키보드 전체 완주는 [단기 고정 입력](gauntlet.md), 긴 원정의 영상은 해당 저장에서 시작하는 구간 조작이다.
- [대표 교전](remaster-action.md)의 실시간 영상은 한국어·영어, 기본 음량·무음·동작 감소를 포함한다. 구판과 신판의 60회 재개에서 프레임 간격 95백분위의 중앙값은 16.8ms로 같았다. 별도의 첫 녹화에서는 최대 133.2ms 간격도 있었다.
- 2.124.4에서 구판과 신판의 18개 경로, 구 저장 17개의 재저장과 클래식 24개 완주를 다시 확인했다. 신판의 입력·끝 관찰·사건·난수와 중간 저장은 2.124.2 및 2.124.3과 같았다. 표시 버전만 맞춰 대조했다.
- [밀침 직후 저장](combat-resume.md) 333개 중 구판 1개와 신판 12개가 복원을 거부하던 문제를 2.124.4에서 고쳤다. 해당 시점과 입력 사이 33,368개 표본에서 정지 직후와 400ms 뒤 공개 관찰·사건·난수에 차이가 없었다. 다가오는 적이 방패에 밀려 원래 칸으로 돌아와도 같은 시각에서 다시 시작할 수 있다.

## 늘어난 면적과 실제로 걸어야 하는 거리

[지형 진단](../../tools/siteAudit.ts)으로 `sites-0`부터 `sites-2047`까지 각 조건에 같은 시드 2,048개를 넣었다. 106행, 총 217,088건에서 생성 재시도와 지상 경로 단절은 0건이었다. 여러 번 측정한 입구와 출정 단계가 있으므로 서로 다른 지도 217,088장으로 세지 않는다.

|대상|층·경로 수|걸어갈 수 있는 칸의 평균|면적비|목표를 거치는 평균 걸음|행별 고유 지형 수|
|---|---:|---:|---:|---:|---:|
|1화|12|618.28 → 1,162.36|1.88|51.07 → 40.32|1,641~2,046|
|2화|20|569.13 → 1,161.51|2.04|48.19 → 36.07|1,800~2,048|
|3화|14|371.32 → 907.43|2.44|43.31 → 36.93|1,771~2,048|
|4화|10|274.30 → 422.49|1.54|25.55 → 20.48|1,878~2,048|
|5화 첫 출정 조건|15|346.49 → 669.80|1.93|42.80 → 30.89|617~2,046|
|5화 네 번째|15|346.19 → 669.80|1.93|42.90 → 30.89|617~2,046|
|5화 일곱 번째|15|346.36 → 669.80|1.93|42.93 → 30.89|617~2,046|
|단기 납골당|3|215.80 → 238.30|1.10|29.44 → 18.00|616~1,707|
|단기 시련|2|215.56 → 181.00|0.84|30.28 → 12.73|560~1,613|

- 각 행은 변형 전후의 같은 층이나 입구를 비교한다. 일반 층은 생성 원본, 기존 모험 전용 구역은 영지 규칙 69와 폭풍 군주전 규칙 74가 기준이다. 4화는 요새의 두 입구와 성의 동서문을 따로 측정했다. 5화는 기존 폭풍 외곽과 거점을 빼고 비교한다. 마왕의 관문은 세 조건에서 모두 인장 넷을 가정했다.
- 면적은 입구에서 [직교 보행](../../src/application/fieldPlan.ts)으로 연결된 칸 수다. 걸음은 점프 없이 보스·유물·곁길 보상 등 해당 구역의 지정 목표를 거쳐 대표 출구까지 가는 [8방향 최단 경로](../../src/engine/pathfinding.ts)의 합이다. 고유 지형은 벽과 지면 정보가 동일하면 한 번만 센다. 적·장비 위치 차이는 세지 않았다.
- 1~5화 평균 면적은 시범 가설 1.5~2.5배 안에 있었지만 개별 구역은 1.16~2.72배다. 대표 경로의 평균은 예상한 1~1.3배보다 짧아졌다. 지름길을 막아 거리를 맞추지 않았다. 실제로는 전투·탐색과 되돌아가기가 있어 [1화 첫 층의 소요 시간](remaster-action.md#세-교전의-전후-비교)은 오히려 늘었다. 단기는 면적보다 [회수와 탈출 시간](gauntlet.md)을 우선했다.
- 분기 진단은 목적지마다 첫 경로를 따라 관문과 인장 조건을 채운다. 적 점유와 실제 조작은 생략한다. 전투·저장·관문 판정은 위의 완주 및 지역별 재현으로 구별했다.

```sh
for id in deep_campaign golden_abyss forgotten_kingdom mist_march crypt_relic deep_gauntlet
do
  node --import tsx tools/siteAudit.ts 2048 "$id"
done
for stage in 1 4 7
do
  node --import tsx tools/siteAudit.ts 2048 seven_citadels "$stage"
done
```

## 관찰·저장과 설명서 확인

- `node --import tsx tools/scenarioAudit.ts capture`의 18개 `record`를 다시 재생했다. 입력 번호가 0부터 8의 배수일 때 그 입력을 처리하기 직전, 현재 층의 살아 있는 적 가운데 `visibleEnemies`에 없는 적을 골랐다. 복사본에서 이들의 이름을 각각 `__secret-test__`와 ID를 이은 값으로 바꾸고 현재·최대 HP에 17씩 더했다. [공개 관찰](../../src/application/experimentalClock.ts)의 반환값은 1,889개 시점에서 모두 원본과 같았다. 적은 같은 개체의 반복 관찰을 포함해 48,587건이며, 격자 시야 안에 있지만 몸이 가려진 경우 180건과 발사자가 익명인 예고가 있는 시점 3개를 포함한다. 원본 입력으로만 진행해 마지막 승리와 난수를 다시 확인했다.
- [입력의 3분의 1 이후 첫 결정](../../tools/verifyAdventure.ts)에서 저장한 문자열의 `length`를 비교했다. 1화 880,216 → 525,052, 2화 1,368,038 → 797,737, 18종 합계 4,465,662 → 3,116,084다. 배치와 경로, 중간 시각도 달라져 저장 형식만의 효과를 분리할 수 없다. 브라우저가 할당한 바이트 수와도 다르다.
- 2.124.4 새 빌드에서 [한국어](../../public/manual/index.html)·[영어](../../public/manual/en.html) 설명서를 열었다. 320×568, 568×320, 800×540, 1280×720에서 각 11개 항목을 키보드로 모두 열고 닫아 가로 스크롤이 없음을 확인했다. 언어 전환과 두 언어에서 총 26개 게임 링크의 시작 화면을 800×540에서 확인했다. 단기 시련 링크는 테스트 모드를 켠 상태다.
- 이번 변경에서 추가한 영상 40개(총 375.3초)와 화면 13개의 문서 링크를 대조하고 FFmpeg로 전부 디코딩했다. 게임 효과음을 포함한 영상은 5개다. [기본 공격·이동 사격의 음향](remaster-action.md#실제-입력과-타격-반응)과 무음판은 따로 비교했다.
- 별도 probe 빌드에서 15개 통과, 일반 빌드 전용 1개 제외다. 검사 후 일반 빌드를 다시 만들어 설명서와 복원 동작을 확인했다.

## 실패와 미확인 범위

- 제한된 공개 관찰 정책의 6개 연습 144회는 구판과 신판 모두 62승, 34사망, 35정체, 13시간 초과다. 05·06·07·09는 이 정책이 지원하지 않는다. [제약 정책과 경로 제공](remaster-routes.md#공개-관찰과-미지원-범위)을 같은 완주율에 섞지 않는다.
- 독립 연습 직행은 세 종족 120/120, 다섯 직업 196/200이다. 독살자의 심장 4건은 120초 한도에서 수호자 HP 2가 남았다. 같은 상태에서 계속 공격해 귀환한 [연장 진단](remaster-routes.md#전편과-연습-10곳)은 별도로 기록했다.
- 지정 시드와 입력에서 필수 경로 차단, 목표 우회, 복원 불일치가 남지 않았다. 모든 시드와 플레이 방법을 증명한 것은 아니다. 사람 비교가 없어 초행자가 지형을 알아보는 속도, 난이도·타격감 선호와 피로는 미확인이다. 기기별 오디오 지연과 저사양 장시간 플레이도 미측정이다.

---

## 모험 MVP 출시 판정

아래는 v2.0.0 당시의 지원 범위와 명령이다. 이후 모험에 추가한 정규 화와 단기·연습은 위 적용표를 따른다.

대상은 3구역 12층 기본 캠페인과 단기 2종, 직업 5종이다. 장기 3종은 클래식 전용이며 모험 선택 시 비활성화한다. 모험은 WebGL 2가 필요하다. 기존 클래식 데이터와 모험 슬롯·기록은 분리한다.

## 선행 확인

|작업|확인한 계약과 근거|
|---|---|
|[#140](https://github.com/SaehwanPark/gulmasil/issues/140) 클래식|[전이와 어댑터 기준선](v2-classic-boundary.md), 아래 구 저장 재현|
|[#141](https://github.com/SaehwanPark/gulmasil/issues/141) 시간|[재생과 정지](v2-virtual-clock.md), [실행·저장·MCP](../v2/ENGINE.md)|
|[#142](https://github.com/SaehwanPark/gulmasil/issues/142) 탐험|[입력·계단·탈출](../../e2e/adventure.spec.ts), [출처](../ASSET_PROVENANCE.md)|
|[#143](https://github.com/SaehwanPark/gulmasil/issues/143) 전투|[장비와 명중 시점](v2-feel.md), 실시간 근접·활·주문|
|[#144](https://github.com/SaehwanPark/gulmasil/issues/144) 범위|[판정과 위험 문법](v2-signals.md), [오너 앨범](https://imgur.com/a/gn6zbNi)|
|[#145](https://github.com/SaehwanPark/gulmasil/issues/145) 통합|[시작](../../e2e/start.spec.ts), [성장·거래](../../e2e/pack.spec.ts), [자동 행동](../../e2e/auto.spec.ts), [저장](../../e2e/adventure-save.spec.ts), [설정](../../e2e/options.spec.ts)|
|[#146](https://github.com/SaehwanPark/gulmasil/issues/146) 정책|[규칙 1·2 쌍 시드와 MCP](v2-clock.md), 아래 15개 완주|
|[#147](https://github.com/SaehwanPark/gulmasil/issues/147) 화면|[실제 화면 비교, 장시간 렌더링과 GPU 계측](v2-gui.md)|

## 클래식 호환성

기준 cf7fa6b와 1.31.0을 대조했다. `node --import tsx tools/classic-enemy-trace.ts`의 전사 4정책 × v2-single-a/b/c에서 모두 승리했다. 버전 메타데이터를 제외한 매 결정 후 1,203개 상태·관찰 쌍에서 바뀐 필드는 콘텐츠 버전과 보스 보상 ID 및 그 참조다. [#172](https://github.com/SaehwanPark/gulmasil/pull/172)에서 시야 밖 보스 ID를 감추기 위해 처치 순번을 사용한다. 이전 해시와의 바이트 일치는 주장하지 않는다.

기준 버전의 v2-single-a 공격형에서 129턴 보상 대기 중 GameSession.exportSave로 저장했다. 현재 loadSave로 불러와 동일 정책으로 163턴에 승리했다. 기존 인벤토리 ID는 보존한다. v6 이관과 v7 저장은 별도 계약으로 확인한다.

`npm run --silent playtest -- --scenario deep_campaign --seeds 8 --prefix camp --max-steps 3200`에서 두 버전 모두 160회 중 사망 147, 상한 13으로 집계 전체가 일치했다. 이 표본으로 완주를 확인할 수 없어 별도로 사냥꾼 공격형의 audit-0부터 순서대로 탐색했다. `simulateRun('audit-22', 'ranger', 'aggressive', 3000, 'deep_campaign')`에서 양쪽 모두 12층 2353턴 승리했다. 탐색 후 고른 성공 사례다.

## 모험 완주

팩 1.1.4.2.3.1, 규칙 2. 각 조합에서 기존 감사의 지연 0ms 성공 사례 하나씩을 재실행했다. 1.31.0과 2.0.0에서 모두 승리했고 아래 시간·행동 수가 기존 감사와 일치했다. 예시 명령에서 시나리오·영웅·시드·정책을 각 행으로 바꾼다.

```sh
npm run --silent audit:clock -- --scenario deep_campaign --hero rogue --seed audit-2 --policy resource_conserving --delay 0
```

|시나리오|직업|시드|정책|탈출 ms|행동|
|---|---|---|---|---:|---:|
| crypt_relic | warrior | audit-0 | aggressive | 85700 | 234 |
| crypt_relic | ranger | audit-0 | aggressive | 74100 | 216 |
| crypt_relic | pyromancer | audit-0 | aggressive | 79000 | 223 |
| crypt_relic | rogue | audit-0 | aggressive | 88800 | 236 |
| crypt_relic | paladin | audit-0 | defensive | 90600 | 238 |
| deep_gauntlet | warrior | audit-0 | aggressive | 47200 | 136 |
| deep_gauntlet | ranger | audit-0 | aggressive | 43600 | 131 |
| deep_gauntlet | pyromancer | audit-0 | aggressive | 45800 | 134 |
| deep_gauntlet | rogue | audit-0 | aggressive | 50000 | 140 |
| deep_gauntlet | paladin | audit-0 | aggressive | 43600 | 131 |
| deep_campaign | warrior | audit-0 | aggressive | 829000 | 2323 |
| deep_campaign | ranger | audit-0 | aggressive | 808500 | 2252 |
| deep_campaign | pyromancer | audit-0 | aggressive | 816600 | 2306 |
| deep_campaign | paladin | audit-0 | defensive | 1299000 | 3023 |
| deep_campaign | rogue | audit-2 | resource_conserving | 911700 | 2673 |

## 해석과 한계

- 단기 브라우저·MCP 완주와 장기 정책 재생은 서로 다른 검증이다. MCP는 한 세션 10분 한도가 있다. 기본 캠페인 전체 시드와 입력은 Node 감사를 사용한다.
- 반응에 800ms를 더한 기본 캠페인은 0/60승, 독살자는 전체 1/48승이었다. 정지·예약과 회복 중 다음 행동 선택이 중요하다. 직업 균형과 사람의 승률은 추적이 필요하다.
- M3 Max Metal 측정은 한 환경의 결과다. 소프트웨어 WebGL은 더 느렸다. 사람의 조작성·피로·멀미 평가는 수행하지 않았다.

## 배포 후보 점검

2.0.0에서 타입·품질 검사, 단위 계약 303개, 빌드, Chromium 52개가 통과했다. 위 구 저장과 audit-22의 클래식 완주도 각각 163턴과 2353턴으로 재확인했다. 배포용 tar.gz를 새 폴더에 풀어 dist와 파일 단위로 대조했다. /gulmasil/ 아래에서 두 모드의 청크 로딩, 모험 직업 5종과 장기 3종 비활성화, 성기사 진입과 정지, 클래식 캔버스 및 라이선스 고지 응답을 확인했다. 기존 Vite 번들 크기 경고는 유지된다.
