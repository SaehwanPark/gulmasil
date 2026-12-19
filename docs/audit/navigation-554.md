# 공개 지형의 경로와 탐색 비교

2026-12-19 · [#554 ④](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `95b3c8c` (2.124.10).

`src/application/session.ts`의 findKnownPath와 findNearestExplorationTarget이 공개 위험·장화·지형과 모서리 통과 규칙을 따로 관리한다(P2). 칸의 안전과 두 칸 사이 이동만 공유한다. 목표의 가시 적 허용은 명시적으로 분리하고 A*의 행·열 동률 순서와 BFS 방향 순서는 보존한다. 실제 세션과 공개 관찰을 축소한 격자에서 전체 경로, 경계, 첫 명령과 중단을 비교한다.
