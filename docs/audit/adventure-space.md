# 모험 연속 공간 통합 검증 (#189~#194)

2026-12-12, 엔진 2.6.0, 팩 1.1.4.2.3.1. [엔진 계약](../v2/ENGINE.md)과 [후속 개선 방향](../v2/POST_MVP_DIRECTION.md)에 맞춰 공개 명령 재생, 자동 정책, 별도 배치 진단, 브라우저를 구분했다. 사람 플레이 평가는 수행하지 않았다.

## 같은 입력을 다시 실행하기

v2.6.0 결과는 [당시 버전](https://github.com/SaehwanPark/gulmasil/tree/9a03e00)에서 재현한다. [규칙 7](../v2/ENGINE.md)부터 travel-1의 첫 궁수가 이전처럼 접근하지 않아 공유 파일의 근접 공격 여섯 번을 브라우저와 같은 방향 입력으로 바꿨다. 이동 경로와 입력 시각은 유지했다.

```sh
.agents/check.sh replay classic --seed abyss-0 --commands 'e,e,wait'
.agents/check.sh replay adventure --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace "$(cat tests/fixtures/clock-travel.json)"
npm run --silent audit:clock -- --rules 6 --scenario deep_gauntlet --seed audit-0 --hero warrior --policy aggressive --delay 0 --trace
```

- 클래식은 3턴 HP 32/32, 기존 travel-1 전사는 2층 78행동 25000ms 승리다. 두 명령 모두 두 번의 출력이 일치했다. 기존 targetId와 CLI --target은 호환 입력이다. 방향 조준의 검증은 별도 입력으로 수행한다.
- [MCP 계약](../../tests/clockMcp.contract.test.ts)은 audit-0 전사의 정책 입력을 첫 방향 공격 준비 중에 저장한다. 정지 복원 후 같은 시각에 재개해 CLI 일괄 실행과 최종 공개 관찰 전체를 비교한다. targetId 없이 steer와 aim을 포함해 47180ms, 136행동으로 승리했다. [시계 계약](../../tests/experimentalClock.contract.test.ts)은 예약·재개·연속 이동 중 공격을 30/60/144 FPS로 나눈 결과와 일괄 실행을 비교한다.
- [개발 안내의 화염 술사 예제](../../DEVELOPMENT.md#실행-및-테스트)는 동쪽으로 80ms 이동한 뒤 북쪽으로 발사한다. crypt-1728에서 (8.267, 17) 부근, 380ms 명중, MP 15다. MCP에서도 new_run의 mode를 adventure로 설정하고 advance_time에 같은 inputs와 targetMs를 전달한다.
- [브라우저 저장](../../src/application/adventureSave.ts)은 지원 팩의 규칙 1~6을 해당 규칙으로 복원한다. 규칙 1의 별도 팩 호환 목록은 [엔진 문서](../v2/ENGINE.md#규칙-2와-캠페인-압력)를 따른다. 복원 시 정지하고 누르고 있던 이동키는 해제한다. 모드·규칙별 기록은 유지한다. [MCP 리플레이](../../src/application/clockSession.ts)는 엔진과 팩 버전이 모두 일치해야 한다. CLI의 원시 입력 배열은 버전을 포함하지 않으므로 실행 버전을 함께 기록한다.

## 정책 비교

```sh
npm run --silent audit:clock -- --rules 2 --scenario deep_gauntlet
npm run --silent audit:clock -- --rules 6 --scenario deep_gauntlet
npm run --silent audit:clock -- --rules 6 --scenario deep_campaign --delay 0
npm run --silent audit:clock -- --rules 6 --scenario crypt_relic --seed audit-0 --hero warrior --policy aggressive --delay 0
```

[정책](../../tools/clockPolicy.ts)은 칸 단위 경로와 자원 판단에 기존 공개 관찰을 사용한다. 당시 기본값인 규칙 6에서는 보이는 적의 현재 중심을 기준으로 방향을 정하고, 직접 공격이 닿지 않으면 근접각을 바꾸거나 120ms 접근한다. 광역기는 가까운 바닥의 실제 프리뷰를 검사한다. 이동·공격 입력은 GUI와 같은 시계에 제출한다. 카메라를 돌리는 시간이나 조준 오차는 없고, 전투 시 행동 가능 시각부터 매번 지연을 더한다. 내부 사건 합계는 실행 후 집계에만 쓴다.

deep_gauntlet에서 audit-0/1/2 × 5직업 × 4정책 × 4지연을 짝지었다. 각 규칙의 JSON Lines는 반복 실행에서 일치했다. 아래는 각 조건의 승리 횟수다.

|조건과 순서|조건당 실행|규칙 2|규칙 6|
|---|---:|---|---|
|지연 0 / 200 / 450 / 800ms|60|57 / 56 / 52 / 41|57 / 57 / 45 / 37|
|방패 전사 / 사냥꾼 / 화염 술사 / 독살자 / 성기사|48|44 / 44 / 32 / 39 / 47|43 / 41 / 26 / 39 / 47|
|공격 / 방어 / 자원 절약 / 탐색|60|56 / 55 / 39 / 56|52 / 54 / 38 / 52|
|시드 0 / 1 / 2|80|76 / 71 / 59|76 / 68 / 52|

두 규칙에서 모두 승리한 경우가 194쌍, 모두 사망한 경우가 32쌍이다. 승리에서 사망으로 바뀐 12쌍과 반대 방향 2쌍을 합치면 206승에서 196승으로 4.17%p 감소했다. 무진행은 없었다. 규칙과 조준 정책이 함께 달라져 원인을 하나로 단정할 수 없다. 규칙 6의 사망 44회는 모두 최종 타격이 근접이었다. 450ms 이상 지연과 화염 술사에서 손실이 커 근접 전에 거리와 자원을 확보하는 선택이 중요하다.

기본 12층은 같은 세 시드에서 지연 0ms로 60회 실행해 12승·43사망을 기록했고 5회는 3200회 결정 상한에 도달했다. 상한은 2·4·9·9·12층에서 발생했다. 성기사는 이 표본에서 12회 모두 사망했다. audit-0 방어형 전사는 보상 3회와 휴식 54회로 862100ms에 완주했다. 이는 MCP 10분 한도를 넘는 Node 실행이다. 같은 시드 공격형 전사는 crypt_relic에서 보상 1회, 90200ms에 승리했지만 12층 캠페인에서는 9층에서 사망했다. 단기 성적으로 장기 난이도나 사람의 승률을 추정하지 않는다.

## 추격과 회피 진단

[테스트용 경기장](../../tests/fixtures/openArena.ts)로 전투 배치를 직접 만든 진단은 정책 성적에서 제외했다. deep_gauntlet 전사 pressure를 (5,4)에, HP 50 고블린 e0을 (4,4)에 두고 600ms씩 20회 진행했다. 포위는 (6,4), (5,3), (5,5)에 e1~e3을 더했다. 공격·회복 아이템 사용 없이 공개 attacked 사건을 셌다.

|이동|12초 피격|남은 HP|
|---|---:|---:|
|제자리|19|13|
|동쪽 벽까지 직진 유지|14|18|
|동·북·서·남 순으로 매 600ms 전환|17|15|
|포위 후 북동쪽으로 계속 이동|31|1|

벽 끝에서 적이 대각선 사거리 밖에 멈추던 경우는 수정 전 피격 0회였다. [회귀 검사](../../tests/motion.contract.test.ts)는 도주 직후와 추격 이후를 구분한다. 포위에서도 첫 1200ms에는 피해가 없었다. 이 네 배치로 모든 지형의 무한 회피 가능성을 배제할 수 없다.

## 브라우저와 경계 검사

- [Chromium 플레이](../../e2e/adventure.spec.ts)에서 travel-1 키보드 완주, 지연 정지, 화염 작렬 지도 예약, 효과 시점, 피격 표시와 동작 감소를 검사했다. crypt-1728 사냥꾼은 1800ms의 사격 예고 직후 횡이동하면 2000ms HP 24, 1900ms에 시작하면 HP 23이다.
- [실제 포인터 잠금](../../e2e/pointer-lock.spec.ts)에서 이동 중 휠 전환·우클릭 조준과 확정, 잠금 해제 정지를 검사했다. [위험 표시](../../e2e/threats.spec.ts)와 [저장](../../e2e/adventure-save.spec.ts)도 함께 확인했다.
- [광역 경계](../../tests/clockArea.contract.test.ts)는 같은 칸 y=3.24와 3.26의 명중 차이와 벽 차단을 확인한다. [거래·조우](../../tests/clockPack.contract.test.ts)와 [자동 행동](../../tests/clockAuto.contract.test.ts)은 위험 중 거래 제한과 이동 중단 조건을 검사한다. 지형 상호작용은 중심이 진입한 칸을 따르고, 적은 추격 도착 칸을 미리 예약한다.
