# 공개 지형의 경로와 탐색 비교

2026-12-19 · [#554 ④](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `a822e4a` (2.124.10).

`src/application/session.ts`의 findKnownPath와 findNearestExplorationTarget이 공개 위험·장화·지형과 모서리 통과 규칙을 따로 관리한다(P2). 칸의 안전과 두 칸 사이 이동만 공유한다. 목표의 가시 적 허용은 명시적으로 분리하고 A*의 행·열 동률 순서와 BFS 방향 순서는 보존한다. 실제 세션과 공개 관찰을 축소한 격자에서 전체 경로, 경계, 첫 명령과 중단을 비교한다.

[PR #558](https://github.com/SaehwanPark/gulmasil/pull/558) · 2.124.11, 규칙 83 유지. `canEnterKnownTile`은 지형을 먼저 검사하고 목적지가 주어진 경우에만 그 칸의 적을 허용한다. `canCrossKnownEdge`는 지면이 없는 grid에서만 groundWaypoint를 생략한다. 빈 큐의 종료를 명시해 단언 한 건을 제거했다.

- `npm test -- navigation.contract boots.contract ground.contract legacyMovement.contract clockAuto.contract` 부모와 변경본 각 51건. 별도 진단에서는 3×3의 중심을 시작 바닥으로 두고 나머지 여덟 칸에 wall·unknown·floor·spike_trap을 모두 대입했다. 적·아이템·장화·고도 없는 65,536개 격자 × 규칙 5·6에서 아홉 목표 전체 경로, 탐색 경계, decideAuto(explore, 0)의 첫 결정 JSON이 모두 일치했다. 부력·높이와 적 점유는 계약 테스트에 따로 뒀다.
- 클래식 6종에서 audit554 전사로 첫 하강 거부(저장 불변), 탐색 경계까지 stepTowards 1보, autoExplore 최대 12보, 저장 후 wait를 실행했다. 복원 후 같은 대기와 대조하고 부모와 명령·공개 관찰·사건·비용·상태·난수를 비교했다. 버전 외 일치했다. [전송 대조](../../tools/verifyTransport.ts)의 checkClassicTransport로 CLI(e,e,wait)와 stdio MCP(수락 명령·공개 사건)도 확인했다.
- [모험 대조 절차](remaster-compat.md)의 `node --import tsx tools/scenarioAudit.ts capture`로 부모에서 생성한 18개 입력열을 변경본의 `check`로 검사했다. 규칙 83의 입력 15,599개와 공개 사건 15,304개에서 전체 재생·중간 기록·브라우저 저장 복원 후 종료 시각·관찰·사건 순서·난수가 일치했다. 원본의 버전은 재생 기록에 유지한다. 영지·지옥 마실과 연습 전장은 경로를 아는 조건이다.
