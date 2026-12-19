# 지옥 마실의 직행·귀환과 전 직업 연대기

[출시 검증 #506](https://github.com/SaehwanPark/gulmasil/issues/506) · [저장과 입력](remaster-compat.md) · [기존 열 전장](ten-fields.md) · [연대기 경로](chronicle.md)

2026-12-19, 정식 팩 `1.1.6.3.6.1-stroll.1`, [2.96.0 규칙 55](https://github.com/SaehwanPark/gulmasil/tree/0fa62b7)와 2.124.1 규칙 83을 대조했다. 아래 진단은 플레이어의 시간을 멈추거나 적을 지우지 않는다. 경로표를 주는 경우와 공개 관찰로 길을 고르는 경우를 구분한다. 사람의 선호와 발견 난도는 미측정이다.

## 전편과 연습 10곳

[전장 생성](../../tools/strollFields.ts)을 `node --import tsx tools/strollFields.ts 1024`로 실행했다. 전장마다 오크 `field-0`~`field-1023`의 보행 경로와 배치가 각각 1,024종이다. 10,240곳 모두 채택됐고 도달 검사 실패가 없었다. [열 전장 표](ten-fields.md#시드와-배치)의 보행·필수 거리와 같은 기준이다.

`node --import tsx tools/strollBalance.ts campaign route-1`의 시드를 `route-1 field-1 field-2 field-21 court-1 unseen-859 unseen-904`로 바꿨다. 연습은 `practice`에 `field-1 field-2 unseen-859 unseen-904`를 각각 쓴다. 기본은 입구에서의 상대 좌표와 보관소 위치를 아는 즉시 회전, 결투는 몸통 조준·150ms 표본·120ms 반응이다.

|전편 경로|점프|오크·고블린 궁수·화염 정령 21회|공통 직업 35회|
|---|---:|---|---|
|직행 standard, 강화도 생략 skip, 성소·회랑 보상 bonus|0|각 21승|각 35승|
|중정 무기 armory, 방어구 vault|2|각 21승|각 35승|
|감옥 무기와 성소 방어구 expedition|4|21승|35승|
|요새 무기 rush|2|12승·8정체·1사망|22승·12정체·1사망|
|불길 왕복 crossing|0|7승·14사망|21승·14사망|
|요새 내화 장비 후 같은 왕복 forge|2|21승|32승·3정체|
|불길 10회 왕복 hazard|0|21사망|35사망|

- 오크·궁수·정령 순으로 직행 중앙값은 222.70 / 155.47 / 170.47초, 감옥과 성소 경유는 215.51 / 183.32 / 190.28초다. 불길 한 왕복은 오크만 살았고, 요새 방어구를 입으면 세 종족 모두 살았다.
- 독립 연습 직행은 도약 없이 세 종족 **120/120**, 공통 직업 **196/200** 승리다. 독살자의 심장 4건은 120초 제한에서 53회 명중, 보스 HP 2, 내 HP 24로 멈췄다. 약점 조준만 바꿔도 같다. 이 종료는 시간 초과로 유지한다.
- 별도 연장 진단에서 같은 [travel](../../tools/stroll/travel.ts) 결과에 120000ms primary down과 북쪽 steer 0, 122400ms primary up과 steer null을 보냈다. [경유점 보행](../../tools/stroll/return.ts)으로 입구에서 북쪽 15칸의 마력원을 pickup, 100ms 뒤 입구로 돌아가 use_exit, 100ms 진행했다. 4건 모두 점프·장비 교체 없이 입력 1,835개로 128초에 HP 24로 탈출했고 전체 재생도 같다. 반대로 [무기 보관소](../../tools/stroll/raid.ts)를 거치면 17.42~19.22초가 더 들고 결투는 73.6초, 32회 명중(피해 6→10)으로 끝난다.

## 경비에게 막혔을 때의 대조

`node --import tsx tools/strollSorties.ts field-1 field-2 field-21 court-1 route-1 unseen-859 unseen-904`로 열 곳의 무기·방어구에서 장착 또는 턱 잡기 포기 후 되돌아갔다. 귀환은 출발점 0.15칸 이내이고, 장착은 목표 장비 ID까지 비교했다. 규칙 55와 83의 기본 동선은 같은 시드·직업·전장을 연결하면 560행의 2,240회가 규칙 번호 외에는 동일하다.

|경로|세 종족 장착 귀환|세 종족 포기 귀환|공통 직업 장착 귀환|공통 직업 포기 귀환|
|---|---:|---:|---:|---:|
|고정 시각 조향|354/420|282/420|590/700|470/700|
|진입로 재사용 `--approach`|354/420|282/420|590/700|470/700|
|경비 대응 `--guarded`|420/420|420/420|700/700|700/700|

세 종족의 기본 귀환 미도달은 일곱 문 84, 감옥 51, 광산 36, 요새 21, 시장 12건이다. 모두 아직 플레이 중이었다. 예를 들어 일곱 문 `route-1` 오크는 (38,39)의 봉인을 풀고 돌아갈 때 (38,47)까지 가정한 시각에도 y=44.4 부근에 막혔다. 보관소 방향으로 꺾는 순간부터 경로가 틀어진다.

시드 앞에 `--guarded`를 붙이면 봉인에서의 복귀와 보관소 귀환 때 현재 위치로 다시 방향을 잡는다. 150ms 이상 멎으면 전방 가까이 보이는 적을 향해 경유점까지 기본 공격을 유지한다. 이동은 50~150ms씩 확인하고 경유점마다 예상 보행 시간에 5초를 더한 상한을 둔다. [감옥 회귀](../../tests/vaults.contract.test.ts)는 실제 생성·명령으로 두 결과를 확인한다.

전편은 위 campaign 명령의 시드 뒤에 `guarded`를 붙인다. 요새 보상 후 잠금장치·계단으로 갈 때도 같은 보정을 한다. 보관소가 있는 다섯 경로 × 7시드 × 8직업·종족 280건 모두 승리했다. 직행·불길 대조군의 결과를 이 수치에 포함하지 않는다.

## 공개 관찰과 미지원 범위

`node --import tsx tools/strollPlayer.ts practice_02 orc tactical field-1`에서 독립 연습의 네 시드, 세 종족, `basic`과 `tactical`을 [공개 관찰 정책](../../tools/stroll/policy.ts)으로 실행했다. 규칙 55와 83에서 144쌍 모두 종료 분류가 같다. 13쌍은 시간이, 7쌍은 HP가 달랐다. 예를 들어 시장 고블린 궁수 tactical `field-1` 탈출은 18.22→18.07초다.

|연습|승리|사망|정체|시간 초과|
|---|---:|---:|---:|---:|
|01 성문|24|0|0|0|
|02 중정|14|2|6|2|
|03 감옥|0|0|21|3|
|04 시장|24|0|0|0|
|08 회랑|0|16|8|0|
|10 심장|0|16|0|8|
|합계|62|34|35|13|

05·06·07·09와 전편은 이 정책이 다루지 않는다. 05와 06의 오크 tactical `court-1`은 실제 입력 검사에서 시나리오가 거부됐다. 감옥의 두 잠금, 회랑 수호자와 심장의 회수·귀환은 위의 같은 시드 지상 경로가 성공했다. 자동 정책의 정체와 제한 시간이 실제 플레이 불가능을 뜻하지는 않는다.

## 재생과 저장

`node --import tsx tools/strollReplay.ts` 뒤에 각 행을 붙인다. CLI와 stdio MCP에서 공개 관찰이 같았고 MCP 사건 전체를 검증했다. 전편은 사망 경로를 포함해 각각 전환 9곳에서 브라우저 저장을 다시 열고 공개 사건까지 확인했다.

|인수|입력 / 사건|결과|
|---|---:|---|
|hell_stroll orc expedition route-1|3036 / 692|승리|
|hell_stroll goblin_archer rush field-1|2637 / 522|승리|
|hell_stroll fire_elemental forge field-2|3092 / 674|승리|
|hell_stroll fire_elemental crossing field-2|2981 / 591|사망|
|hell_stroll goblin_archer vault unseen-859|2754 / 548|승리|
|hell_stroll orc bonus route-1 clear|3941 / 712|승리|
|hell_stroll goblin_archer standard route-1 clear|2959 / 476|승리|
|hell_stroll fire_elemental standard route-1 clear|3235 / 582|승리|
|hell_stroll fire_elemental rush court-1 guarded|2790 / 612|승리|
|hell_stroll goblin_archer rush route-1 guarded|2590 / 524|승리|
|hell_stroll orc expedition field-2 guarded|3150 / 686|승리|
|hell_stroll rogue forge unseen-904 guarded|3694 / 815|승리|
|practice_04 orc basic unseen-859|226 / 68|승리|
|practice_04 goblin_archer basic unseen-859|228 / 59|승리|
|practice_01 orc tactical court-1|127 / 41|승리|
|practice_10 orc tactical unseen-904|453 / 70|시간 초과|

## 다섯 직업의 연대기

`node --import tsx tools/chronicleAudit.ts --stdio`는 [직업별 시드와 정책](../../tools/chronicleAudit.ts)을 정해 저장 시점에서 다시 시작한다. 영지와 지옥 마실은 경로를 제공한다. 다른 네 화는 공개 관찰로 판단한다. 모험 6화 × 5직업, 클래식 4화 × 5직업의 기본 승리 50건에서 실제 CLI·MCP도 확인했다. [두 단기와 이전 저장](remaster-compat.md)은 별도로 검증했다.

- 구판 147행은 같은 도구의 0fa62b7 버전으로 실행했다. 모험의 종전 표준 조건 30승이 새판에서 26승·4사망으로 바뀌었다. 새판 159행에는 아래 네 조건의 표준·보상 생략·장비 제한을 `comparison: "step"`으로 추가했다. 원래의 12행은 1승·11사망이고 별도 외부 전송은 생략했다.
- 아래 조정 후 모험 표준과 보상 생략은 각각 30승, 장비 제한은 15승·5사망이다. 클래식 표준 20승, 보상 생략 14승·6사망, 대체 경로 6승, 장비 제한 20사망은 앞뒤가 같다. 장비 제한은 자동 착용 등 우연히 얻은 장비를 허용하는 비교다. 장비를 하나도 쓰지 않는 조건은 아니다.

|화·직업 / 시드|종전 조작으로 사망한 시점과 원인|조작 하나를 바꾼 승리|
|---|---|---|
|1 화염 술사 journey-0|488.47초, 9층 흑요석 기사 근접|연속 보행 885.96초|
|3 화염 술사 journey-0|320.70초, 심연 악마 화상|반응 0→120ms, 341.98초|
|3 독살자 duel-9|343.74초, 해골 마법사 화상|반응 0→120ms, 376.82초|
|5 화염 술사 audit-23|17.10초, 강령술사 원거리|연속 보행 623.05초|

반응을 늦추면 회피·적의 행동 순서도 달라지므로 일반적인 우위를 뜻하지 않는다. 별도 잠행 진단에서 3화 독살자 `duel-9`은 호숫가 (29,33)과 (29,34)를 반복해 결정 6,000회 안에 빠져나오지 못했다. [공개 정책](../../tools/clockPolicy.ts)이 반복 시 둑의 중간 모서리를 먼저 겨냥하게 하자 351.49초에 관문을 통과했다. [회귀 검사](../../tests/kingdomSites.contract.test.ts)는 540회 내 다음 지역 도달을 요구한다. 끝까지 잠행하면 650.33초에 왕의 원거리 공격으로 사망한다.
