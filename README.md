# 굴마실 · Gulmasil

전통적 로그라이크의 전술적 깊이와 현대적인 조작 경험, 데이터 주도형 콘텐츠를 결합하는 오픈소스 브라우저 던전 탐색 RPG.

[English README](README.en.md) · [바로 플레이 (GitHub Pages)](https://saehwanpark.github.io/gulmasil/) · [릴리스](https://github.com/SaehwanPark/gulmasil/releases) · [프로젝트 제안서](docs/PROJECT_PROPOSAL.md) · [개발 지침](AGENTS.md) · [변경 이력](CHANGELOG.md) · [콘텐츠 저작 가이드](docs/CONTENT_AUTHORING.md) · [애셋 출처](docs/ASSET_PROVENANCE.md)

**바로 플레이:** 별도 설치 없이 [GitHub Pages](https://saehwanpark.github.io/gulmasil/)에서 브라우저로 즉시 실행할 수 있습니다. (오프라인 정적 번들은 [Releases](https://github.com/SaehwanPark/gulmasil/releases)에서 내려받을 수 있습니다.)

## 게임 시작하기

첫 화면은 3D 모험이 기본입니다. 플레이 방식과 직업, 시나리오, 시드를 고릅니다. 같은 런에서는 방식을 바꿀 수 없습니다.

시작 화면의 **언어**에서 [한국어](https://saehwanpark.github.io/gulmasil/?lang=ko) 또는 [English](https://saehwanpark.github.io/gulmasil/?lang=en)를 고르세요. 처음에는 한국어로 열리고 선택한 언어는 이 브라우저에 기억됩니다. 주소에 `lang=ko` 또는 `lang=en`이 있으면 해당 언어로 열립니다. 두 모드 모두 기존 저장과 기록을 그대로 읽습니다. [언어 설정과 번역 기준](docs/v2/LANGUAGE.md)

|방식|플레이와 지원 범위|
|---|---|
|모험|WebGL 2가 필요한 1인칭 실시간 모드입니다. 다섯 직업으로 여섯 화를 자유롭게 선택합니다. [지옥 마실](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=hell_stroll&hero=warrior&seed=route-1)도 같은 다섯 직업으로 진행합니다. 빠르게 시작하려면 [전사로 1화 시작](https://saehwanpark.github.io/gulmasil/?mode=adventure)를 선택하세요.|
|클래식|탑다운 턴제입니다. [1화부터 시작](https://saehwanpark.github.io/gulmasil/?mode=classic&lang=ko)하거나 2·3·5화를 선택하세요. 4·6화는 모험 전용입니다. 방향키로 이동하고 M으로 메뉴와 저장을 열며 ?로 도움말을 봅니다. Shift+H로 규칙별 탐험 기록을 확인합니다.|

**새로운 모험**으로 1화를 고르거나 **에피소드 선택**에서 원하는 화를 누르세요. 2화부터는 **앞 이야기**를 펼쳐 볼 수 있습니다. 클래식은 5화에서 4화의 줄거리를, 5화 완주 뒤에는 **5화 그 뒤**에서 6화의 출발점을 읽을 수 있습니다. 저장하면 시작 화면에 **이어하기**가 나타납니다. 다른 원정이 저장된 슬롯을 교체하기 전에는 확인을 받습니다.

[1화 심연의 부름](https://saehwanpark.github.io/gulmasil/?mode=adventure&lang=ko)에서는 납골당에서 곁방 보급을 찾거나 계단으로 가세요. 4·8·12층의 수호자를 돌파하고 탈출하면 됩니다. 도입에서 **이야기 생략**을 누르면 이번 원정의 문구가 접힙니다. 다음 도전에서는 이미 본 장면을 자동으로 접습니다. 시작 화면의 **발견한 이야기**에서 다시 읽으세요.

**연대기**는 모험 6화와 클래식 4화의 완주와 직업을 따로 기억합니다. 완주 뒤 다음 화로 가거나 직업을 바꿔 재도전하세요. 각 원정은 처음 장비와 능력치로 시작하며 저장을 이어갈 때만 진행 상태를 복원합니다. 단기와 연습은 완주에 포함하지 않습니다.

첫 화면의 **설정 → 테스트 모드**를 켜면 두 모드에서 심연의 납골당과 [심연의 시련](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=deep_gauntlet&seed=travel-1&lang=ko)을 선택하고 이전 단기 저장을 열 수 있습니다. 기본값은 꺼짐이며 설정은 이 브라우저에 남습니다. 전장 연습은 언제든 지옥 마실에서 선택하세요. 전편과 연습은 별도 저장합니다. CLI·MCP는 설정과 무관하게 명시한 시나리오와 시드를 사용합니다.

클래식에서 조우 선택지를 다시 보려면 F를 누르세요. 비용이 부족한 선택은 번호와 사유가 표시됩니다. Esc로 닫아도 턴은 지나지 않습니다. 체력은 지불 후 1 이상 남겨야 하며 스태미나는 전부 쓸 수 있습니다.

### 모험 조작

- 왼쪽 위에서 레벨과 다음 레벨까지 남은 XP, 장착한 무기·방어구와 직업별 주 공격력·방어력을 확인하세요. 미니맵에서 노란 화살표는 시선, 청록색 꺾쇠는 다음 한 걸음입니다. ‘탐색’은 미확인 지역 근처로 안내합니다.
- 여러 지역을 오가는 캠페인에서는 I → 지역 연결도로 방문지와 발견한 관문을 확인하세요. 현재 지역에서 열린 관문을 누르면 미니맵이 그쪽으로 안내합니다. 다시 누르거나 지역을 바꾸면 선택이 풀립니다. 성채 거점에서는 어디서나 바로 출정할 수 있습니다.

- [안개 너머의 영지](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=mist_march&seed=survey-3)는 모험 전용입니다. 마을에서 I로 출정 정보를 읽고 가도·숲·구릉 중 한 곳을 고르세요. 봉인 하나를 풀고 북부 요새나 산길을 돌파한 뒤 영주를 처치하고 탈출합니다. 은광의 측량도와 네 곁길은 선택 사항입니다.
- [황금의 심연](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=golden_abyss)은 20층을 돌파합니다. 장기 캠페인 네 곳 모두 I로 여분 장비를 분해하거나 보상 대신 조각을 받은 뒤 모루에서 E로 장비를 제작할 수 있습니다.
- [잊힌 왕국](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=forgotten_kingdom)은 마름모 관문 위에서 E로 이동합니다. 편도는 경고를 읽고 Enter로 확정하거나 Esc로 취소하세요. I에서 발견한 관문 위치와 위험을 확인할 수 있습니다.
- [마왕의 일곱 성채](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=seven_citadels)는 광장 왼쪽에 상점, 오른쪽에 대장간이 있습니다. 안으로 걸어 들어가 E를 누르면 거래나 제작을 먼저 볼 수 있습니다. 거점 어디에서든 E로 관문 목록을 열고 Esc로 닫습니다. 군주 네 명을 쓰러뜨리고 마왕을 처치한 뒤 탈출하세요. 일곱 성채 정복과 강화 마왕은 선택 도전입니다.
- 새 모험에서 폭풍의 성채는 노출된 능선과 엄폐된 골짜기 중 진입로를 고릅니다. 성소 단상은 서쪽 계단이나 동쪽 경사로 오르며, 군주를 쓰러뜨리기 전에도 입구 옆에서 귀환할 수 있습니다.
- 급강하 망령이 착지할 곳을 표시하면 표시 밖으로 피하고, 착지 회복 중에 근접 공격을 하세요. 사냥꾼은 공중의 몸체를 올려 겨냥할 수도 있습니다.

- 계단에서 E를 누르면 계단을 따라 시점이 오르내립니다. 이동하거나 시선을 돌리면 바로 도착층을 볼 수 있습니다. 동작 감소 설정에서는 이 연출을 생략합니다.
- 위험이 겹치면 첫 경고 옆에 현재 위치를 위협하는 추가 공격 수가 표시됩니다. I로 가방을 열면 기본 근접 공격의 거리·폭·타격 시점·주기를 교체 전후로 비교할 수 있습니다.

- **P**로 시작·정지·재개합니다. 지옥 마실에서는 Space로 점프하고 턱을 향해 전진하며 길게 눌러 올라갑니다. 기존 일곱 모험에서는 Space로도 정지·재개합니다. 적도 실시간으로 행동하므로 위험할 때 정지하고 다음 행동 하나를 예약하세요. 포커스나 마우스 잠금을 잃으면 자동 정지합니다.
- WASD를 누르면 시점에 맞춰 이동합니다. 두 방향을 함께 누르면 대각선으로 이동합니다. 방향키 또는 화면 클릭 후 마우스로 둘러봅니다.
- 새 모험에서 **Shift**를 누르면 지상에서 45% 속도로 조용히 걷습니다. 스태미나가 더 들지 않습니다. 미니맵 아래에 잠행 상태와 보이는 적의 반응이 표시됩니다. 경계 중에 엄폐하세요. 가까이 가거나 오래 보이면 들킵니다. 공격과 점프는 잠행을 중단합니다. 키를 계속 누르면 공격 효과 0.6초 뒤, 착지 0.3초 뒤에 다시 잠행합니다.
- 달리는 발소리나 빗나간 공격도 적을 불러옵니다. 적이 소리를 조사하는 동안 자리를 옮기세요. 이미 추격 중이라면 먼저 시야를 끊어야 합니다. 키는 도움말·설정에서 바꿀 수 있습니다. 자동 탐색은 평소 속도를 유지합니다.
- **I 가방**에서 물약을 배정하고 **1~4**로 한 병씩 씁니다. 같은 종류·등급만 자동 보충합니다. 소진 표시가 남은 칸은 다시 주우면 채워집니다. 예비분은 같은 물약의 첫 칸에 합산합니다.
- **K 기술**에서 배우고 장착한 기술을 선택한 뒤 좌우 클릭 칸 또는 **Z/X/C/V**에 배정합니다. 좌우 클릭은 **Q/G**로도 씁니다. 기본 배정은 좌클릭이 직업 기본 공격이고 우클릭이 첫 보조 기술입니다. 같은 기술의 비용과 재사용 대기는 공유합니다.
- 화면 클릭으로 마우스를 잠그세요. 기본 공격만 누르는 동안 반복합니다. 사냥꾼의 첫 화살은 즉시 발사됩니다. 휠은 반복만 멈춥니다. F는 근접, T는 사격입니다. 지점 조준 중 Tab으로 지도를 열고 같은 기술 키나 좌우 클릭 또는 Enter로 확정합니다. Esc는 취소입니다. I와 K는 미확정 조준을 취소하고 시간을 멈춥니다.
- 먼 복도와 고개는 길과 벽의 윤곽부터 보입니다. 먼 적의 윤곽을 겨냥해 ‘먼 적 · 조준 중’이 보이면 직선 공격이 닿습니다. 이름과 체력은 가까워지면 표시됩니다.
- 새 모험의 기본 사격, 화염 탄환, 불꽃 창, 독침과 직선 사격 기술은 조준점을 따라 시야에 들어온 적을 향해 날아갑니다. 모서리에서 몸체 일부만 보여도 노출된 부분을 겨냥하면 맞습니다. 관통 사격은 바닥 지정 없이 바로 발사해 최대 네 명을 맞힙니다. 위아래로 빗나가거나 벽에 막힐 수 있습니다.
- 광역 기술은 바닥 교점이나 지도에서 고른 칸 중심으로 조준합니다. 새 모험에서 적의 사격 경고가 보이면 옆으로 이동해 피할 수 있습니다. 공격을 시작하면 방향이 고정됩니다. 타격 순간의 위치와 벽에 따라 빗나갈 수 있습니다.
- 부서진 성문에서 도개교로 직행하거나 무너진 서쪽 성벽을 돌아가세요. 잿빛 시장에서는 북쪽 인장을 챙긴 뒤 골목이나 지붕으로 출발문에 돌아오세요.
- 지옥 마실 열 전장은 시드마다 외곽 길이 달라집니다. [종탑의 중정](https://saehwanpark.github.io/gulmasil/?mode=adventure&scenario=practice_02&hero=warrior&seed=field-1)에서는 동쪽 계단이나 서쪽 회랑을 거쳐 종을 울리고 북문으로 나가세요.
- 성소와 회랑에서는 중앙 수호자를 쓰러뜨리고 북문 양쪽에서 장비를 고르세요. 동쪽 보관소의 중간보스를 남겨도 나갈 수 있습니다.
- 감옥에서는 세 빗장 중 두 곳을 고르세요. 광산의 결정은 서쪽 지름길도 엽니다. 일곱 문의 중앙 봉인을 풀면 입구 양옆 통로로 돌아가 장비를 찾을 수 있습니다.
- 열 전장의 외곽에서 황동 턱을 향해 뛰고, 다음 턱에서 **Space를 다시 길게** 눌러 올라가세요. 서쪽은 무기, 동쪽은 방어구입니다. 깃발 아래의 경비는 남겨 둬도 됩니다.
- 희귀 장비의 별빛이 보일 때 **P → 전장 지도 보기**로 교체할 때 바뀌는 능력치를 확인하세요. 감옥의 무기는 처치 시 회복을, 시장과 요새의 방어구는 화염 저항을 줍니다.
- 지옥 마실에서 **M**으로 시간을 멈추고 현재 층을 크게 보세요. 휠로 확대하고 드래그로 이동합니다. 발견한 칸을 클릭하거나 지도에서 방향키와 Enter로 분홍 깃발을 꽂으세요. 같은 칸을 다시 누르면 지웁니다. 미니맵 밖의 목적지는 분홍 꺾쇠로 표시합니다. 층을 바꾸거나 저장을 불러오면 핀이 사라집니다.
- 미니맵 가장자리의 **흰 문**은 입구 방향입니다. 벽이나 경비가 길을 막으면 전장 지도에서 청록색 발자취와 입구까지의 직선 거리를 확인하세요. [명소와 귀환 경로](docs/audit/stroll-landmarks.md)
- 지옥 마실 미니맵의 채운 점은 화면에서 식별한 적입니다. 경계·조사는 주황색 점선 테두리, 추격은 흰 테두리의 붉은 점입니다. 빈 원은 마지막 목격 위치이며 멀어질수록 빨리 사라집니다.
- 지옥 마실에서 깃발 방향에 대장이 보이면 가까운 부하가 합류할 수 있습니다. 사격은 옆으로 피하고, 대장을 먼저 쓰러뜨려 명령을 끊으세요.
- 새 모험에서 적은 추격 중 칸마다 멈추지 않고 걸어옵니다. 동작 감소를 켜면 보행 연출만 줄어들며 위치와 판정은 같습니다.
- 먼 적의 윤곽만 보일 때는 쉴 수 있습니다. 먼 적을 맞히면 4.8초 동안 휴식·자동 탐색·거래·기술 변경이 제한됩니다. 피격을 본 근처 동료도 발사 지점을 수색하니 자리를 옮겨 보세요.
- 새 지옥 마실에서 적은 정면 가까이 나타나면 곧장 쫓아옵니다. 옆으로 돌아가거나 몸을 가리고 짧게 지나가면 들키기까지 시간이 더 걸립니다. **의심**하면 그쪽을 돌아보고, **경계**하면 다가오며, **고도 경계**에서는 가려진 방향의 양옆까지 살핍니다.
- 탁 트인 길에서 멀어져도 추격은 이어집니다. 모퉁이를 돌아 마지막으로 보인 곳에서 벗어나세요. 적은 그 주변을 3~5.4초간 수색하고 다시 보면 곧장 따라옵니다. [중정과 감옥에서 한 명만 유인하기](docs/audit/sentry-search.md)
- 다른 모험과 규칙 36까지의 지옥 마실에서는 시야를 벗어나면 적은 최대 2.4초 동안 수색합니다. 거리가 시야 반경보다 1칸 넘게 벌어지면 더 일찍 추격을 멈춥니다.
- 새 모험은 가방이 무제한이고 밟은 칸의 물건을 자동으로 줍습니다. 유물은 E로 회수합니다. 정지 화면에서 가방 12칸 제한을 켜면 만석일 때 내려놓을 물건을 고르거나 Esc로 획득을 포기하고 P로 재개할 수 있습니다.
- 주운 장비와 선택한 보스 보상은 직업 선호에 맞고 더 강하면 자동 장착합니다. 방패 전사·성기사·독살자는 근접, 사냥꾼은 원거리, 화염 술사는 주문 공격력을 비교합니다. 방어구는 방어력으로 비교하고 교체한 장비는 가방에 보관합니다.
- O는 자동 탐색·줍기, R은 휴식, Esc는 중단입니다. 자동 탐색 중에는 다음 이동 방향을 바라봅니다. 적 또는 피해를 감지하면 멈춥니다. E로 아이템·계단·상점·조우를 조사합니다.
- 왼쪽 위 XP 막대는 현재 레벨에서 얻은 경험치와 다음 레벨까지 남은 양을 보여 줍니다.
- 플레이 중 장치는 E로 바로 작동합니다. HP·ST 비용은 화면 아래에 표시됩니다. 선택지가 여럿이면 시간이 흐르는 동안 Tab으로 고르고 Enter로 실행하거나 버튼을 클릭하세요. Esc로 취소할 수 있습니다. 시간을 멈추고 결정하려면 I로 가방을 여세요.
- 정지 화면에서 저장하거나 조작 키·시야각·동작 감소·음량을 설정합니다. 보상 선택 중에도 저장할 수 있습니다. 시작 화면에서 정지 상태로 이어가거나 모험 기록을 확인합니다. 클래식 저장과 기록은 별도로 유지됩니다.

공격 중에는 보이는 대상의 HP와 준비·회복 진행률이 함께 표시됩니다. 보이는 적에게 맞으면 피격 당시의 방향을 화살표로 표시합니다. [화면·음향 비교 기록](docs/audit/adventure-presence.md)

[모험 설계](docs/v2/README.md) · [연대기 전 직업 완주와 이전 저장 검증](docs/audit/chronicle.md) · [출시 검증과 한계](docs/audit/v2-release.md) · [실제 화면과 성능](docs/audit/v2-gui.md) · [시드별 정책 비교](docs/audit/v2-clock.md) · [연속 공간 검증](docs/audit/adventure-space.md)

정적 번들은 압축을 풀고 index.html이 있는 폴더에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행한 뒤 [로컬 주소](http://127.0.0.1:8000/)를 여세요. 브라우저 저장은 사이트 주소별로 분리됩니다.

## 실행 및 테스트

```bash
npm install
npm run dev        # 브라우저 개발 서버 실행 (Vite)
npm run typecheck  # TypeScript 엄격 타입 검사
npm run quality    # 타입 우회와 안전하지 않은 흐름 검사
npm test           # Vitest 계약 테스트 실행
npx playwright install chromium
npm run build      # 프로덕션 정적 빌드 (dist/)
npm run test:e2e   # Playwright 브라우저 스모크 테스트 실행
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run experiment:clock -- --scenario practice_02 --class pyromancer --seed court-1 --advance 1800 --trace '[{"at":0,"command":"primary","down":true}]'
npm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # 모험 이동·독립 적 시계
npm run experiment:clock -- --scenario deep_gauntlet --class pyromancer --seed crypt-1728 --advance 380 --trace '[{"at":0,"command":"steer","yaw":1.5707963267948966},{"at":80,"command":"steer","yaw":null},{"at":80,"command":"submit","intent":{"kind":"aim","attack":"skill","skillId":"firebolt","yaw":0}}]'
npm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
npm run experiment:clock -- --scenario mist_march --class warrior --seed survey-3 --advance 300 --trace '[{"at":40,"command":"look","yaw":1.57,"pitch":0.25}]'
npm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
npm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace - < tests/fixtures/clock-travel.json
npm run audit:clock -- --scenario deep_campaign --hero warrior --policy aggressive --seed audit-0 --delay 0
npm run audit:clock -- --scenario crypt_relic --hero pyromancer --policy defensive --seed audit-0 --delay 0 --pace sneak
npm run mcp        # stdio MCP 서버 실행
node --import tsx tools/chronicleAudit.ts --stdio  # 연대기 50개 완주와 생략·장비 비교, CLI·MCP 재생
npm run qa:loot -- --include-l0-content # 보상/재련 평가 비교
npm run playtest   # 시드 기반 4종 정책 헤드리스 밸런스 시뮬레이션
```

모험 CLI와 MCP의 `{"at":0,"command":"steer","yaw":0,"sneak":true}`는 북쪽으로 잠행합니다. 매번 이동 방향과 잠행 여부를 함께 지정합니다. `yaw:null`이면 제자리에 서고 `sneak`을 생략하면 잠행을 풉니다. [같은 복도와 중정의 입력 대조](docs/audit/quiet-approach.md)

모험 CLI·MCP의 [공개 전투 기록](docs/v2/ENGINE.md#v2513-공개-전투-시각)은 공격 시작과 판정 시각을 공개 사건에 연결합니다. [첫 경험 비교](docs/audit/stroll-cycle.md)에서 중정·전편 결과와 [대표 전장 실행 방법](docs/hell-stroll/EXPERIMENTS.md#대표-전장-쌍-비교)을 확인하세요.

[MCP 가상 시간과 저장](docs/v2/ENGINE.md#experimental-mcp) · `new_run`에서 `mode: "adventure"`를 선택합니다.

긴 모험 입력은 `--trace -`로 표준 입력에서 읽습니다. 최대 65,536건, 논리 시간 2시간까지 재생하며 60초가 넘는 공백은 `advance`로 나눕니다.

[지옥 마실](docs/hell-stroll/README.md)에서 다섯 직업을 고를 수 있습니다. 이전 링크·저장·CLI·MCP에서 명시한 `goblin_archer`, `orc`, `fire_elemental`은 기존 종족으로 재현합니다. 전편(`hell_stroll`) 또는 전장 연습(`practice_01`~`practice_10`)을 고르세요. 연습은 초기 장비로 시작하며 저장과 기록이 따로 남습니다. 도개교, 종, 빗장, 광산과 요새의 장치는 E 한 번으로 작동합니다. 마지막 수호자를 처치한 뒤 마력원을 회수하고 출발한 문까지 돌아가 E로 탈출하세요.

독살자는 독병을 던지고 물러나거나 중독된 적을 기습하세요. 성기사는 신성한 일격을 맞혀 체력을 회복하고 먼 적에게 방패를 던집니다. 종탑의 중정에서 졸개를 몰아 관통 사격이나 화염 작렬로 정리하세요. 방패 전사의 철퇴는 한 번에 세 명까지 맞힙니다. 방패병과의 정면 대결을 피하려면 동쪽 바깥길을 이용하세요.

내려찍기는 뒤로, 화살은 옆으로 피하고 균열은 원 밖으로 벗어나세요. 붉은 깃 대장을 쓰러뜨리면 명령을 받던 병사가 잠시 멈춥니다. 이미 발사된 화살은 남습니다.

망령이 날면 화살표 쪽으로 고개를 들거나 바닥의 원을 벗어나 착지할 때 치세요. 심연의 수호자가 팔을 휘두르면 물러나고, 내려찍기와 균열은 옆으로 피하세요. 마지막 단계에서는 빛나는 핵을 맞히거나 공격 직후 내려온 팔을 방패 전사로 치면 피해가 두 배입니다.

성문에서는 줄지어 오는 척후를 노리거나 서쪽으로 돌아가세요. 시장 중앙 경사로는 양방향으로 걸을 수 있습니다. 수호자 뒤 북문에서 7층은 서쪽에 무기, 8층은 동쪽에 방어구가 있고 반대편에는 회복약이 있습니다. 장비를 건너뛰어도 2·5·7·10층에 들어서면 레벨이 오르고 자원이 회복됩니다. 요새의 두 장치를 켜면 양옆 지름길과 중앙 계단이 열립니다. 계단 북쪽에서 출발문을 향해 올라가세요.

[열 전장 비교 결과](docs/audit/ten-fields.md)에서 직행과 장비 탐험의 시간, 브라우저 성능과 이전 저장 검사를 확인하세요. 같은 시드로 다섯 직업과 이전 세 종족을 비교하려면 `node --import tsx tools/strollBalance.ts campaign field-1`을 실행하고, 독립 연습은 `campaign`을 `practice`로 바꾸세요.

CLI 예시는 `npm run experiment:clock -- --scenario practice_02 --class warrior --seed court-1 --advance 0`입니다. MCP의 `new_run`에는 `mode`를 `adventure`로, `scenarioId`와 `classId`를 위 ID로 지정합니다. [개발용 검증 팩](docs/hell-stroll/VALIDATION.md#최소-장면의-격리-기준)의 추가 장면과 저장은 정식 팩에서 열리지 않습니다.

## 저장소 길잡이

|경로|역할|
|---|---|
|[src](src/README.md)|모험 HUD와 실시간 시계, 클래식 턴, 콘텐츠·표시 언어의 진입점|
|[content](content/README.md)|기본 YAML 정의와 저작 기준|
|[tools](tools/README.md)|CLI·MCP, 시나리오 재현과 정책 비교|
|[tests](tests/README.md)|엔진·공개 세션 계약과 시험 장면|
|[e2e](e2e/README.md)|브라우저 조작과 화면·저장 회귀 검사|
|[.agents](.agents/README.md)|[check.sh](.agents/check.sh) 검사 명령과 작업별 스킬|
|[.github/workflows](.github/workflows/README.md)|CI와 Pages 배포 절차, [PR 작성 양식](.github/pull_request_template.md)|
|[docs](docs/PROJECT_PROPOSAL.md)|제품 의도와 [모험 스펙](docs/v2/README.md), [검증 결과](docs/audit/scenario-coverage.md)|
|[public](public/)|정적 애셋과 [출처·라이선스](docs/ASSET_PROVENANCE.md)|

- [index.html](index.html)은 앱을 마운트할 요소와 모듈 진입점을 제공한다. [vite.config.ts](vite.config.ts)는 React 플러그인과 정적 빌드 경로를 설정한다.
- [package.json](package.json)은 실행 명령과 의존성을 선언하고 [package-lock.json](package-lock.json)은 설치 버전을 고정한다.
- [tsconfig.json](tsconfig.json)은 타입 검사 범위와 옵션, [vitest.config.ts](vitest.config.ts)는 Node 계약 검사, [playwright.config.ts](playwright.config.ts)는 브라우저와 테스트 서버를 설정한다.
- [.editorconfig](.editorconfig)는 들여쓰기와 줄바꿈을 맞추고 [.gitignore](.gitignore)는 생성물·캐시를 추적 대상에서 제외한다.

파일을 추가·이동·삭제하면 같은 PR에서 해당 디렉터리의 README와 상위 링크를 갱신한다. 루트에서 `git ls-files`와 대조하고 상대 링크와 한 줄 설명을 확인한다. 생성물과 외부 의존성은 목록에서 제외한다. `.agents/check.sh docs`는 공백과 개발 지침·스킬의 참조를 따로 확인한다.

## 지향점

DCSS의 RPG적 깊이, Barony의 1인칭 공간적 몰입, Minecraft Dungeons의 접근성과 시청각 완성도를 장기 품질 기준으로 삼는다. 게임의 깊이가 아니라 플레이의 불필요한 마찰을 줄이는 것이 목표다. [품질 기준](docs/v2/QUALITY_BENCHMARKS.md) · [MVP 이후 개선 방향](docs/v2/POST_MVP_DIRECTION.md).

- 턴제 전술 전투, 절차적 던전 생성, 영구적 죽음, 다양한 캐릭터 빌드.
- 키보드와 포인팅 디바이스의 동등한 지원, 상황별 행동, 안전한 자동 탐색.
- 클래식의 이산 타일 시뮬레이션과 모험의 실시간 연속 이동·방향 공격. 모험의 자동 경로와 지형 상호작용은 칸 단위입니다.
- 직업, 몬스터, 장비, 능력, 미션, 시나리오 등을 엔진과 분리한 데이터 중심 설계.
- 출처와 라이선스가 명확한 CC0 및 CC-BY 그래픽·사운드 애셋의 적극적 재사용.
- 브라우저 기반 로컬 싱글플레이, 재현 가능한 헤드리스 및 MCP 기반 테스트 플레이.

## 개발 참여

첫 목표는 범용 게임 엔진이 아니라 작더라도 완결된 던전 탐색 경험이다. 개발은 검증 가능한 수직 슬라이스 단위로 진행한다.

- [프로젝트 제안서](docs/PROJECT_PROPOSAL.md): 컨셉, 디자인, 아키텍처, 기술 스택, 로드맵, 평가 기준.
- [지옥 마실 경험 개선](docs/hell-stroll/IMPROVEMENT_PLAN.md): 전투 경험 기준, 자율 플레이테스트, 둠·문헌 참조와 실행 순서.
- [안개 너머의 영지](docs/mist-march/README.md) · [대거폴 분석](docs/reference/DAGGERFALL.md) — [영지 검증 기록](docs/audit/march.md).
- [AGENTS.md](AGENTS.md): 개발 계약, 테스트 및 자율 개발 워크플로.
- [GitHub Issues](https://github.com/SaehwanPark/gulmasil/issues): 버그 제보 및 기능 제안.
- [Pull requests](https://github.com/SaehwanPark/gulmasil/pulls): 구현 및 의사결정 기록.

## 라이선스

프로젝트 자체 코드와 문서는 별도 명시가 없는 한 [MIT License](LICENSE)를 따른다. 외부 애셋과 의존성에는 각각의 라이선스가 적용되며, 사용 전에 출처 및 저작자 표시를 기록한다. DCSS, Barony, Minecraft Dungeons 및 Diablo는 디자인 참고 대상이며 본 프로젝트는 독립적인 개발 프로젝트다.
