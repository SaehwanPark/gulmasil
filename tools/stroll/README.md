# 지옥 마실 정책과 계측

[상위 안내](../README.md) · [프로젝트](../../README.md)

[strollPlayer.ts](../strollPlayer.ts)와 [strollRoute.ts](../strollRoute.ts)에서 각각 제약 정책과 경로 진단을 실행한다. [실시간 세션](../../src/application/experimentalClock.ts)이 결과를 결정한다. 내부 진단 결과를 다음 행동의 근거로 쓰지 않는다.

## 구성

- [policy.ts](policy.ts) — 지원 장면과 종족, 지각·지연·오차 조건을 검증하고 공개 관찰로 행동을 결정한다.
- [run.ts](run.ts) — 제약 정책의 결정과 입력 적용을 구분해 실행하고 종료 이유를 기록한다.
- [travel.ts](travel.ts) — 미리 정한 경로에서 전장별 이동·교전·회수와 다음 전환을 연결한다.
- [duel.ts](duel.ts) — 강적과의 교전에서 높이·거리·약점에 맞는 조준과 회피를 구성한다.
- [raid.ts](raid.ts) — 보관소 좌표로 접근해 도약·회수·복귀하는 시각별 입력을 만든다.
- [return.ts](return.ts) — 경로를 아는 `guarded` 대조군이 실제 위치로 경유점을 다시 조준하고 멎었을 때 보이는 적을 상대한다. [입력과 한계](../../docs/audit/remaster-routes.md)를 참고한다.
- [metrics.ts](metrics.ts) — 실행 기록으로 조우·노출과 교전 구간, 입력 결과를 집계한다.
- [pressure.ts](pressure.ts) — 입력 재생 뒤 내부 적 상태를 읽어 동시 위협과 전장별 압박을 분석한다.
- [compare.ts](compare.ts) — 실험 계획과 기준 결과를 검증해 배치가 같은 실행을 짝짓고 차이를 구한다.
- [startup.ts](startup.ts) — 별도 Vite 번들에서 팩 로딩·DOM·WebGL을 제외한 동기 초기화 구간을 잰다.
