# 굴마실 개발 안내

[게임 소개](README.md) · [콘텐츠 저작](docs/CONTENT_AUTHORING.md) · [변경 이력](CHANGELOG.md)

## 실행 및 테스트

저장소 루트에서 실행하세요. CI는 Node.js 22와 pnpm install --frozen-lockfile을 씁니다.

```bash
pnpm install
pnpm run dev        # 브라우저 개발 서버 실행 (Vite)
pnpm run typecheck  # TypeScript 엄격 타입 검사
pnpm run quality    # 타입 우회와 안전하지 않은 흐름 검사
pnpm test           # Vitest 계약 테스트 실행
pnpm exec playwright install chromium
pnpm run build      # 프로덕션 정적 빌드 (dist/)
pnpm run test:e2e   # Playwright 브라우저 스모크 테스트 실행
```

### CLI와 MCP로 플레이 재현

```bash
pnpm run cli -- --seed abyss-0 --commands "e,e,wait"
pnpm run experiment:clock -- --scenario practice_02 --class pyromancer --seed court-1 --advance 1800 --trace '[{"at":0,"command":"primary","down":true}]'
pnpm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # 모험 이동·독립 적 시계
pnpm run experiment:clock -- --scenario deep_gauntlet --rules 82 --class pyromancer --seed crypt-1728 --advance 380 --trace '[{"at":0,"command":"steer","yaw":1.5707963267948966},{"at":80,"command":"steer","yaw":null},{"at":80,"command":"submit","intent":{"kind":"aim","attack":"skill","skillId":"firebolt","yaw":0}}]'
pnpm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
pnpm run experiment:clock -- --scenario mist_march --class warrior --seed survey-3 --advance 300 --trace '[{"at":40,"command":"look","yaw":1.57,"pitch":0.25}]'
pnpm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
pnpm run experiment:clock -- --scenario crypt_relic --seed travel-1 --advance 22000 --trace - < tests/fixtures/clock-relic.json
pnpm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 8900 --trace - < tests/fixtures/clock-gauntlet.json
pnpm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 13400 --trace - < tests/fixtures/clock-bypass.json
pnpm run experiment:clock -- --scenario deep_gauntlet --rules 82 --seed travel-1 --advance 26000 --trace - < tests/fixtures/clock-travel.json
pnpm run audit:clock -- --scenario deep_campaign --hero warrior --policy aggressive --seed audit-0 --delay 0
pnpm run audit:clock -- --scenario crypt_relic --hero pyromancer --policy defensive --seed audit-0 --delay 0 --pace sneak
pnpm run mcp        # stdio MCP 서버 실행
node --import tsx tools/scenarioAudit.ts --stdio  # 모험 18종을 엔진과 CLI·MCP에서 재생
node --import tsx tools/chronicleAudit.ts --stdio  # 연대기 50개 완주와 생략·장비 비교, CLI·MCP 재생
pnpm run qa:loot -- --include-l0-content # 보상/재련 평가 비교
pnpm run playtest   # 시드 기반 4종 정책 헤드리스 밸런스 시뮬레이션
```

[모험 18종과 클래식 6종](docs/audit/scenario-coverage.md)의 조작과 지상 완주를 확인했습니다. 새 모험은 규칙 83입니다. 이전 입력을 검증할 때는 [원본 생성과 복원](docs/audit/remaster-compat.md)을 따라 `scenarioAudit.ts capture`와 `check`로 같은 입력과 난수 상태를 대조하세요. [교전 도중 저장](docs/audit/combat-resume.md)은 같은 기록에서 `pushes`로 밀침 순간을, `intervals`로 각 입력 사이를 검사합니다. M과 조준 중 Tab은 브라우저에서 지도를 여는 키입니다. CLI·MCP는 공개 관찰로 경로를 고릅니다.

규칙 57부터 새 모험은 모두 `jumpEnabled`입니다. CLI와 MCP에서 `{"at":0,"command":"jump","down":true}`로 뛰고 `down:false`로 놓습니다. 복원한 원정에서는 먼저 관찰을 확인하세요.

모험 CLI와 MCP의 `{"at":0,"command":"steer","yaw":0,"sneak":true}`는 북쪽으로 잠행합니다. 매번 이동 방향과 잠행 여부를 함께 지정합니다. `yaw:null`이면 제자리에 서고 `sneak`을 생략하면 잠행을 풉니다. [같은 복도와 중정의 입력 대조](docs/audit/quiet-approach.md)

