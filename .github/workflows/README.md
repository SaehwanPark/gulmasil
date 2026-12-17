# GitHub Actions

[프로젝트](../../README.md) · [PR 작성 양식](../pull_request_template.md) · [로컬 대응 명령](../../.agents/README.md)

워크플로는 루트의 [패키지 명령](../../package.json)과 [잠금 파일](../../package-lock.json)을 사용한다. 두 워크플로의 실행 결과는 따로 확인한다.

- [ci.yml](ci.yml) — main 대상 PR과 main 푸시에서 의존성과 Chromium을 설치하고 타입·품질·테스트·빌드·브라우저를 검사한다.
- [deploy-pages.yml](deploy-pages.yml) — main 푸시 또는 수동 실행에서 정적 웹 빌드를 만들고 GitHub Pages에 배포한다.
