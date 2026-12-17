# 저장소 작업 지침과 검사

[프로젝트](../README.md) · [공통 지침](../AGENTS.md) · [품질 기준](../docs/engineering/CODE_QUALITY.md)

[check.sh](check.sh)는 저장소 루트로 이동한 뒤 [패키지 명령](../package.json)과 [검사 도구](../tools/README.md)를 호출한다. 한 단계가 실패하면 뒤 단계는 실행하지 않는다.

|루트에서 실행할 명령|검사 범위|
|---|---|
|`.agents/check.sh docs`|작업 트리·인덱스 공백과 [스킬 등록·지침 참조](../tools/check-agents.ts)|
|`.agents/check.sh replay classic`|같은 인자로 클래식 CLI를 두 번 실행해 출력 비교|
|`.agents/check.sh replay adventure`|같은 인자로 모험 시계 CLI를 두 번 실행해 출력 비교|
|`.agents/check.sh browser e2e/atlas.spec.ts`|빌드 뒤 새 서버에서 지정한 Playwright 검사 실행|
|`.agents/check.sh verify`|타입·품질·단위 계약·빌드·정식 브라우저 검사 전체|

[skills](skills/README.md)에서 작업 영역에 맞는 절차를 고른다. 스킬을 추가하거나 이동하면 [AGENTS.md](../AGENTS.md)의 등록과 두 안내의 경로를 함께 맞춘다.
