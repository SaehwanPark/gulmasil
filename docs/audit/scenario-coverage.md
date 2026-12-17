# 모험과 클래식의 시나리오별 적용 범위

2026-12-17 · [#393](https://github.com/SaehwanPark/gulmasil/issues/393). 기준 main은 `c956363`이다. 점프 경로와 레벨 경험치를 포함하며 영어 UI는 #400 작업본에서 대조한다.

[시나리오 접근 조건](../../src/application/scenarioAccess.ts)과 실제 정식 팩을 함께 확인한다. 현재 규칙으로 새로 시작한 실행, 이전 저장의 고정 규칙, 공개 관찰만 쓰는 정책, 배치와 정답을 아는 진단을 구분한다. [기존 이동 계약](../../tests/legacyMovement.contract.test.ts)의 일곱 모험에는 점프를 추가하지 않는다.
