# 모험에서 식별된 적의 자세와 정보 공개 비교

2026-12-19 · [#554 ⑤](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `10439af` (2.124.11).

`src/application/experimentalClock.ts`의 observeExperimentalClock은 적의 자세와 공개 신원·전투 수치를 한 객체에서 계산한다(P2). 기본 방향, 체형과 체격, 장궁·마법사·결투사·비룡, 비행, 보복의 적용 순서를 유지한다. 이미 식별된 한 적의 자세만 분리하고 시야·사건·조준은 각자의 식별 조건을 유지한다. 필드의 유무와 순서, 0인 회복 방향, 가려진 보복 상대, 지형 규칙 43·44와 활공을 비교한다.

[PR #559](https://github.com/SaehwanPark/gulmasil/pull/559) · 2.124.12. `observedPosture`는 한 관찰 안에서만 사용한다. 식별된 적·보간 중심·일정을 받고 현재 관찰의 시점과 식별 집합을 그대로 쓴다. 베기 경고를 한 번 계산해 위험 여부와 함께 반환한다. 이름·ID와 체력 등은 호출자가 합치므로 속성 순서가 유지된다. 재생 규칙 83은 그대로다.

- `npm test -- enemyPosture distantBodies wyvern crossfire swordMaster hound flight mixedFields arthropods`에서 부모와 변경본 각 87건. 검사 커밋 `00e6fbf`은 공개 관찰 전체를 비교해 가려진 보복 상대의 이름·ID만 바꿔도 행동 후보가 변하지 않고 다시 보일 때 올바른 상대를 공개함을 확인한다.
- 별도 진단 589개 관찰에서 표시 버전만 정규화하고 undefined에 표식을 붙여 속성 유무와 순서까지 비교했다. court-1 전사의 practice_03에서 120ms 북서·540ms 북쪽 조향 후 1,650ms에 규칙 43·44를 비교했다. storm-1 전사는 [광장 진입](../../tools/stroll/wyvern.ts) 직후부터 18,350ms까지 50ms마다 155회(활공 27회) 비교했다. 나머지 432회는 공개 시험장에 기본과 11개 form, 상대 공개 여부, recoveryYaw 미지정·0·0.25, 준비·예고·보복·경직·보행·연사 회복을 조합했다. 이 조합은 관찰 함수 진단용이며 모두 실제로 생성되는 전투라는 의미는 아니다.
- [이동 대조](navigation-554.md)와 같은 클래식 6종과 모험 18종을 부모와 비교했다. `scenarioAudit.ts capture`와 `check`로 2.124.11의 15,599개 입력과 15,304개 공개 사건을 복원했다. `--stdio`로 같은 정책에서 CLI 전체와 표준 입출력 MCP 중간 복원 결과를 엔진에 대조했고 모두 일치했다.
- 2.124.10, 2.124.11, 2.124.12에서 첫 pickup 거부(no_item_here) 후 storm-1 광장 진입, crypt-1728 사냥꾼의 0ms 기본 공격, court-1 감옥 조향을 각각 실행했다. 마지막 입력부터 18,350·1,500·1,650ms까지 한 번에 진행하거나 17ms씩 나누어 진행해 시각·플레이어 자원·RNG·사건 및 공개 관찰이 모두 같았다.
