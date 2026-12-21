# 굴마실 · Gulmasil

[바로 플레이](https://saehwanpark.github.io/gulmasil/?lang=ko) · [플레이 가이드](https://saehwanpark.github.io/gulmasil/manual/) · [개발 안내](DEVELOPMENT.md) · [English](README.en.md)

굴마실은 데스크톱 브라우저에서 혼자 즐기는 오픈소스 로그라이크 RPG입니다. 설치나 가입 없이 시작하고, 진행 중인 원정은 이 브라우저에 저장합니다.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?logo=react) ![Three.js](https://img.shields.io/badge/Three.js-161616?logo=threedotjs) ![PixiJS](https://img.shields.io/badge/PixiJS-B72163)

## 던전을 걷는 두 가지 방법

[모험](https://saehwanpark.github.io/gulmasil/?mode=adventure&lang=ko)에서는 1인칭으로 실시간 전투를 벌입니다. 동쪽 계단을 달려 종탑을 차지하거나 서쪽 회랑으로 숨어들어 보세요. [전투 영상 34초](docs/audit/media/combat-standard.mp4)에서 같은 성문을 전사와 사냥꾼이 어떻게 돌파하는지 볼 수 있습니다.

[클래식](https://saehwanpark.github.io/gulmasil/?mode=classic&lang=ko)은 턴제입니다. 고블린 여럿을 발견했다면 좁은 길을 골라 한 번에 한 마리만 상대하세요. 방향키로 움직이고 적 쪽으로 걸어가면 공격합니다.

## 첫 모험에서 해 볼 일

1. **P**로 시작하고 **WASD**로 이동합니다. 방향키나 마우스로 조준하고 **Q**를 길게 눌러 공격하세요. 야생견이 머리를 낮추면 옆으로 한 걸음 피한 뒤 반격하세요.
2. **M**을 누르면 시간이 멈추고 큰 지도가 열립니다. 발견한 관문에 깃발을 꽂고, 돌아올 때는 흰 입구와 청록색 발자취를 찾으세요. 계단과 장치는 **E**로 사용합니다.
3. **Space**로 뛰어넘거나 옆길로 돌아가세요. 여섯 화와 두 단기 모험, 열 곳의 연습 모두 점프 없이 마칠 수 있습니다. **P**로 정지한 뒤 저장하세요.

1~5화와 단기 모험을 2.97.0까지의 버전에서 시작했다면 **Space**로도 정지합니다. 2.98.0부터 시작한 원정에서는 이 키로 점프합니다. 저장을 이어갈 때는 정지 화면에서 현재 키를 확인하세요.

![모험에서 방패와 철퇴를 들고 종탑의 중정을 바라보는 모습](docs/screenshots/courtyard.jpg)

[28초 비교 영상](docs/audit/media/distance-final.mp4)에서 횃불 앞으로 걸어가고 고블린과 거리를 벌릴 때 빛과 실루엣이 어떻게 이어지는지 살펴보세요. 마지막에는 중정과 잿빛 시장의 실제 플레이가 나옵니다.

## 어디로 떠날까요?

**모험**에서 여섯 화를 모두 고를 수 있습니다. **클래식**은 1·2·3·5화를 지원합니다. 아래 항목을 펼치면 전투 영상과 진행 방법을 볼 수 있습니다.

<details>
<summary>1 · 심연의 부름 — 납골당에서 흑요석 성소까지</summary>

납골당에서 야생견을 피한 뒤 석관 옆으로 [곧장 계단을 찾거나](docs/audit/media/ossuary-direct.mp4), [회랑에서 보물을 챙기세요](docs/audit/media/ossuary-loot.mp4). 지도에서 금색 선은 턱 위쪽입니다. 아래로 내려와도 걸어서 돌아갈 수 있습니다. 3층의 끊어진 둑을 가로지른 뒤에는 [4층 수호자](docs/audit/deep-remaster.md)를 넓은 중앙 계단으로 유인하세요.

5층 포자 동굴에서는 [바위턱을 뛰어넘거나](docs/audit/media/spore-ledge.mp4) [옆 굴로 돌아가세요](docs/audit/media/spore-tunnel.mp4). 독구름 속으로 뛰면 공중에서도 중독됩니다. 흑요석 성소에서는 붉은 석주로 마법을 피하세요. 마지막 제단에서 뛰어내려도 [중앙 계단으로 돌아올 수 있습니다](docs/audit/media/altar-return.mp4).

</details>

<details>
<summary>2 · 황금의 심연 — 보물과 재련</summary>

2화 [황금 광산](docs/audit/golden-mine.md)에서 금색 마름모는 멀리 보이는 장비입니다. 실거미 옆 높은 바위턱을 돌아서면 계단이 있습니다. 2층에서는 독침벌을 처리한 뒤 입구 양쪽에서 거래와 재련을 할 수 있습니다. [미궁과 왕들의 금고](docs/audit/royal-vaults.md)에서는 정문을 돌파하거나 높은 통로로 경비를 피하세요. 진열대 너머 계단으로 나갈 수 있습니다. 마지막 [보물왕](docs/audit/media/crown-finale.mp4)을 쓰러뜨린 뒤에도 출구에서 E를 눌러야 합니다.

</details>

<details>
<summary>3 · 잊힌 왕국 — 광산과 왕릉의 갈림길</summary>

3화 갈림길에서 두 관문에 다가가 단서를 읽으세요. [광산 운반로](docs/audit/media/mine-drop.mp4)에서는 적에게 뛰어내릴 수 있습니다. [왕실 묘지](docs/audit/media/crypt-gallery.mp4)에서는 석관에 몸을 숨기고 양옆 회랑을 살피세요. [지하 호수](docs/audit/media/lake-flank.mp4)의 얕은 물은 걸어서 건널 수 있습니다. 호수의 사원과 도시의 비밀 금고에서 보상을 챙긴 뒤 들어온 관문으로 돌아오세요. [왕의 성채](docs/audit/media/royal-breach.mp4)에서는 성벽에서 옥좌로 내려서거나 중앙 계단을 오르세요. 타락한 왕을 처치한 뒤 출구에서 E를 누르면 됩니다.

</details>

<details>
<summary>4 · 안개 너머의 영지 — 정찰과 봉인</summary>

4화 [서쪽 숲](docs/audit/march-scout.md)의 흙길을 달리면 궁수가 조준한 곳을 벗어날 수 있습니다. 활을 피해 천천히 가려면 서쪽 소나무 뒤로 돌아가세요. 궁수를 쓰러뜨리면 수도원에서 숲을 거쳐 즉시 귀환할 수 있습니다.

[은광 계단](docs/audit/media/silver-stairs.mp4)은 양쪽에 있습니다. 부유의 장화는 입구의 푸른 단차와 가시를 건너게 해 줍니다. [두 번 도약](docs/audit/media/silver-leap.mp4)하면 북쪽 턱까지 넘습니다. 왕실 납골당에서는 기둥 옆으로 돌아 망령을 찾고, 폐성채에서는 성벽으로 올라가 약탈왕의 돌진을 피하세요.

[북부 산맥](docs/audit/march-north.md)에서는 서쪽으로 돌아 가고일을 피하세요. 수로에서 수문을 열었다면 [요새 옆마당](docs/audit/media/sluice.mp4)으로 들어갑니다. [산길](docs/audit/media/ridge-west.mp4)에서는 왼쪽 바위 뒤로 올라가세요. 성의 동문과 서문은 모두 편도입니다.

</details>

<details>
<summary>5 · 마왕의 일곱 성채 — 군주 네 명을 고르는 공성전</summary>

5화 [뼈의 성채](docs/audit/citadel-bone.md)에서는 묘비 뒤에 숨어 강령술사부터 상대하세요. [해골왕](docs/audit/media/grave-king.mp4)이 해골을 부르면 계단 옆으로 돌아 왕을 직접 노릴 수 있습니다.

[강철 성채](docs/audit/citadel-steel.md)의 정문에는 [방패병 둘](docs/audit/media/iron-front.mp4)이 버팁니다. [바깥 성벽 계단](docs/audit/media/iron-rampart.mp4)을 타고 뒤로 돌거나 주조장의 틀 옆으로 비켜서 돌진을 피하세요.

[폭풍 성채](docs/audit/citadel-storm.md)에서는 동쪽 능선과 서쪽 골짜기를 고르세요. 망령이 겨눈 곳에서 [옆으로 두 칸 움직인 뒤](docs/audit/media/spire-dive.mp4) 돌아서면 착지한 망령을 칠 수 있습니다.

[독사 성채](docs/audit/citadel-viper.md)의 [독구름 속으로 뛰면](docs/audit/media/viper-air.mp4) 공중에서도 중독됩니다. [여울 가장자리](docs/audit/media/viper-dry.mp4)를 따라가고, 둥지에서는 여왕이 겨눈 자리에서 세 칸 벗어나세요.

[화염 성채](docs/audit/citadel-flame.md)에서는 비탈을 걸어 올라가세요. [정령](docs/audit/media/flame-ascent.mp4)의 폭발은 중심에서 두 칸, [대공](docs/audit/media/flame-lord.mp4)의 폭발은 세 칸을 옆으로 이동하면 피할 수 있습니다.

[망령 성채](docs/audit/citadel-wraith.md)의 석관을 돌아 [자동 휴식](docs/audit/media/camp-chase.mp4)을 시작해도 추격자가 보이면 멈춥니다. 입구에 야영지가 보이면 E로 [회복 물약](docs/audit/media/camp-resupply.mp4)을 챙기세요.

[황금 성채](docs/audit/citadel-gold.md)에서 왕관 기둥을 따라가면 경비가 지키는 금고가 나옵니다. [무기고를 조사](docs/audit/media/gold-raid.mp4)해도 돌진 예고는 남으니 보상을 받은 뒤 옆으로 피하세요. 수레길로 가면 금고를 건너뜁니다.

네 인장으로 [마왕의 성](docs/audit/citadel-throne.md)이 열리면 외성 입구 양옆에서 마지막 정비를 할 수 있습니다. [옥좌 제단](docs/audit/media/wake-demon.mp4)은 추가 도전입니다. [마왕을 쓰러뜨리고 북쪽 계단에서 E](docs/audit/media/demon-escape.mp4)를 눌러 탈출하세요.

</details>

<details>
<summary>6 · 지옥 마실 — 마력원을 찾아 귀환하기</summary>

열 번째 전장에서 수호자를 쓰러뜨리고 **E**로 마력원을 챙기세요. 입구까지 살아 돌아와 다시 **E**를 눌러야 탈출합니다.

중정 동쪽 보관소에서 돌아올 때 [쌍등 아래로 걷거나 계단 쪽으로 건너가세요](docs/audit/media/court-return.mp4). 계단으로 곧장 가면 종탑에 빨리 닿지만 경비가 따라올 수 있습니다.

세 갈래 감옥에서 출발점 동쪽의 남쪽 길로 들어가면 백철 검사가 기다립니다. 칼자루가 빛나면 [옆으로 한 걸음 피하고 돌아서서 반격하세요](docs/audit/media/sword-master.mp4).

일곱 개의 문 입구 남쪽에서는 청옥 마법사가 장벽을 칩니다. [네 발을 옆으로 유도하며 다가가세요](docs/audit/media/barrier-mage.mp4). 법구가 떨어지면 철퇴가 통합니다.

뒤집힌 요새 남쪽에서 금시위 신궁이 활을 당깁니다. [재장전 중에 다음 기둥까지 건너거나 옆길로 돌아가세요](docs/audit/media/longbow-master.mp4). 세 달인과의 싸움은 모두 건너뛸 수 있습니다.

마지막 수호자의 주황색 부채꼴은 선 사이로 걸어서 피하세요. 보라색 연사는 매번 방향이 고정된 뒤 옆으로 움직이거나 기둥 뒤로 숨으세요. 보병이 나타나면 [탄막을 유도해 회복할 시간](docs/audit/media/heart-reinforcements.mp4)을 벌 수도 있습니다. [심장 비교 영상](docs/audit/media/heart-barrage.mp4)

</details>

<details>
<summary>단기 두 편과 전장 연습</summary>

시작 화면에서 **설정 → 테스트 모드**를 켜면 두 모드에서 단기 모험을 고를 수 있습니다. 지옥 마실의 연습 전장 열 곳은 언제든 모험에서 선택할 수 있고 전편과 따로 저장됩니다.

테스트 모드의 [심연의 납골당](docs/audit/crypt-relic.md)은 세 층입니다. 석관을 끼고 전진하세요. 2층에서 양옆 계단을 이용하거나 황동 턱을 뛰어넘고, 3층 북쪽 단상에서 성배를 회수해 [남쪽 입구 옆 계단으로 탈출](docs/audit/media/chalice.mp4)하세요.

같은 설정에서 [심연의 시련](docs/audit/gauntlet.md)을 고르면 두 층에서 끝납니다. 중앙 궁수에게 [전진하며 공격](docs/audit/media/gauntlet.mp4)하거나 [석주 뒤로 우회](docs/audit/media/bypass.mp4)하세요. 도랑은 양옆 비탈로 건너거나 뛰어넘습니다. 북쪽에서 인장을 회수한 뒤 같은 방향으로 가면 탈출 계단입니다.

</details>

궁수가 활을 들면 추격자를 사선으로 유인해 보세요. 일반 화살은 먼저 맞은 적에게 피해를 줍니다. 보복 표식이 뜨면 물약을 마시거나 다른 적을 공격하세요. [중정 사선 비교 영상](docs/audit/media/first-arrow.mp4)

![클래식에서 고블린을 발견해 납골당 갈림길에 멈춘 방패 전사](docs/screenshots/crypt.jpg)

## 한 판을 돌아보며

두 모드는 공통 RPG 규칙을 사용하며, 3D 모험 모드는 전용 신규 클래스 **검사(`swordsman`)**·**카타나**·쳐내기/방패 저스트 디펜스를 포함해 6개 직업을 지원합니다([설계](docs/v2/SWORDSMAN_KATANA.md), [6직업 검증](docs/audit/six-class-balance.md)). 개발할 때는 같은 시드와 입력으로 한 판을 재현하고, 직업이나 경로를 바꿔 가며 어떤 선택이 끝까지 힘을 발휘하는지 확인합니다.

[시나리오별 조작·완주와 구 저장 검증](docs/audit/scenario-coverage.md) · [전후 비교](docs/audit/remaster-action.md)

[설계 철학](docs/PROJECT_PROPOSAL.md) · [버그 제보](https://github.com/SaehwanPark/gulmasil/issues) · [MIT 라이선스](LICENSE) · [외부 애셋 출처와 라이선스](docs/ASSET_PROVENANCE.md)
