# 6화 원정 검사와 CI의 CPU 경합 (#492)

[광산 변경 후 main 검사](https://github.com/SaehwanPark/gulmasil/actions/runs/50417831260)에서 6화 전편의 route-1 오크가 무기고 경로 5,675ms, 보상 경로 5,759ms를 기록했다. [후속 PR의 첫 검사](https://github.com/SaehwanPark/gulmasil/actions/runs/50419371177)도 5,068ms와 5,478ms였다. 같은 코드가 다른 실행에서는 5초 안에 들어왔다. 이는 6화의 논리 시간 제한이나 경로 정체와 별개다.

## 대안과 선택

Node 22.24.0에서 경로 계산과 이동 충돌을 따로 바꿔 보았다. 오크 무기고·보상·직행, 궁수와 화염 정령 보상, 모두 route-1 몸통 조준으로 입력·요약·상태가 같았다. 3회 교차 측정에서 다섯 경로 합계 중앙값 4,989→5,061ms로 일관된 개선이 없어 변경을 뺐다. 모듈 로더 교체도 이득이 작고 별도 설정이 필요해 제외했다.

[CI](../../.github/workflows/ci.yml)의 npm test에만 Vitest 동시 작업 수 2를 적용했다. 파일 격리와 사례당 5초 한도, 입력 시각·결과·검사 대상은 유지한다. 총 작업 시간은 늘어날 수 있다. 기본 설정의 [원격 대조](https://github.com/SaehwanPark/gulmasil/actions/runs/50418844936)와 [동시 실행 조정](https://github.com/SaehwanPark/gulmasil/actions/runs/50420049411)은 각각 92초와 127초에 계약 검사를 완료했다. 개별 러너 부하가 달라 재발 가능성은 남는다.

로컬 Node 22에서 `VITEST_MAX_WORKERS=2 .agents/check.sh verify`로 계약 953개와 Chromium 182개가 통과했다. 전용 빌드 10개는 이 실행에서 제외했다. 재현할 때는 `VITEST_MAX_WORKERS=2 npm test -- tests/vaults.contract.test.ts tests/garrison.contract.test.ts tests/court.contract.test.ts --reporter=verbose`로 원정 세 파일의 실제 소요 시간을 구별한다.

## GitHub 검증에서 3D 모험 두 판의 동시 렌더링 경합 해소 (#506)

한영 성배 완주 두 건이 게임 시각 20.1초와 21.5초에 각각 실행 제한을 넘었다. 같은 빌드와 입력·해상도·판정·시간 제한을 유지하고 실행 병렬도에 따른 비용을 비교한다.

[실패한 main 검사](https://github.com/SaehwanPark/gulmasil/actions/runs/50438744209)는 브라우저 2개로 [심연의 납골당](../../e2e/short.spec.ts) travel-1의 한영 22초 입력을 재생했다. 두 언어 모두 3층 성배를 챙긴 뒤 마지막 귀환 도중 30초 제한을 넘었다. Playwright trace에서 첫 시도의 가상 시계 진행은 한국어 58회 22.69초, 영어 57회 23.03초였다. 키 놓기에만 각각 4.50초, 4.34초가 더 걸렸다. 2회차도 둘 다 제한을 넘겼다.

Node 22.24.0, 2.124.2에서 빌드한 뒤 아래처럼 한영 세 쌍씩 실행했다. 로컬 2개 병렬은 4.7~5.4초, 1개는 4.1~4.5초로 모두 통과했다. 여섯 시험을 합한 경과 시간은 18.0초에서 27.1초로 늘었다. GitHub 실행기와 로컬의 절대 시간은 다르다.

```sh
npm run build
npm run test:e2e -- e2e/short.spec.ts -g '· relic' --workers=2 --repeat-each=3
npm run test:e2e -- e2e/short.spec.ts -g '· relic' --workers=1 --repeat-each=3
```

GitHub에서만 브라우저 한 개씩 실행하도록 바꾼다. 실제 키·800×540·도약과 계단 전환·회수 전후 안내·탈출 시각, 제한과 재시도, 화면 녹화 및 실패 자료 수집, 실행할 테스트 목록은 모두 유지한다.

2.124.3에서 로컬 Node 22로 `VITEST_MAX_WORKERS=2 .agents/check.sh verify`를 실행했다. 첫 실행에서 [급강하 혼전](../../e2e/dive.spec.ts)의 저장 복원 안내가 5초 이내에 표시되지 않았다. 같은 코드로 다시 실행해 계약 991개와 브라우저 198개가 통과했다. 새 서버로 `GULMASIL_FRESH_SERVER=1 npm run test:e2e -- --workers=1`도 실행해 198개 모두 통과했다(6.7분). 각 실행에서 전용 빌드 10개는 제외했다. 제한을 넘긴 첫 실행의 원인을 이 결과만으로 확정하지 않는다.
