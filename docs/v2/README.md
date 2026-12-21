# 굴마실 v2 — 모험 모드 확장 제안

**현재 지원 범위**는 [2.124.4 출시 검증](../audit/v2-release.md)과 [시나리오 적용표](../audit/scenario-coverage.md)에 정리했다. 정규 여섯 화, 단기 두 편과 전장 연습 열 곳의 기본 조작은 공통이다. 이전 저장은 당시 규칙으로 이어간다.

v2.0.0의 지원 범위는 [출시 판정](../audit/v2-release.md)과 [화면·성능 검증](../audit/v2-gui.md)에 정리했다. 아래 설계에는 이후 확장 목표도 포함한다. 이 문서군은 v2 모험 모드에 한해 기존 [프로젝트 제안서](../PROJECT_PROPOSAL.md)의 실시간 전투 제외 전제를 확장한다. 클래식 모드의 계약과 기존 [AGENTS.md](../../AGENTS.md), [코드 품질 규범](../engineering/CODE_QUALITY.md)은 유지한다.

- [심연의 연대기](../CHRONICLE.md)와 [전 직업 완주·저장 검증](../audit/chronicle.md)에서 현재 정규 모험 여섯 화와 클래식 지원 범위를 확인한다.
- [ENGINE.md](ENGINE.md): 공통 RPG 도메인, 모드별 권위 공간·시간, 관찰, 저장 및 재현 계약.
- [QUALITY_BENCHMARKS.md](QUALITY_BENCHMARKS.md): DCSS·Barony·Minecraft Dungeons 장기 품질 기준.
- [POST_MVP_DIRECTION.md](POST_MVP_DIRECTION.md): v2.0.3 플레이 피드백 및 후속 개선 방향.
- [EXPERIENCE.md](EXPERIENCE.md): 조작, 타겟팅, 전투 감각, 등급 표현, UI 및 아트.
- [MVP_PLAN.md](MVP_PLAN.md): 실행 DAG, 콘텐츠 범위, 평가 및 출시 게이트.
- [concept-art/README.md](concept-art/README.md): 3종 시각 청사진과 적용 경계 ([Imgur 앨범](https://imgur.com/a/gn6zbNi)).
- [SWORDSMAN_KATANA.md](SWORDSMAN_KATANA.md): 3D 모험 신규 클래스 '검사'·전용 무기 '카타나'·공용 쳐내기/방패 저스트 디펜스·기존 직업 리밸런싱 설계 기준선 (미구현).

MVP 구현 이력과 의존 관계: [총괄 #139](https://github.com/SaehwanPark/gulmasil/issues/139). 클래식 엔진 분리와 회귀 근거는 [#140](https://github.com/SaehwanPark/gulmasil/issues/140) 및 [감사 기록](../audit/v2-classic-boundary.md)을 참조한다. 독립 시계 [#141](https://github.com/SaehwanPark/gulmasil/issues/141)에 [브라우저 탐험 실험](EXPERIENCE.md#crypt)을 연결했다.

[후속 개선 방향](POST_MVP_DIRECTION.md)의 작업 순서는 공간 [#189](https://github.com/SaehwanPark/gulmasil/issues/189) → 직접 공격 [#190](https://github.com/SaehwanPark/gulmasil/issues/190) 및 적 행동 [#191](https://github.com/SaehwanPark/gulmasil/issues/191) → 광역·환경 [#193](https://github.com/SaehwanPark/gulmasil/issues/193) → 통합 검증 [#194](https://github.com/SaehwanPark/gulmasil/issues/194)다. 조작·HUD [#192](https://github.com/SaehwanPark/gulmasil/issues/192)는 병행했다. [v2.6.0 통합 검증과 한계](../audit/adventure-space.md)에 단계별 증거와 재현 방법을 정리했다.

## 모험 전용 캠페인

[안개 너머의 영지](../mist-march/README.md)는 한 곳에서 발견한 정보로 다음 목적지와 진입로를 고르는 캠페인이다. [대거폴 분석](../reference/DAGGERFALL.md), [시스템 계약](../mist-march/SYSTEMS.md), [검증 계획](../mist-march/VALIDATION.md)을 참고한다. v2.30.0에 공개한 [영지의 검증 결과](../audit/march.md)와 [총괄 #248](https://github.com/SaehwanPark/gulmasil/issues/248)을 참조한다. 당시 모험 일곱 곳과 클래식 여섯 곳을 지원했다.

**v2.51.0 공개** · [지옥 마실](../hell-stroll/README.md)은 직접 설계한 전장에서 세 종족이 각기 다른 방식으로 돌파하는 모험 전용 캠페인이다. [시야와 거리](SIGHT.md), [수직 이동과 전투](VERTICAL_COMBAT.md), [검증과 공개](../hell-stroll/VALIDATION.md)를 따른다. 진행 상황은 [총괄 #278과 실행 순서](https://github.com/SaehwanPark/gulmasil/issues/278)를 참조한다. 전편과 연습의 [최초 검증](../audit/stroll-candidate.md) 및 [규칙 26 부대·성장 대조](../audit/stroll-campaign.md)를 함께 읽는다.

## 첫 원정의 작업 순서

[마을·야외·성소 설계](EXPEDITION.md)와 [공간 규칙·검증 계획](EXPEDITION_RULES.md)에서 제안한 첫 원정을 결사대 거점과 폭풍의 성채에 적용했다. [첫 원정 검증](../audit/expedition.md)에 v2.18.1의 직업별 결과와 화면, 재현 절차를 기록했다. 클래식과 기존 저장 규칙은 보존한다. 완료한 작업은 [총괄 #228](https://github.com/SaehwanPark/gulmasil/issues/228)에서 확인한다.

| 작업 | 선행 작업 |
| --- | --- |
| [#229](https://github.com/SaehwanPark/gulmasil/issues/229) 같은 층의 계단·경사와 이동 | 선행 작업 없음 |
| [#230](https://github.com/SaehwanPark/gulmasil/issues/230) 높이에 따른 시야와 전투 판정 | [#229](https://github.com/SaehwanPark/gulmasil/issues/229) |
| [#231](https://github.com/SaehwanPark/gulmasil/issues/231) 하늘과 야외 원경 | [#229](https://github.com/SaehwanPark/gulmasil/issues/229) |
| [#232](https://github.com/SaehwanPark/gulmasil/issues/232) 폭풍 기사의 성소 | [#230](https://github.com/SaehwanPark/gulmasil/issues/230) |
| [#233](https://github.com/SaehwanPark/gulmasil/issues/233) 외곽 능선과 골짜기 | [#230](https://github.com/SaehwanPark/gulmasil/issues/230), [#231](https://github.com/SaehwanPark/gulmasil/issues/231) |
| [#234](https://github.com/SaehwanPark/gulmasil/issues/234) 결사대 마을과 정복 표시 | [#231](https://github.com/SaehwanPark/gulmasil/issues/231) |
| [#235](https://github.com/SaehwanPark/gulmasil/issues/235) 저공 부유와 급강하 | [#233](https://github.com/SaehwanPark/gulmasil/issues/233) |
| [#236](https://github.com/SaehwanPark/gulmasil/issues/236) 브라우저 검증과 [#237](https://github.com/SaehwanPark/gulmasil/issues/237) MCP·헤드리스 검증을 병행 | [#232](https://github.com/SaehwanPark/gulmasil/issues/232), [#233](https://github.com/SaehwanPark/gulmasil/issues/233), [#234](https://github.com/SaehwanPark/gulmasil/issues/234), [#235](https://github.com/SaehwanPark/gulmasil/issues/235) |
| [#238](https://github.com/SaehwanPark/gulmasil/issues/238) 캠페인별 확대 판단 | [#236](https://github.com/SaehwanPark/gulmasil/issues/236), [#237](https://github.com/SaehwanPark/gulmasil/issues/237) |

## 제품 의도

캐릭터·장비·몬스터·미션·전리품·영구적 죽음을 공유하는 RPG를 두 가지 방식으로 체험한다. 절차적 생성에 더해 모험 전용 시나리오에서는 직접 설계한 전장에 시드별 변화를 조합할 수 있다.

| | 클래식(Classic) | 모험(Adventure) |
| --- | --- | --- |
| 시점 | 기존 2D 탑다운 | 1인칭 레트로 복셀 3D |
| 시간 | 플레이어 행동에 의해 진행 | 독립 액터 행동이 논리 시간 위에 교차; 명시적 정지 가능 |
| 공간 규칙 | 2D 타일 | 연속 이동·방향 공격과 몸체 충돌, 보행면이 있는 지역의 높이·시야·경사 반영 |
| 목표 | 숙고와 전술 | 모험의 몰입, 직관적 전술, 행동의 만족감 |

게임의 깊이를 줄이지 않고 조작 마찰을 줄인다. 전술적 판단, 적응적 빌드, 위험-보상, 탐색의 발견 및 성장 체감에 더해 타격감과 공간적 모험 감각을 강화한다. 빠른 반사신경이나 정밀한 에임이 승리의 필수 조건이 되지 않도록 한다. 플레이어가 입력하지 않아도 적은 움직이며, 명시적 정지/안전 정지 동안에만 세계가 멈춘다.

장기 품질 기준은 DCSS(RPG 깊이), Barony(1인칭 공간 경험), Minecraft Dungeons(접근성·액션 피드백·시청각 완성도)로 고정한다. [품질 기준](QUALITY_BENCHMARKS.md)을 우선하며 Grimrock, Skyrim, Diablo 등은 개별 문제의 보조 사례로만 사용한다. 타 게임의 에셋이나 코드 복제 금지.

## 불변 조건과 범위

- 하나의 공통 RPG 도메인 및 콘텐츠 정의, 모드별 독립 권위 플레이 엔진(공간·행동 판정·AI·시간)과 렌더러. 브라우저·CLI·MCP는 해당 모드의 같은 엔진을 사용한다. 별도 게임/저장소 또는 RPG 규칙 복제 금지. 모드별 공간·타이밍·밸런스 오버레이는 정당화한다.
- 시작 화면에서 모드를 선택하고 런 내 모드 전환은 지원하지 않는다. 기존 저장/탐험 기록은 클래식으로 보존한다. 모험 기록은 별도 순위 그룹.
- 점프·중력은 첫 원정까지 제외했다. 뒤이어 한 위치당 보행면 하나를 유지하며 낙하·점프·턱 잡고 올라가기를 도입했고 규칙 57부터 모든 새 모험에 적용했다.
- 완전 3D 물리, 다층 동시 공간, 파괴 가능한 복셀, 정밀 히트박스·헤드샷, 멀티플레이어, 자유로운 월드 편집기, 4개 렌더러×시간 조합은 비목표.
- 기본 브라우저 정적 배포/오프라인, 로컬 싱글플레이 유지. TypeScript strict, React/Vite, PixiJS 유지, Three.js 모험 전용 지연 로딩을 기본 가설로 한다. 별도 Unity/Godot 재구축 불필요.
- 모든 기존 콘텐츠의 공유 가능성을 설계하되 미검증 콘텐츠까지 지원한다고 광고하지 않는다. 첫 MVP는 짧은 시나리오에서 시작해 [출시 범위](MVP_PLAN.md)를 채우고, 장기 캠페인은 검증 후 해금/지원한다.
- v2.0.0은 첫 공개 MVP로 이미 출시되었다. 이후 변경은 [버전 정책](../../CHANGELOG.md)에 따르며 문서/계획만으로 버전·릴리스를 갱신하지 않는다. 모험 저장·리플레이·기록의 규칙 변경은 명시적으로 버전 관리하고 클래식 호환성을 보존한다.

## 완료 기준

플레이어가 설명 없이 시작→탐색→세 전투 유형→획득/성장→정예/보스→승리 또는 죽음→기록을 경험하며, 클래식 플레이가 이전과 동일하다. 정지, 재개, 저장, 모드별 기록, 정확한 범위 프리뷰, 구별되는 적/타격감, 키보드 및 포인터 조작, 저자극 설정, 헤드리스 결정론 및 실제 브라우저 검증이 갖춰져야 한다. 규칙의 깊이와 플레이의 용이성, 모험과 타격의 만족감이 함께 확보되었음을 증거로 보여준다.

### 두 모드 진입 (#145)

루트 주소에서 새 런의 모드, 직업, 시나리오, 시드를 고른다. 직접 진입 주소는 클래식 `?mode=classic`, 모험 `?mode=adventure`다. 이미 생성된 런을 다른 모드로 바꾸지 않는다. v2.9.0부터 두 모드에 공통으로 제공한 여섯 시나리오를 유지한다. v2.30.0에서 추가한 `mist_march`는 모험 전용이다.
