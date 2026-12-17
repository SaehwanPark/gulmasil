# 브라우저 환경 경계

[상위 안내](../README.md) · [프로젝트](../../README.md)

[클래식 UI](../ui/README.md)와 [모험 컨트롤러](../adventure/controller.ts)가 저장과 소리를 요청한다. 저장값의 의미는 [엔진](../engine/save.ts)과 [모험 저장](../application/adventureSave.ts)이 검증한다.

## 구성

- [build.ts](build.ts) — 검증 빌드를 식별하고 정식 저장과 분리된 키 접두어를 고른다.
- [storage.ts](storage.ts) — 클래식 저장 슬롯과 기록을 브라우저에서 읽고 쓰며 접근 실패를 반환한다.
- [adventureStorage.ts](adventureStorage.ts) — 모험·연습별 저장과 종료 이력을 관리하고 다른 런의 저장을 보호한다.
- [audio.ts](audio.ts) — 음소거 설정을 기억하고 클래식 효과음의 생명주기를 관리한다.
