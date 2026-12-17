# TypeScript 함수 문서 검사

[#395](https://github.com/SaehwanPark/gulmasil/issues/395)의 기준은 Git에 추적된 .ts와 .tsx의 본문이 있는 함수다. [소스](../../src/README.md)·[도구](../../tools/README.md)·[계약 검사](../../tests/README.md)·[브라우저 검사](../../e2e/README.md)와 루트 설정을 포함한다. 의존성·생성물은 제외한다. 기준 커밋 `2430226`은 4,560개 구현 중 화살표 함수 3,581개다.

함수 선언과 메서드는 선언 앞에, 이름이 있는 화살표 함수는 해당 변수를 선언하는 문장 앞에 설명을 둔다. 인라인 콜백은 그 콜백이 담당하는 조건·부수 효과나 관찰 범위를 바로 앞에서 설명한다. 오버로드는 외부 호출자가 볼 시그니처도 검토한다. [품질 기준](../engineering/CODE_QUALITY.md)을 유지하고 문서 연결을 위해 함수의 실행 구조를 변경하지 않는다.

## 재현

[검사기](../../tools/check-tsdoc.ts)는 루트에서 `git ls-files -z`로 파일을 나열한다. `ts.isFunctionLike`인 구현을 세고 TypeScript가 연결한 문서 중 본문 설명이 있는 것을 한 번만 인정한다. 별도 오버로드 선언은 구현 수와 분리한다. 누락은 파일·행·열과 함수 종류를 표준 오류로 보내고 종료 코드 1을 반환한다. 일치하는 추적 파일이 없는 경로도 실패다.

```sh
node --import tsx tools/check-tsdoc.ts
node --import tsx tools/check-tsdoc.ts --list src/engine
node --import tsx tools/check-tsdoc.ts src/application/session.ts tools/check-tsdoc.ts
```

`7cb4bf6`에서 구현 4,623개, 화살표 3,621개, 기존 설명 418개, 누락 4,205개다. 별도 오버로드 선언은 없다. 검사기와 이후의 추적 파일도 최종 집계에 포함한다. 빈 주석과 타입만 적은 태그는 설명으로 세지 않는다. 문장의 정확성과 유용성은 파일별로 검토한다.

TypeScript 언어 서비스의 getQuickInfoAtPosition으로 선언과 변수 위의 설명이 이름에 표시되는 것을 확인했다. 익명 콜백의 설명은 ts.getJSDocCommentsAndTags로 연결을 검사한다. 매개변수 위에 마우스를 올렸을 때 콜백 전체 설명이 표시되지는 않는다. 한 줄 객체 안의 메서드는 여는 중괄호 옆에 문서를 두면 연결되지 않아 줄을 나누고 메서드 위에 둔다.

## 최종 집계

`node --import tsx tools/check-tsdoc.ts --list`로 추적 파일 340개를 확인했다. 소스 2,235개, 도구 534개, 계약 검사와 준비 코드 1,492개, 브라우저 검사 368개로 구현 총 4,629개다. 화살표 함수는 3,622개다. 별도 오버로드 선언과 문서 누락은 모두 0개다. 루트의 Vite·Vitest·Playwright 설정 세 파일에는 함수 구현이 없다.

도구의 소스 해시를 비교하는 [지옥 마실 정책 실험](../../tools/stroll/README.md)은 설명만 추가해도 이전 보고서와 제어기가 달라질 수 있다. 이전 결과를 덮어쓰지 않고 같은 코드에서 두 조건을 다시 측정한다.

## 모듈 검토

함수 본문과 선언 형태가 바뀌지 않았는지 주석을 제외한 구문 트리를 대조한다. [품질 기준표](code-quality-baseline.tsv)는 구문에 포함된 콜백 주석도 식별자에 들어간다. 해당 인용문에만 같은 문구를 넣고, 주석을 제외한 파일·규칙·선언·구문·발생 횟수가 모두 같은지 대조한다. 기존 480건의 제거 조건과 검사기는 유지한다.

|검토 범위|구현|화살표|미문서화|확인한 계약|
|---|---:|---:|---:|---|
|[engine](../../src/engine/README.md)|409|236|0|층 생성 재시도와 난수 소비, 시야·보상 공개, 처치 및 상태 처리 순서, 직전 저장 이관|
|[application](../../src/application/README.md)|796|548|0|클래식 세션, 동결한 층과 구 규칙 복원, 시야·목격, 지형 생성과 충돌, 동일 시각의 예약 처리|
|[main.tsx](../../src/main.tsx)|3|3|0|모드별 지연 로드와 내보내기 방식|
|[content](../../src/content/README.md)|45|27|0|정의 참조와 실제 배치, 단서·통행·희귀 보상 조건|
|[i18n](../../src/i18n/README.md)|25|12|0|저장된 문장과 치환 인수, 시드 보존|
|[platform](../../src/platform/README.md)|31|12|0|저장 실패와 슬롯 분리, 음소거와 효과음 우선순위|
|[renderer](../../src/renderer/README.md)|40|25|0|화면 좌표, 장면 초기화와 해제, 전환 번호와 완료 통지|
|[adventure](../../src/adventure/README.md)|523|342|0|실시간 입력 예약·정지와 포커스, 현재 목격과 기억, 예고와 연출 시간, WebGL·오디오 해제|
|[ui](../../src/ui/README.md)|363|310|0|언어·시드·모드, 턴과 연출 완료, 조준·관찰, 거래 후 초점과 기록 그룹|
|[tools](../../tools/README.md)와 [stroll](../../tools/stroll/README.md)|534|380|0|CLI·MCP 세션, 감사 도구의 공개 관찰과 내부 집계, 계측 단위와 분모, 재생과 실패|
|[tests](../../tests/README.md) 실행 경계·저장 및 클래식과 공통 RPG|581|566|0|실제 세션·MCP·CLI, 가상 시계와 턴, 저장 이관, 경험치·장비와 보상 이력|
|[tests](../../tests/README.md) 시나리오·배치와 지옥 마실|493|454|0|경로와 생성 예산, 전투를 생략한 관문 전이, 실제 입력 재생, 적의 목격·명령과 장비 공개|
|[tests](../../tests/README.md) 모험 시간·이동·전투와 화면 및 [fixtures](../../tests/fixtures/README.md)|418|367|0|조작·판정 경계의 밀리초, 시야와 수색, 도약·추락, 공개 정보와 진단 배치|
|[e2e](../../e2e/README.md)|368|340|0|실제 입력·포커스와 저장, 모드·언어 전환, 권한을 가진 장면 준비와 공개 관찰, WebGL 측정|
