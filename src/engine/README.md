# RPG 규칙과 클래식 턴

[상위 안내](../README.md) · [프로젝트](../../README.md)

[index.ts](index.ts)가 공개 경계다. [step.ts](step.ts)의 새 런과 행동 전이에서 시작한다. 콘텐츠 정의와 현재 상태, 난수 상태로 다음 결과를 만든다. [세션](../application/README.md)이 이를 호출하고 플레이어에게 보여도 되는 부분을 투영한다.

## 상태와 전이

- [index.ts](index.ts) — 다른 계층이 사용하는 엔진 타입·전이·도우미를 다시 내보낸다.
- [types.ts](types.ts) — 좌표·지도·아이템·액터·명령·사건과 게임 상태의 도메인 타입을 모은다.
- [step.ts](step.ts) — 런 생성과 행동 접수, 보상·경험치·층 전환과 종료 처리를 연결한다.
- [playerTurn.ts](playerTurn.ts) — 한 턴 경과에 따른 플레이어 상태 효과와 재사용 대기를 처리한다.
- [enemyTurn.ts](enemyTurn.ts) — 적 한 턴의 상태 갱신, 행동 선택과 보스 재생을 처리한다.
- [tactics.ts](tactics.ts) — 장비·능력치로 실효 전투 수치와 기술 비용, 피격·상태 결과를 계산한다.
- [events.ts](events.ts) — 사건 종류별 전송·저장 데이터를 검증한다.

## 공간과 생성

- [rng.ts](rng.ts) — 시드를 난수 상태로 변환하고 다음 값과 갱신된 상태를 함께 돌려준다.
- [mapgen.ts](mapgen.ts) — 시드로 방과 통로를 만들고 적·계단·아이템·시설을 배치한다.
- [fov.ts](fov.ts) — 벽의 차폐를 반영해 현재 시야와 누적 탐색 영역을 계산한다.
- [pathfinding.ts](pathfinding.ts) — 허용된 칸과 이동 조건으로 경로를 찾고 두 칸 사이의 방향을 구한다.
- [elevation.ts](elevation.ts) — 높이와 눈 위치를 기준으로 지면 충돌과 노출 여부를 판정한다.
- [settlements.ts](settlements.ts) — 영지에서 안전하게 돌아갈 수 있는 방문지를 추린다.
- [company.ts](company.ts) — 부대원의 계급과 소속·거점 데이터를 검증한다.
- [stature.ts](stature.ts) — 대형 적의 몸체 배율과 약점 크기를 충돌 판정과 렌더러에 공유한다.

## 전리품과 보존

- [loot.ts](loot.ts) — 장비 희귀도·접사와 보상 선택지를 생성하고 반복 보상 이력을 관리한다.
- [equipmentPreview.ts](equipmentPreview.ts) — 장착 전후 능력치·기술·특수 효과의 차이를 원본 변경 없이 산출한다.
- [forge.ts](forge.ts) — 조각 비용과 장비 등급별 제작 제안을 정하고 분해량을 계산한다.
- [stateSchemas.ts](stateSchemas.ts) — 좌표·능력치·위험 지형·사망 원인 등 여러 저장 구조의 공통 검증기를 둔다.
- [save.ts](save.ts) — 런 상태를 직렬화하고 이전 형식 이관과 저장 구조·참조 검증을 수행한다.
- [records.ts](records.ts) — 종료 결과·사망 원인을 요약하고 기록을 규칙별로 분류해 순위를 계산한다.
