# 브라우저와 게임 소스

[프로젝트](../README.md) · [개발 지침](../AGENTS.md) · [도구](../tools/README.md) · [계약 검사](../tests/README.md) · [브라우저 검사](../e2e/README.md)

[main.tsx](main.tsx)에서 콘텐츠 팩과 표시 언어를 고르고 검증한 시작 설정에 맞춰 모험 또는 클래식 UI를 연다. 두 모드는 같은 RPG 규칙과 콘텐츠를 공유한다. 모험의 실시간 판정과 클래식의 턴 진행은 각 세션이 소유한다.

## 작업별 출발점

|찾는 내용|구현|검증|
|---|---|---|
|모험 HUD와 조작|[화면](adventure/Adventure.tsx) · [입력](adventure/controller.ts) · [논리 시계](application/experimentalClock.ts)|[경험치 배치](../e2e/experience.spec.ts) · [공개 세션 재생](../tools/scenarioAudit.ts)|
|클래식 턴|[UI](ui/App.tsx) · [세션](application/session.ts) · [전이](engine/step.ts)|[턴 경계](../tests/classicTurnBoundary.contract.test.ts) · [CLI](../tools/cli.ts)|
|저장과 복원|[클래식](engine/save.ts) · [모험](application/adventureSave.ts)|[모험 저장](../tests/adventureSave.contract.test.ts) · [브라우저 저장](../e2e/adventure-save.spec.ts)|
|콘텐츠·언어|[팩 검증](content/schema.ts) · [번역](i18n/presentation.ts)|[원문과 번역](../tests/language.contract.test.ts) · [언어 전환](../e2e/language.spec.ts)|

## 파일과 하위 디렉터리

- [main.tsx](main.tsx) — 시작 설정을 읽고 선택한 모드의 React 화면을 지연 로딩한다.
- [vite-env.d.ts](vite-env.d.ts) — Vite가 제공하는 브라우저 타입을 선언 범위에 넣는다.
- [adventure](adventure/README.md) — 3D 모험의 입력과 HUD, 장면·음향을 담당한다.
- [application](application/README.md) — 모드별 세션, 모험의 공간·시간 처리와 공개 관찰을 제공한다.
- [content](content/README.md) — 데이터 정의를 검증해 브라우저와 Node에서 공통으로 쓰는 팩을 구성한다.
- [engine](engine/README.md) — RPG 규칙과 던전 생성, 클래식 턴·저장을 담당한다.
- [i18n](i18n/README.md) — 한국어와 영어 문구를 게임 식별자와 분리한다.
- [platform](platform/README.md) — 브라우저의 저장소와 오디오, 빌드별 키를 관리한다.
- [renderer](renderer/README.md) — 클래식의 2D 타일, 카메라와 전환 효과를 표시한다.
- [ui](ui/README.md) — 시작 화면과 클래식의 탐험·메뉴·기록을 구성한다.
