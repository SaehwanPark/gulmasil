# 리마스터의 구 저장·입력과 클래식 6종 (#506)

대조 대상은 [기준선 2.96.0](remaster.md#고정-입력-및-배치)과 2.124.1이다. 팩 `1.1.6.3.6.1-stroll.1`은 같다. 새 모험은 규칙 83이고 구 모험은 원래 규칙으로 이어진다. 클래식은 턴과 저장 체계를 유지한다.

## 18종 원본 재생

아래 명령은 의존성이 설치된 저장소 루트에서 실행한다. 이전 소스에서만 경로를 고르고 입력, 다음 행동 직전의 실제 브라우저 저장, 마지막 공개 관찰과 사건, 난수 상태를 임시 폴더에 둔다. 현재 소스의 `check`는 입력을 새로 선택하지 않는다.

```sh
tmp=$(mktemp -d)
git archive 0fa62b7 src content tools package.json | tar -x -C "$tmp"
ln -s "$PWD/node_modules" "$tmp/node_modules"
cp tools/scenarioAudit.ts "$tmp/tools/remaster.mts"
(cd "$tmp" && node --import tsx tools/remaster.mts capture > original.jsonl)
node --import tsx tools/scenarioAudit.ts check < "$tmp/original.jsonl"
node --import tsx tools/scenarioAudit.ts --stdio
```

- 규칙 55의 입력 17,769개와 공개 사건 19,847개다. [18행의 시드·저장 분기·종료 시각](remaster.md#고정-입력-및-배치)을 고정했다. 입력 전체, 기록 중간 복원, 브라우저 중간 복원 모두 같은 규칙·논리 시각에 승리했다. 관찰의 엔진 표시 버전만 별도 검사한다. 원본 브라우저 저장은 2.96.0을 표시하고, 과거 입력에서 다시 만든 게임은 현재 빌드를 표시한다. 관찰의 규칙 번호, 재생 기록의 버전, 공개 사건 순서와 종료 난수는 대조에서 제외하지 않는다.
- `parity-1` 전사 규칙 55를 다시 생성한 18개 시작 좌표와 배치 해시가 기준과 같다. 지도 JSON은 저장·복원 과정에서 키 순서가 달라질 수 있어 복원 후 지형·적 좌표는 구조로 비교했다. 원본 기록 첫 행의 버전 교체, 마지막 사건 누락, 저장 시각 1ms 변경, 저장 문자열 절단, 난수 변경, 공개 방향 변경을 각각 거부했다.
- 새 규칙의 18개 완주에 입력 15,599개가 쓰였다. [CLI와 표준 입출력 MCP](../../tools/verifyTransport.ts)는 CLI 전체 실행과 MCP 중간 복원 후 종료 관찰, MCP 사건을 같은 경로의 엔진 결과와 대조했다. CLI에 브라우저 저장을 전달하지 않는다. 브라우저 저장 복원은 [별도 엔진 검사](../../tools/verifyAdventure.ts)다.

## 조작과 거부

`legacy-1` 사냥꾼, 18종 각각에서 다음 입력을 실행한다. 첫 두 입력은 0ms 점프 누름과 해제다. 100ms와 200ms에는 시선을 바꾼다. 100ms 저장·정지 복원과 600ms 종료까지의 공개 관찰 및 사건이 엔진·CLI·MCP에서 일치했다.

```json
[{"at":0,"command":"jump","down":true},{"at":0,"command":"jump","down":false},{"at":100,"command":"look","yaw":0,"pitch":0.1},{"at":200,"command":"look","yaw":0.1,"pitch":0},{"at":600,"command":"advance"}]
```

앞 세 입력에 `{"at":100,"command":"submit","intent":{"kind":"pickup"}}`을 이어붙였다. 엔진과 `experiment:clock -- --scenario ID --seed legacy-1 --class ranger --advance 600 --trace -`, MCP `advance_time` 모두 0부터 센 위치 3에서 `unavailable`을 반환했다. 거부 직후 MCP `observe`는 묶음 전 관찰과 같았다. 기존 일곱 모험은 [규칙 55의 점프 거부·이동 사격](../../tests/legacyMovement.contract.test.ts)을 별도로 유지한다.

Chromium에서 아래를 확인했다. 18종의 브라우저 검사는 시작·조작과 저장에 한정했다. 캠페인 전체를 키보드로 재연한 결과는 아니다.

|조건|실제 키와 결과|
|---|---|
|규칙 55 원본 저장 · 한국어 800×540 → 영어 이어하기|P로 재개하고 100ms 진행. 기존 7종은 M으로 지도가 열리지 않고 Space가 정지했다. 정지 중 450ms를 기다려도 100ms로 저장됐다. 6화 전편과 연습 10곳은 M으로 지도를 여닫고 Space 후 100ms에 공중 속도 +2.8칸/초, P 정지와 200ms 저장을 확인했다. 영어로 복원해 다시 Space로 같은 기능을 썼다.|
|규칙 83 새 게임 · 한국어 800×540, 영어 1280×720|각 18종, 전사 `parity-1`, 기본 수직 FOV 72°. 정지·진행 양쪽에서 M, 500ms 경과 동안 게임 시간 고정, 지도에 초점을 둔 뒤 Enter로 핀 설정·해제, M으로 닫아 이전 상태 유지. P로 시작해 Space가 정지로 바뀌지 않았다.|
|기록 화면|단기·연습이 예전 승리를 새 규칙과 한 목록에 보여 준 문제를 재현했다. 2.124.1부터 정규·단기·연습 모두 규칙별로 순위를 다시 매긴다. [회귀 검사](../../e2e/language.spec.ts)는 55의 1초 기록과 현재의 2·3초 기록, 한영 전환 뒤의 원문 보존을 검사한다.|

## 클래식 여섯 종과 초기 모험

[기존 성공 표본](scenario-coverage.md#클래식과-과거-저장)의 설정을 유지했다. `v2.0.0`, `2430226`(2.68.0), `0fa62b7`(2.96.0)에서 [GameSession](../../src/application/session.ts)으로 시작해 [chooseActionForPolicy](../../tools/playtest.ts)에 매번 `observe()`와 정책, 세션을 전달했다. 첫 20턴 이상 또는 30번째 결정에서 `exportSave()`했다. 현재판에서 각각 `loadSave()`해 같은 정책으로 이어갔다. 새 게임도 함께 실행했다. 50턴 이상 첫 결정에서 다시 저장·복원한 관찰도 비교했다. 한도는 6,000회다.

|시나리오|시드 · 직업 · 정책|구 저장 턴|네 조건의 승리 턴|
|---|---|---:|---:|
|crypt_relic|audit-0 · warrior · defensive|20|211|
|deep_gauntlet|audit-0 · warrior · defensive|20|149|
|deep_campaign|audit-22 · ranger · aggressive|23|2,353|
|golden_abyss|audit-0 · warrior · defensive|20|4,604|
|forgotten_kingdom|storm-1 · pyromancer · aggressive|20|1,073|
|seven_citadels|audit-1 · warrior · defensive|26|1,794|

추가로 2.96.0의 `legacy-1` 사냥꾼 시작 저장 6종을 서로 다른 시드 `legacy-2` 전사 세션에서 열었다. 모두 원본과 같은 첫 `wait` 결과와 1턴을 얻었다. 이 표본은 승률과 다른 경로의 난이도를 대표하지 않는다.

같은 세 릴리스에서 `simulateAdventure`로 전사 `audit-0`, defensive, 지연 0ms, 한도 14회를 실행해 브라우저 저장을 만들었다. 규칙 2의 3종과 37·55의 기존 7종씩 총 17개가 원래 규칙으로 정지 복원됐다. 재개 후 200ms 전진해 다시 저장·복원한 시각과 난수가 일치했다.

## 지옥 마실의 장기 호환

[초기 7개 버전](stroll-benchmarks.md#과거-저장입력과-다른-모드)에 `031af4d`, `2430226`, `0fa62b7`을 더해 열 버전을 비교했다. 이전 소스에 현재 [strollHistory.ts](../../tools/strollHistory.ts)를 복사해 `capture`하고 새 빌드에서 `check`에 전달한다. 전편 `route-1` 고블린 궁수의 전체 입력과 10층 진입 저장을 재생했다. 각 버전의 다른 모험 7종·클래식 6종도 지도와 복원 지형을 대조했다. 새 지형이 적용된 뒤에는 비교할 지도를 해당 원정의 규칙으로 생성해야 한다. 2.69.0 이전의 공개 관찰에는 XP 막대가 없어 원래 획득 사건의 누적 XP와 당시 레벨로 새 표시값을 검증했다.

|버전|입력 / 사건|탈출|
|---|---:|---:|
|2.58.0~2.61.0|2,725 / 505|159.25초|
|2.62.0|2,653 / 493|154.66초|
|2.63.0|2,653 / 499|154.66초|
|2.64.0 · 2.64.1 · 2.68.0|2,653 / 515|154.66초|
|2.96.0|2,665 / 469|155.47초|
