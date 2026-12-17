# 콘텐츠 팩 조립과 검증

[상위 안내](../README.md) · [프로젝트](../../README.md)

[브라우저](browserPack.ts)와 [Node](nodePack.ts)가 같은 [기본 YAML](../../content/base/README.md)을 읽어 검증한 팩을 만든다. 엔진은 이 팩의 ID로 정의를 참조한다. 내용 추가는 [콘텐츠 저작 가이드](../../docs/CONTENT_AUTHORING.md)를 따른다.

## 구성

- [browserPack.ts](browserPack.ts) — Vite의 원문 가져오기로 읽은 정의를 브라우저용 팩으로 조립하고 재사용한다.
- [nodePack.ts](nodePack.ts) — 파일에서 YAML을 읽어 CLI·MCP·테스트용 팩을 생성한다.
- [schema.ts](schema.ts) — 각 정의의 구조와 참조·수치·시나리오 제약을 검증해 ID별로 색인한다.
- [clues.ts](clues.ts) — 분기 지역의 단서와 결정 지점 간 연결이 올바른지 검사한다.
- [heroes.ts](heroes.ts) — 일반 직업과 전장 종족을 나누고 시나리오별 캐릭터를 조회한다.
- [stroll.ts](stroll.ts) — 전편 전장 순서와 목표에서 연습 전장 목록을 만든다.
- [strollPack.ts](strollPack.ts) — 지옥 마실과 연습용 시나리오·직업을 기본 팩에 더한다.
- [probe.ts](probe.ts) — 별도 검증 빌드에서만 실험 장면과 정의를 추가한다.
