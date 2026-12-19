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
