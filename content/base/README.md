# 기본 팩 YAML

[게임 데이터](../README.md) · [콘텐츠 저작 가이드](../../docs/CONTENT_AUTHORING.md) · [검증 스키마](../../src/content/schema.ts)

[브라우저 로더](../../src/content/browserPack.ts)와 [Node 로더](../../src/content/nodePack.ts)가 같은 파일을 읽는다. 다른 정의를 가리킬 때는 ID를 쓰고 참조와 배치 조건을 함께 검사한다.

- [classes.yaml](classes.yaml) — 직업별 초기 능력치·기술·장비와 성장 선택을 정의한다.
- [enemies.yaml](enemies.yaml) — 적·보스의 역할·능력치와 전투 특성을 정의한다.
- [items.yaml](items.yaml) — 소모품·장비·접사와 보상용 아이템을 정의한다.
- [scenarios.yaml](scenarios.yaml) — 시나리오 목표·구역·조우·관문과 진행 조건을 정의한다.
- [skills.yaml](skills.yaml) — 기술의 대상·비용·범위·재사용과 효과를 정의한다.
- [statuses.yaml](statuses.yaml) — 상태 효과의 행동 제한·지속 피해·능력치 변화를 정의한다.
