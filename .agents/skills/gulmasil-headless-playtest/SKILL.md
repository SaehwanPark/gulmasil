---
name: gulmasil-headless-playtest
description: 굴마실(Gulmasil)의 게임플레이 결함을 시드 트레이스·큐레이팅된 조우로 재현하거나, 공개 관찰·입력에 한정한 CLI·MCP 정책 비교로 전술과 밸런스를 평가할 때 사용합니다.
---

# 헤드리스 재현과 비교

[실행 예시](../../../DEVELOPMENT.md#실행-및-테스트)와 [평가 기준](../../../docs/PROJECT_PROPOSAL.md#8-평가-지표를-플레이어-경험으로-해석하기)을 참고합니다.

- 클래식은 `.agents/check.sh replay classic --seed abyss-0 --commands "e,e,wait"`, 모험은 `.agents/check.sh replay adventure --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace "$(cat tests/fixtures/clock-travel.json)"`에서 시작할 수 있습니다. 같은 인자로 두 번 실행해 표준 출력이 일치할 때만 한 번 출력합니다. 내부 상태와 중간 이벤트는 별도 계약 테스트로 확인합니다.
- [모험 MCP](../../../docs/v2/ENGINE.md#모험-mcp)는 advance_time의 절대 targetMs와 실제 도달 시각을 구분합니다. get_events 커서는 공개 이벤트 수 기준이며 현재 위치·위협은 최신 관찰로 판단합니다.
- 지옥 마실은 new_run에 mode를 adventure로 명시하고 advance_time으로 실행합니다. [경험 평가 스킬](../gulmasil-experience-playtest/SKILL.md)과 [현재 도구의 범위](../../../docs/hell-stroll/EXPERIMENTS.md#현재-도구로-말할-수-있는-범위)를 함께 확인합니다. 일반 playtest나 경로 암기 완주를 실시간 인간 경험 평가로 소개하지 않습니다.
- 격리된 세션에서 엔진·콘텐츠 버전, 시드·시나리오·직업·시작 fixture와 거부 포함 명령열을 보존합니다. 시간·이벤트·관찰·종료의 첫 분기를 찾아 축소·재실행하고 수정 후 원본과 인접 유효 경로를 확인합니다.
- 비교는 같은 시작 조건·시드에 정책·난수·지연·중단 조건을 고정합니다. 결정을 설명할 때는 조우, 빈도에는 제한된 시드 배치를 쓰고 미지원 결정에서 멈춥니다. 공개 관찰과 행동 유도만 사용하고 특권 진단은 분리합니다.
- 공개 관찰은 화면 지각과 같지 않습니다. 관찰 주기와 인지 후 반응 지연, 회전·조준 제약, 경로 지식을 따로 기록합니다. 실시간 경험 A/B는 같은 버전의 반응형 정책을 각 후보에서 실행하고, 고정 입력 재생은 계약 비교에 씁니다.
- 같은 고정 배치의 시드 이름만 바꾼 반복은 재현 검사로 셉니다. 사건 수집 시각과 발생 시각, 공격 수와 대상별 피해 사건 수를 구별하며 측정 해상도·미처치·미도달을 보존합니다. 사망·시간 초과·정책 미지원·실제 진행 차단을 분리합니다.
- 안전한 기본 경로와 고위험 최적화 경로를 구분합니다. 쌍별 결과·효과 크기·성공과 실패·정책 한계를 후퇴, 왕복, 소모품 타이밍, 지배적 선택과 기본 승리 강요 여부에 연결합니다.
- [확장 캠페인](../../../docs/campaign-expansion/VALIDATION.md)의 곁길은 진입·목표 접근·귀환·입구 이후 진행을 확인합니다. 전리품은 `pnpm run qa:loot -- --include-l0-content`로 비교하고 `--seed-tag`로 기존 시드와 새 홀드아웃을 구분합니다.
- [공격 계측 재현](../../../docs/hell-stroll/EXPERIMENTS.md#공격-계측-재현-장면)에서 combat의 attack.start와 at, 공개 사건 [from,to) 및 ticks를 비교합니다. 64개 창 밖의 사건은 짧게 나눠 수집하고 입력 거부는 index와 reason을 남깁니다.
- [제약 정책](../../../docs/hell-stroll/EXPERIMENTS.md#제약-정책의-비교-기준)은 `node --import tsx tools/strollPlayer.ts practice_02 orc basic court-1`로 실행합니다. tactical과 같은 지각·반응 조건에서 비교하고 instant는 무지연 대조로 분리합니다. 경로 정체와 실제 차단, 거부된 배치와 수락된 inputs를 구별합니다.
- [대표 전장 쌍 비교](../../../docs/hell-stroll/EXPERIMENTS.md#대표-전장-쌍-비교)의 계획으로 `node --import tsx tools/strollCompare.ts /tmp/plan.json /tmp/a.json > /tmp/b.json`을 실행합니다. 실제 배치·최초 분기와 종료 사유를 대조하고 `node --import tsx tools/strollReplay.ts practice_02 orc tactical court-1`로 CLI·stdio MCP를 확인합니다. docs/audit에는 작은 근거만 남깁니다.
- [전편 대조](../../../docs/hell-stroll/EXPERIMENTS.md#전편-이동과-복원-비교)는 `node --import tsx tools/strollRoute.ts orc standard summary`로 시작합니다. bonus는 보상 왕복, skip은 첫 강화 생략, hazard는 회수 후 실패 유도입니다. 경로를 제공한 조건 안에서 instant·turn·clear를 분리하고 pressure의 내부 진단을 정책에 넣지 않습니다. `node --import tsx tools/strollReplay.ts hell_stroll orc bonus route-1 clear`로 각 전환 복원·CLI·MCP를 대조합니다.
