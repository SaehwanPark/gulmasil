# 시작 화면과 클래식 UI

[상위 안내](../README.md) · [프로젝트](../../README.md)

[Start.tsx](Start.tsx)가 두 모드의 시작 설정을 받는다. 클래식에서는 [App.tsx](App.tsx)가 [GameSession](../application/session.ts)에 명령을 보내고 [렌더러](../renderer/README.md)와 대화창에 관찰을 전달한다. 모험은 [별도 3D 화면](../adventure/README.md)을 사용한다.

## 진입과 화면 상태

- [Start.tsx](Start.tsx) — 언어·모드·시나리오·직업·시드로 시작 링크를 만들고 이어하기를 제공한다.
- [AdventureHistory.tsx](AdventureHistory.tsx) — 모험과 전장 연습의 별도 슬롯·완주 기록을 시작 화면에 표시한다.
- [App.tsx](App.tsx) — 클래식 상태, 입력 모드, 턴 진행, 자동 행동과 대화창 전환을 조정한다.
- [dialogFocus.ts](dialogFocus.ts) — 대화창 안에서 Tab과 Shift+Tab으로 포커스를 순환한다.
- [inputMode.ts](inputMode.ts) — 입력 모드별 키와 행동, 대상 선택과 관찰 문구를 결정한다.
- [messageLog.ts](messageLog.ts) — 공개 사건과 주변 변화를 분류해 플레이어용 메시지를 만든다.
- [runHistoryView.ts](runHistoryView.ts) — 시나리오·규칙별 상위 기록과 현재 선택 가능한 행을 구성한다.
- [start.css](start.css) — 첫 화면의 언어·모드·직업 선택과 반응형 배치를 정의한다.
- [styles.css](styles.css) — 클래식 던전·정보 패널·대화창과 작은 화면의 표시 규칙을 정의한다.

## 탐험과 선택

- [GameMenuModal.tsx](GameMenuModal.tsx) — 새 탐험·저장·불러오기·포기와 도움말을 제공한다.
- [CharacterModal.tsx](CharacterModal.tsx) — 캐릭터 성장·능력치·상태와 장비 정보를 표시한다.
- [InventoryModal.tsx](InventoryModal.tsx) — 가방의 사용·장착·버리기·분해 선택과 확인을 처리한다.
- [ItemPresentation.tsx](ItemPresentation.tsx) — 아이템 효과와 장착 전후 유효 수치·기술 변화를 요약한다.
- [SkillModal.tsx](SkillModal.tsx) — 기술 학습과 슬롯별 교체, 비용·재사용 대기를 표시한다.
- [EncounterModal.tsx](EncounterModal.tsx) — 현재 칸 조우의 선택지와 효과·대가를 안내한다.
- [BossRewardModal.tsx](BossRewardModal.tsx) — 보스 보상 장비 또는 대체 조각을 선택하게 한다.
- [ShopModal.tsx](ShopModal.tsx) — 구매·판매 대상과 가격, 재고와 소지금 제한을 보여준다.
- [ForgeModal.tsx](ForgeModal.tsx) — 등급별 제작 제안과 비용·중복·거절 사유를 표시한다.
- [PortalModal.tsx](PortalModal.tsx) — 관문의 목적지 단서와 잠금 조건, 편도 확인을 제공한다.
- [Minimap.tsx](Minimap.tsx) — 탐색한 지형과 알려진 위치를 작은 지도로 표시한다.
- [LevelMapModal.tsx](LevelMapModal.tsx) — 현재 층의 전체 지도에서 커서로 안전 이동 목적지를 고른다.
- [MessageHistoryModal.tsx](MessageHistoryModal.tsx) — 턴별로 쌓인 전투와 탐험 메시지를 다시 보여준다.
- [RunHistoryModal.tsx](RunHistoryModal.tsx) — 탐험 결과·순위와 사망 원인·최종 장비를 상세히 표시한다.
