# 굴마실 작업 안내

[게임 소개와 스크린샷](../README.md) · [개발 안내](../DEVELOPMENT.md) · [브라우저에서 플레이](https://saehwanpark.github.io/gulmasil/)

작업 전 [공통 지침](../AGENTS.md)과 [분야별 스킬](skills/README.md)을 확인하세요. 스킬을 옮기거나 추가하면 두 목록도 갱신하세요.

## 변경 범위별 검사

루트에서 [check.sh](check.sh)를 실행하세요. 첫 실패에서 멈춥니다.

|명령|검사 범위|
|---|---|
|`.agents/check.sh docs`|작업 트리·인덱스 공백, 로컬 링크, pnpm 예시와 [스킬 등록·지침 참조](../tools/check-agents.ts)|
|`.agents/check.sh replay classic`|같은 인자로 클래식 CLI를 두 번 실행해 출력 비교|
|`.agents/check.sh replay adventure`|같은 인자로 모험 시계 CLI를 두 번 실행해 출력 비교|
|`.agents/check.sh browser e2e/atlas.spec.ts`|빌드 뒤 새 서버에서 지정한 Playwright 검사 실행|
|`.agents/check.sh verify`|타입·품질·단위 계약·빌드·정식 브라우저 검사 전체|

[품질 기준](../docs/engineering/CODE_QUALITY.md) · [검사 도구](../tools/README.md)
