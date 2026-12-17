# 검사용 장면과 기록

[상위 안내](../README.md) · [프로젝트](../../README.md)

[계약 검사](../README.md)와 [브라우저 검사](../../e2e/README.md)에서 불러온다. 배치를 바꾸거나 이동을 생략한 진단과 원본 입력 재생을 구분한다. 전이는 [세션](../../src/application/README.md)과 [엔진](../../src/engine/README.md)에 맡긴다.

- [clock-travel.json](clock-travel.json) — 층 전환과 동결 시점을 재현할 시각별 명령 기록이다.
- [pass-shot.json](pass-shot.json) — 고갯길에서 사격을 재현할 입력 기록이다.

## 시작 조건

- [dive.ts](dive.ts) — 비행 적의 급강하를 재현할 모험 상태를 만든다.
- [expedition.ts](expedition.ts) — 생성 진단을 위해 관문까지의 이동을 생략하고 실제 지역 전환을 실행한다.
- [openArena.ts](openArena.ts) — 장애물이 없는 시험장에 원하는 적과 플레이어를 배치한다.
- [pass.ts](pass.ts) — 고갯길과 복도에서 거리·시야를 대조할 기준 상태를 제공한다.
- [terrace.ts](terrace.ts) — 단상과 경사로의 높이 차이를 시험할 모험 상태를 제공한다.
- [forgottenKingdomA0.ts](forgottenKingdomA0.ts) — 잊힌 왕국의 초기 분기 사례를 별도 팩으로 구성한다.
- [goldenAbyssB0.ts](goldenAbyssB0.ts) — 황금의 심연 대표 구역용 팩과 시나리오 ID를 제공한다.
- [sevenCitadelsD0.ts](sevenCitadelsD0.ts) — 성채 거점과 대표 인장 관문을 재현하는 팩을 구성한다.
