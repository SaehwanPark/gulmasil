# 기본 콘텐츠 원문과 변형 팩의 격리

2026-12-19 · [#554 ②](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `344d539` (2.124.8).

`src/content/nodePack.ts`의 기본 파일 선택을 C1·C2·C3·주요 보상 테스트와 A0·B0·D0 시나리오가 반복한다(P2). 일지와 구역 검증도 다섯 파일을 다시 지정한다. Node에서만 여섯 원문을 새로 읽고 검증 전 시나리오 변형은 각 호출자가 소유한다. 제품 팩의 확장과 캐시, fixture별 캐시, 과거 Git 리비전을 읽는 전리품 QA는 분리한다.

기본 팩과 세 시나리오의 정의 및 순서, 잘못된 입력의 오류 위치, 시나리오 간 격리와 진단 빌드의 경계를 대조한다.

[PR #556](https://github.com/SaehwanPark/gulmasil/pull/556) · Node 로더가 바뀌어 2.124.9로 올렸다. `loadBaseRaw`는 파일만 읽는다. 세 종류의 편집용 문서에서 쓰는 필드만 검사하고 완성 팩 검증은 기존 buildContentPack에 맡겼다. 원문 단언 16개와 수호자 조회 단언 1개를 기준표에서 제거했다.

- 부모와 변경본에서 일반 환경 및 `VITE_GULMASIL_PROBE=1`을 각각 새 프로세스로 실행했다. getNodeContentPack(crypt_relic), A0·B0·D0(각각 추가한 시나리오)를 두 번씩 읽어 캐시 일치를 확인했다. 시드 `audit554`, warrior, createNewRun과 첫 wait 결과를 팩과 함께 직렬화했다. Map·Set은 순서대로 배열화하고 상태 version만 통일한 뒤 `cmp`가 일치했다.
- 원문 여섯 필드를 하나씩 `[`로 교체했을 때 같은 파일의 `<root>`에서 같은 오류가 났다. C2는 미등록 보상 참조의 파일과 선택지 경로도 검사한다. `npm test -- nodeRaw c1Relational c2Rewards c3Nonlinear majorRewardSelection zoneMapgen journal` 및 `VITE_GULMASIL_PROBE=1 npm test -- nodeRaw`로 확장 전후의 격리를 확인한다.

후속 PATCH에서 부모의 입력 재생을 시도하자 동적 버전 키 때문에 직전 버전이 빠지는 문제가 드러났다. 첫 PATCH부터 `clockSession.ts`의 규칙 표에 2.124.8과 새 버전을 명시했다. 등록된 버전만 허용하고 현재 버전과 규칙의 일치는 컴파일 때 확인한다. 원래 규칙 83과 저장 형식은 유지한다.
