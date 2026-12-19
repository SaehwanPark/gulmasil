# 모험 MVP 출시 판정

대상은 3구역 12층 기본 캠페인과 단기 2종, 직업 5종이다. 장기 3종은 클래식 전용이며 모험 선택 시 비활성화한다. 모험은 WebGL 2가 필요하다. 기존 클래식 데이터와 모험 슬롯·기록은 분리한다.

## 선행 확인

|작업|확인한 계약과 근거|
|---|---|
|[#140](https://github.com/SaehwanPark/gulmasil/issues/140) 클래식|[전이와 어댑터 기준선](v2-classic-boundary.md), 아래 구 저장 재현|
|[#141](https://github.com/SaehwanPark/gulmasil/issues/141) 시간|[재생과 정지](v2-virtual-clock.md), [실행·저장·MCP](../v2/ENGINE.md)|
|[#142](https://github.com/SaehwanPark/gulmasil/issues/142) 탐험|[입력·계단·탈출](../../e2e/adventure.spec.ts), [출처](../ASSET_PROVENANCE.md)|
|[#143](https://github.com/SaehwanPark/gulmasil/issues/143) 전투|[장비와 명중 시점](v2-feel.md), 실시간 근접·활·주문|
|[#144](https://github.com/SaehwanPark/gulmasil/issues/144) 범위|[판정과 위험 문법](v2-signals.md), [오너 앨범](https://imgur.com/a/gn6zbNi)|
|[#145](https://github.com/SaehwanPark/gulmasil/issues/145) 통합|[시작](../../e2e/start.spec.ts), [성장·거래](../../e2e/pack.spec.ts), [자동 행동](../../e2e/auto.spec.ts), [저장](../../e2e/adventure-save.spec.ts), [설정](../../e2e/options.spec.ts)|
|[#146](https://github.com/SaehwanPark/gulmasil/issues/146) 정책|[규칙 1·2 쌍 시드와 MCP](v2-clock.md), 아래 15개 완주|
|[#147](https://github.com/SaehwanPark/gulmasil/issues/147) 화면|[실제 화면 비교, 장시간 렌더링과 GPU 계측](v2-gui.md)|

## 클래식 호환성

기준 cf7fa6b와 1.31.0을 대조했다. `node --import tsx tools/classic-enemy-trace.ts`의 전사 4정책 × v2-single-a/b/c에서 모두 승리했다. 버전 메타데이터를 제외한 매 결정 후 1,203개 상태·관찰 쌍에서 바뀐 필드는 콘텐츠 버전과 보스 보상 ID 및 그 참조다. [#172](https://github.com/SaehwanPark/gulmasil/pull/172)에서 시야 밖 보스 ID를 감추기 위해 처치 순번을 사용한다. 이전 해시와의 바이트 일치는 주장하지 않는다.

기준 버전의 v2-single-a 공격형에서 129턴 보상 대기 중 GameSession.exportSave로 저장했다. 현재 loadSave로 불러와 동일 정책으로 163턴에 승리했다. 기존 인벤토리 ID는 보존한다. v6 이관과 v7 저장은 별도 계약으로 확인한다.

`npm run --silent playtest -- --scenario deep_campaign --seeds 8 --prefix camp --max-steps 3200`에서 두 버전 모두 160회 중 사망 147, 상한 13으로 집계 전체가 일치했다. 이 표본으로 완주를 확인할 수 없어 별도로 사냥꾼 공격형의 audit-0부터 순서대로 탐색했다. `simulateRun('audit-22', 'ranger', 'aggressive', 3000, 'deep_campaign')`에서 양쪽 모두 12층 2353턴 승리했다. 탐색 후 고른 성공 사례다.

## 모험 완주

팩 1.1.4.2.3.1, 규칙 2. 각 조합에서 기존 감사의 지연 0ms 성공 사례 하나씩을 재실행했다. 1.31.0과 2.0.0에서 모두 승리했고 아래 시간·행동 수가 기존 감사와 일치했다. 예시 명령에서 시나리오·영웅·시드·정책을 각 행으로 바꾼다.

```sh
npm run --silent audit:clock -- --scenario deep_campaign --hero rogue --seed audit-2 --policy resource_conserving --delay 0
```

|시나리오|직업|시드|정책|탈출 ms|행동|
|---|---|---|---|---:|---:|
| crypt_relic | warrior | audit-0 | aggressive | 85700 | 234 |
| crypt_relic | ranger | audit-0 | aggressive | 74100 | 216 |
| crypt_relic | pyromancer | audit-0 | aggressive | 79000 | 223 |
| crypt_relic | rogue | audit-0 | aggressive | 88800 | 236 |
| crypt_relic | paladin | audit-0 | defensive | 90600 | 238 |
| deep_gauntlet | warrior | audit-0 | aggressive | 47200 | 136 |
| deep_gauntlet | ranger | audit-0 | aggressive | 43600 | 131 |
| deep_gauntlet | pyromancer | audit-0 | aggressive | 45800 | 134 |
| deep_gauntlet | rogue | audit-0 | aggressive | 50000 | 140 |
| deep_gauntlet | paladin | audit-0 | aggressive | 43600 | 131 |
| deep_campaign | warrior | audit-0 | aggressive | 829000 | 2323 |
| deep_campaign | ranger | audit-0 | aggressive | 808500 | 2252 |
| deep_campaign | pyromancer | audit-0 | aggressive | 816600 | 2306 |
| deep_campaign | paladin | audit-0 | defensive | 1299000 | 3023 |
| deep_campaign | rogue | audit-2 | resource_conserving | 911700 | 2673 |

## 해석과 한계

- 단기 브라우저·MCP 완주와 장기 정책 재생은 서로 다른 검증이다. MCP는 한 세션 10분 한도가 있다. 기본 캠페인 전체 시드와 입력은 Node 감사를 사용한다.
- 반응에 800ms를 더한 기본 캠페인은 0/60승, 독살자는 전체 1/48승이었다. 정지·예약과 회복 중 다음 행동 선택이 중요하다. 직업 균형과 사람의 승률은 추적이 필요하다.
- M3 Max Metal 측정은 한 환경의 결과다. 소프트웨어 WebGL은 더 느렸다. 사람의 조작성·피로·멀미 평가는 수행하지 않았다.

## 배포 후보 점검

2.0.0에서 타입·품질 검사, 단위 계약 303개, 빌드, Chromium 52개가 통과했다. 위 구 저장과 audit-22의 클래식 완주도 각각 163턴과 2353턴으로 재확인했다. 배포용 tar.gz를 새 폴더에 풀어 dist와 파일 단위로 대조했다. /gulmasil/ 아래에서 두 모드의 청크 로딩, 모험 직업 5종과 장기 3종 비활성화, 성기사 진입과 정지, 클래식 캔버스 및 라이선스 고지 응답을 확인했다. 기존 Vite 번들 크기 경고는 유지된다.

## 18개 모험·클래식 6종의 현재 적용표와 한영 출시 안내 정리 (#506)

신규 원정과 이전 저장의 조작·승리 조건을 한영 README와 게임 설명서에서 바로 찾게 한다. 18종의 근거와 실패·잔여 한계, 엔진 계약·로드맵·명령 안내를 연결한다.
