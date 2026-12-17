# 한국어와 영어 표시

[상위 안내](../README.md) · [프로젝트](../../README.md)

[시작점](../main.tsx)이 URL과 브라우저 설정에서 언어를 고른다. [번역 기준](../../docs/v2/LANGUAGE.md)에 따라 표시할 때만 변환하고 원본 팩·시드·저장은 보존한다. [대조 검사](../../tests/language.contract.test.ts)는 정의와 문구의 치환 자리를 점검한다.

## 구성

- [language.ts](language.ts) — 유효한 표시 언어를 선택·저장하고 문서 제목과 lang 속성을 맞춘다.
- [launch.ts](launch.ts) — 직업·종족·시나리오·연습 전장의 ID별 영어 이름과 소개를 제공한다.
- [messages.ts](messages.ts) — 시작 화면과 기록의 문구, 수량과 단위 표기를 제공한다.
- [english.ts](english.ts) — 두 모드의 화면 문구와 사건·거부 사유를 영어 어순에 대응시킨다.
- [content.ts](content.ts) — 팩 안의 정의 경로와 한국어 원문·영어 번역을 한 행으로 관리한다.
- [presentation.ts](presentation.ts) — 변수 치환과 복수형, 이전 저장의 조합된 이름과 결과 문구를 표시한다.
