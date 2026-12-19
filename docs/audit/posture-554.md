# 모험에서 식별된 적의 자세와 정보 공개 비교

2026-12-19 · [#554 ⑤](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `10439af` (2.124.11).

`src/application/experimentalClock.ts`의 observeExperimentalClock은 적의 자세와 공개 신원·전투 수치를 한 객체에서 계산한다(P2). 기본 방향, 체형과 체격, 장궁·마법사·결투사·비룡, 비행, 보복의 적용 순서를 유지한다. 이미 식별된 한 적의 자세만 분리하고 시야·사건·조준은 각자의 식별 조건을 유지한다. 필드의 유무와 순서, 0인 회복 방향, 가려진 보복 상대, 지형 규칙 43·44와 활공을 비교한다.
