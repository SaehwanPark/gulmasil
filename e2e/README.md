# 브라우저 상호작용 검사

[프로젝트](../README.md)

저장소 루트에서 `.agents/check.sh browser`가 빌드와 새 서버를 준비한다. 한 파일은 `.agents/check.sh browser e2e/language.spec.ts`처럼 고른다. [Playwright 설정](../playwright.config.ts)이 [앱](../src/main.tsx)을 Chromium에 열고, 일부 검사는 [시험 장면](../tests/fixtures/README.md)이나 실제 저장을 사용한다.

## 시작·입력·저장

- [start.spec.ts](start.spec.ts) — 모드별 지원 조합과 잘못된 링크, 선택 전 지연 로딩을 확인한다.
- [language.spec.ts](language.spec.ts) — 한영 전환 중 입력·포커스, 기록과 저장 복원, 언어별 결과를 대조한다.
- [adventure.spec.ts](adventure.spec.ts) — 모험 입력과 시계, 전투·층 이동·탈출 및 모드별 번들 로딩을 확인한다.
- [adventure-save.spec.ts](adventure-save.spec.ts) — 정지 복원·기존 슬롯 보존과 읽을 수 없는 모험 저장을 확인한다.
- [auto.spec.ts](auto.spec.ts) — 수동 입력과 위험 감지 시 모험 자동 행동이 멈추는지 검사한다.
- [options.spec.ts](options.spec.ts) — 정지 중 조작 재배정과 동작 감소·좁은 화면 설정을 확인한다.
- [pointer-lock.spec.ts](pointer-lock.spec.ts) — 실제 포인터 잠금 해제와 재개, 이동 중 마우스 입력을 확인한다.
- [loadout.spec.ts](loadout.spec.ts) — 기술·물약 입력 배정과 교전 중 학습 잠금, 단축 표시를 확인한다.
- [pack.spec.ts](pack.spec.ts) — 모험 가방의 예약·장비 비교와 정지 중 관리 동작을 확인한다.
- [experience.spec.ts](experience.spec.ts) — 작은 화면의 긴 장비명·상태 효과와 승급 전후 경험치 막대를 검사한다.

## 클래식 화면

- [classic-adapters.spec.ts](classic-adapters.spec.ts) — 브라우저 키 입력을 같은 클래식 세션의 거부·대기 결과와 대조한다.
- [smoke.spec.ts](smoke.spec.ts) — 첫 화면과 캔버스, 턴·탐험·관찰·기록·관문 조작의 기본 경로를 검사한다.
- [equipment-preview.spec.ts](equipment-preview.spec.ts) — 가방의 장착 미리보기와 긴 목록·아이템 조작을 확인한다.
- [forge-ux.spec.ts](forge-ux.spec.ts) — 대장간 진입과 분해·제작·보상·복원, 키보드와 포인터를 검사한다.
- [run-history-groups.spec.ts](run-history-groups.spec.ts) — 재련 규칙별 순위와 이전 탐험 기록의 행 선택을 대조한다.
- [ui-ux-gate.spec.ts](ui-ux-gate.spec.ts) — 여러 화면 크기에서 클래식 UI의 가림·스크롤·키보드 접근성을 확인한다.

## 지형·모험 캠페인

- [campaigns.spec.ts](campaigns.spec.ts) — 장기 모험의 편도 관문 확인과 제작 장비 보존을 검사한다.
- [stairs.spec.ts](stairs.spec.ts) — 계단 왕복 애니메이션과 도착층의 논리 시계를 대조한다.
- [expedition.spec.ts](expedition.spec.ts) — 음향·동작을 줄이고 골짜기와 성소를 거쳐 퇴각한다.
- [village.spec.ts](village.spec.ts) — 광장에서 시설에 들어가 거래·제작을 취소하고 출정한다.
- [pass.spec.ts](pass.spec.ts) — 고갯길의 시점과 이동·사격을 공개 입력과 비교한다.
- [march.spec.ts](march.spec.ts) — 영지 지도와 지역 연결도에서 드러나는 정보와 귀환 안내를 확인한다.
- [survey.spec.ts](survey.spec.ts) — 측량도·수문과 주민 제보, 일지의 저장 복원을 검사한다.
- [terrace.spec.ts](terrace.spec.ts) — 경사와 단상에서 이동·시점·기술 조준을 확인한다.
- [weather.spec.ts](weather.spec.ts) — 숲을 재방문해 네 날씨의 빛과 회전·복원을 비교한다.
- [sky.spec.ts](sky.spec.ts) — 원경과 성채 윤곽, 미탐험 지형의 시각 정보를 대조한다.
- [distance.spec.ts](distance.spec.ts) — [거리 전환](../docs/audit/distance-final.md)의 조명·몸체·줄눈과 실제 차폐, 회전, 전장별 버퍼 한도를 검사한다. 한 작업자에서 진단 번들만 공유하고 각 검사는 새 페이지에서 실행한다.
- [drawDistance.ts](drawDistance.ts) — 같은 관찰에서 WebGL 픽셀과 프레임 간격을 측정하고 화면 밖 생략 여부에 따른 결과를 대조한다.

## 교전과 전장

- [atlas.spec.ts](atlas.spec.ts) — 큰 지도 정지·확대·목적지·포커스와 첫 점프 경로를 확인한다.
- [districts.spec.ts](districts.spec.ts) — 외곽과 지붕에서 정지 지도·방문 경로·턱 잡기와 복원을 확인한다.
- [contact.spec.ts](contact.spec.ts) — 사격 명중 후 HP·방향 단서와 공격 반응을 확인한다.
- [dive.spec.ts](dive.spec.ts) — 복원된 급강하 예고를 옆걸음으로 피하고 반격한다.
- [orders.spec.ts](orders.spec.ts) — 여러 전장의 장치·귀환과 겹치는 공격 예고를 확인한다.
- [quiet-approach.spec.ts](quiet-approach.spec.ts) — 이동 중 잠행·감지, 적 목격과 기록 소멸을 확인한다.
- [threats.spec.ts](threats.spec.ts) — 동작 감소 중 정예 표식·보스 공격과 위험 표시를 비교한다.
- [probe.spec.ts](probe.spec.ts) — 검증 빌드에서만 여는 시험 장면과 점프·전장 진행을 확인한다.
