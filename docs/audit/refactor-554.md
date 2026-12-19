# 공개 동작을 보존하는 리팩토링 검증

2026-12-19 · [#554](https://github.com/SaehwanPark/gulmasil/issues/554) · 시작점 `344d539` (2.124.8).
이슈에서 선별한 다섯 P2 항목을 부모 커밋과 비교한다. 검사 규칙, 정책, 콘텐츠, 저장 형식은 유지한다. 애셋과 외부 패키지는 범위 밖이다.

## 1. 플레이테스트와 전리품 QA

`tools/playtest.ts`의 기록기와 sumExperienceMetrics, `tools/loot-qa.ts`의 emptyExperience가 같은 44개 값을 초기화하고 두 보고서가 합산 규칙을 반복한다. 실행별·묶음별 새 객체를 만들고 최장 연속 횟수만 최댓값으로 보존한다. 보고서의 값과 필드 순서를 다음 명령으로 대조한다.

```sh
npm run --silent playtest -- --scenario crypt_relic --seeds 2 --prefix audit554 --max-steps 300
npm run --silent qa:loot -- --seed-tag audit554 --evaluation-seeds 1 --holdout-seeds 1 --max-steps 300 --include-l0-content
```

[PR #555](https://github.com/SaehwanPark/gulmasil/pull/555) · 두 정책 보고서의 표준 출력을 `cmp`로 비교했다. 첫 명령은 5직업 × 4정책 × 2시드에서 승리 34·패배 6으로 전체 출력이 일치했다. 두 번째는 현행과 L0(2a5e41a) 포함 450회에서 `protocol.elapsedSeconds` 숫자만 0으로 치환한 뒤 JSON이 바이트 단위로 같았다. 300단계 제한 내 정책 재현이며 밸런스 평가는 아니다. 빈 묶음과 연속 호출, 전 지표 3·2의 집계는 `playtestExperienceMetrics`에서 검사한다. 키 단언 두 행을 제거했다. 도구와 테스트만 변경해 버전은 유지한다.

## 후속 변경과 통합 대조

|항목|변경|엔진 버전|경계|
|---|---|---|---|
|② [기본 콘텐츠](node-content-554.md)|[PR #556](https://github.com/SaehwanPark/gulmasil/pull/556)|2.124.9|원문·변형 팩·캐시·무효 참조|
|③ [목록 키](choices-554.md)|[PR #557](https://github.com/SaehwanPark/gulmasil/pull/557)|2.124.10|반복·확정·취소와 포커스|
|④ [경로와 탐색](navigation-554.md)|[PR #558](https://github.com/SaehwanPark/gulmasil/pull/558)|2.124.11|위험·부력·적 점유·동률·단차|
|⑤ [공개 자세](posture-554.md)|[PR #559](https://github.com/SaehwanPark/gulmasil/pull/559)|2.124.12|식별·활공·회복·보복과 속성 순서|

초기 main과 다섯 변경을 합친 소스를 비교했다. `npm run quality -- --list`의 후보 477건 중 타입 단언 18건과 non-null 단언 2건을 해소했다. 새 후보는 없었다. 나머지 457건은 이 다섯 항목 밖의 기존 후보이며 일괄 면제하거나 모두 결함으로 간주하지 않았다.

### 저장과 재생

[재생 절차](remaster-compat.md)대로 344d539에서 `node --import tsx tools/scenarioAudit.ts capture`로 원본을 만들었다. 2.124.8부터 2.124.11까지 각 버전의 18종 기록이 다음 PATCH의 `check`에서 같은 규칙 83으로 복원됐다. 새 버전 등록을 생략한 별도 사본에서 ENGINE_VERSION만 2.124.99로 바꾸면 타입 검사에서 누락을 검출했다. 저장 스키마나 허용 버전 범위를 완화하지 않았다.

- 추가 대조에서는 2.124.8의 각 record를 inputs가 비고 timeMs가 0인 상태로 열고 원래 입력을 하나씩 replayClock에 전달한 뒤 종료 시각까지 advance했다. 입력 15,599개와 종료 18곳에서 관찰(표시 버전 제외), 플레이어, RNG, 직전 위치 이후의 공개 사건을 순서대로 직렬화했다. undefined에 별도 표식을 붙인 시점별 SHA-256이 2.124.8, 2.124.10, 2.124.11, 2.124.12 모두 같았다.
- 통합본의 `node --import tsx tools/scenarioAudit.ts intervals`와 `pushes`에 같은 원본을 표준 입력으로 전달했다. 입력 사이 15,599곳과 밀침 186곳(대상 187회)에서 정지·복원 시점과 재개 후 400ms의 결과가 일치했다.

### 연대기

두 버전에서 각각 `node --import tsx tools/chronicleAudit.ts --stdio`를 실행했다. [기준 시드·정책과 해석 범위](chronicle.md)는 그대로다. version만 같은 문자열로 바꾼 159행의 출력이 바이트 단위로 일치했다. 표준 입출력을 검증한 기본 경로는 모험 30회와 클래식 20회 모두 승리했다. 나머지 109행은 선택 보상 생략·장비 제한·대체 경로·기존 조작 비교이며 패배도 포함한다. 자동 재생 결과로 사람의 난이도 체감이나 속도 개선을 판단하지 않았다.