모험 CLI·MCP의 [공개 전투 기록](docs/v2/ENGINE.md#v2513-공개-전투-시각)은 공격 시작과 판정 시각을 공개 사건에 연결합니다. [첫 경험 비교](docs/audit/stroll-cycle.md)에서 중정·전편 결과와 [대표 전장 실행 방법](docs/hell-stroll/EXPERIMENTS.md#대표-전장-쌍-비교)을 확인하세요.

[세 갈래 감옥 결투](docs/audit/sword-master.md)는 `node --import tsx tools/strollMasters.ts prison warrior --stdio`로 재생합니다. [일곱 개의 문 난사](docs/audit/barrier-mage.md)는 `node --import tsx tools/strollMasters.ts doors ranger --stdio`로 확인합니다. [요새의 장궁](docs/audit/longbow-master.md)은 `node --import tsx tools/strollMasters.ts fort warrior --stdio`로 비교합니다. 각 줄에는 한 가지 대응의 입력 전체와 공개 사건이 있습니다.

단기 모험은 브라우저 설정에서 테스트 모드를 켜고 시작합니다. CLI의 `--scenario`를 생략한 1층 실험은 규칙 81을 유지합니다. 시나리오를 명시하면 현재 버전으로 시작하며 `--rules N`을 추가해 옛 규칙의 고정 입력을 재생할 수 있습니다. [성배 회수](docs/audit/crypt-relic.md)의 시드 비교는 `node --import tsx tools/shortAudit.ts crypt_relic 30`, [인장 회수](docs/audit/gauntlet.md)는 `node --import tsx tools/shortAudit.ts deep_gauntlet 30`으로 실행합니다.

심장의 [증원·회피와 생환 비교](docs/audit/heart-reinforcements.md)는 `node --import tsx tools/strollHeart.ts ranger route-1`로 재현합니다. 직업과 시드를 바꿔 연습과 전편의 이전 규칙, 새 규칙, 적끼리의 피격을 뺀 실험 결과를 JSON 한 줄씩 읽을 수 있습니다. 마지막 항목은 저장할 수 없는 대조군입니다.

[MCP 가상 시간과 저장](docs/v2/ENGINE.md#experimental-mcp) · `new_run`에서 `mode: "adventure"`를 선택합니다.

긴 모험 입력은 `--trace -`로 표준 입력에서 읽습니다. 최대 65,536건, 논리 시간 2시간까지 재생하며 60초가 넘는 공백은 `advance`로 나눕니다.

[지옥 마실](docs/hell-stroll/README.md)에서 다섯 직업을 고를 수 있습니다. 이전 링크·저장·CLI·MCP에서 명시한 `goblin_archer`, `orc`, `fire_elemental`은 기존 종족으로 재현합니다. 전편(`hell_stroll`) 또는 전장 연습(`practice_01`~`practice_10`)을 고르세요. 연습은 초기 장비로 시작하며 저장과 기록이 따로 남습니다.

[열 전장 비교 결과](docs/audit/ten-fields.md)에서 직행과 장비 탐험의 시간, 브라우저 성능과 이전 저장 검사를 확인하세요. 같은 시드로 다섯 직업과 이전 세 종족을 비교하려면 `node --import tsx tools/strollBalance.ts campaign field-1`을 실행하고, 독립 연습은 `campaign`을 `practice`로 바꾸세요. [리마스터 검증](docs/audit/remaster-routes.md)에서 기본 경로와 고정 조향의 실패, 시드 뒤에 `guarded`를 붙인 귀환 보정 결과를 비교할 수 있습니다.

CLI 예시는 `pnpm run experiment:clock -- --scenario practice_02 --class warrior --seed court-1 --advance 0`입니다. MCP의 `new_run`에는 `mode`를 `adventure`로, `scenarioId`와 `classId`를 위 ID로 지정합니다. [개발용 검증 팩](docs/hell-stroll/VALIDATION.md#최소-장면의-격리-기준)의 추가 장면과 저장은 정식 팩에서 열리지 않습니다.

[모험 설계](docs/v2/README.md) · [연대기 전 직업 완주와 이전 저장 검증](docs/audit/chronicle.md) · [출시 검증과 한계](docs/audit/v2-release.md) · [실제 화면과 성능](docs/audit/v2-gui.md) · [시드별 정책 비교](docs/audit/v2-clock.md) · [연속 공간 검증](docs/audit/adventure-space.md)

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
- [package.json](package.json)은 실행 명령과 의존성을 선언하고 [pnpm-lock.yaml](pnpm-lock.yaml)은 설치 버전을 고정한다.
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

한영 플레이 안내는 [매뉴얼](public/manual/)에서 수정합니다. Vite가 빌드할 때 그대로 복사합니다. [소개 화면](docs/screenshots/)은 Chromium에서 시드 `field-1`로 종탑의 중정과 클래식 1화를 촬영했습니다.
