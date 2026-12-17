# 모험 전투의 접근 비용과 선제 피해

#447의 기준은 cc1e430 (2.80.2)이다. 중정 practice_02의 court-1에서 시작한다.
같은 전장과 초기 장비에서 다섯 직업을 비교한다. 적에게 닿기 전의 손실과 첫 반격 전의 이득을 분리한다.
공개 관찰로 결정한 입력을 고정해 사건 시각을 다시 대조한다. 사람의 지각과 선호는 미확인이다.

## 재현

```sh
node --import tsx tools/combatAudit.ts > /tmp/opening.jsonl
node --import tsx tools/strollReplay.ts practice_02 warrior basic court-1
node --import tsx tools/strollReplay.ts practice_03 ranger tactical court-1
node --import tsx tools/strollReplay.ts practice_08 warrior basic court-1
```

규칙 38, 팩 `1.1.6.3.6.1-stroll.1`. [측정기](../../tools/combatAudit.ts)는 4배치 × 3정책 × 5직업마다 입력을 재생해 전체 공개 사건과 최근 전투 시각을 대조한다. 전체 실행을 반복해 입력과 판정 해시까지 비교했다. 전장별 지도·적·물품 위치는 같다. 보관소 장비는 직업에 따라 달라 전체 배치 해시는 16개다. 초기 장비는 start.equipment에 기록한다. CLI·stdio MCP 대조 세 건은 중정 탈출(18,220ms, HP 22), 감옥 사망(25,610ms), 회랑 정체(8,250ms, HP 30)다. 입력 원문은 같은 인자로 strollPlayer.ts를 실행한다.

모두 court-1, [지각·회전과 조준](../hell-stroll/EXPERIMENTS.md#제약-정책의-비교-기준)은 150ms 관찰, 120ms 지연, 96° × 74°, 축당 3rad/s다. basic은 가장 가까운 적을 향해 직진한다. 전사·독살자·성기사는 1.15칸, 사냥꾼·술사는 3.5칸 이내에서 멈춘다. tactical은 위험·원거리 우선, 공개 지형 우회, 사용 가능한 밀치기·관통·작렬·산성 플라스크·신성한 일격을 시도한다. 범위기는 조준 방향의 표적 거리로 쓴다. cover는 위험한 원거리 예고 때 인접 보행 칸 중 벽으로 시선을 끊을 후보를 먼저 고른다. 감옥 전사 3표본·사냥꾼 6표본·성기사 3표본에서 시도했다. 실제 차단 성공 수와 구별한다.

## 관찰 결과

basic의 시각은 시작부터 ms, —는 미관찰이다. 선제는 적 첫 양수 직접 피해 전의 공개 직접 피해 합(초과 피해 포함), 접근은 내 첫 양수 직접 피해 전의 피격·지형·상태 피해 합이다. 같은 시각은 양쪽에서 제외하고 상대가 맞지 않으면 종료까지 센다. 첫 피격은 공격 예고나 헛친 시각을 뜻하지 않는다.

|전장|직업|첫 유효타|첫 피격|첫 처치|접근/최대 HP|선제|직접 피해 사건/빗나간 공격|종료|
|---|---|---:|---:|---:|---:|---:|---:|---|
|practice_02|warrior|3030|4400|3030|0/32|31|11/0|victory|
|practice_02|ranger|1170|4400|1170|0/24|31|16/2|victory|
|practice_02|pyromancer|1320|4400|1320|0/22|21|14/4|victory|
|practice_02|rogue|2800|4400|2800|0/28|15|23/1|victory|
|practice_02|paladin|3030|4400|3030|0/30|18|11/0|victory|
|practice_03|warrior|2580|2950|2580|0/32|11|3/0|stalled|
|practice_03|ranger|3270|4400|3270|0/24|16|21/3|stalled|
|practice_03|pyromancer|1320|3550|4920|0/22|7|5/4|stalled|
|practice_03|rogue|2950|2950|2950|0/28|0|3/1|stalled|
|practice_03|paladin|2580|2950|2580|0/30|10|3/0|stalled|
|practice_01|warrior|1530|2350|1530|0/32|22|6/0|victory|
|practice_01|ranger|120|2950|120|0/24|27|6/0|victory|
|practice_01|pyromancer|420|2950|420|0/22|14|8/1|victory|
|practice_01|rogue|1900|2350|1900|0/28|7|5/1|victory|
|practice_01|paladin|1530|2350|1530|0/30|10|6/0|victory|
|practice_08|warrior|—|8250|—|2/32|0|0/1|stalled|
|practice_08|ranger|1170|2500|3270|0/24|16|11/0|defeat|
|practice_08|pyromancer|420|2500|4170|0/22|21|9/1|defeat|
|practice_08|rogue|—|8250|—|3/28|0|0/1|stalled|
|practice_08|paladin|—|8250|—|2/30|0|0/1|stalled|

중정(02)에서 방패 전사는 첫 타격이 사냥꾼보다 1,860ms 늦지만 첫 공격이 여러 적에게 닿아 선제 피해는 31로 같다. 성문(01) 긴 사선에서 tactical 사냥꾼은 51, 술사는 25, 전사는 22다. 감옥(03) 통로에서 basic 독살자는 2,950ms에 서로 맞는다. 회랑(08)에서 근접 셋은 첫 유효타조차 없고 원거리 둘도 사망한다. 착지 후 느린 반격과 원거리 선공을 따로 보호해야 한다. 회랑의 경로 탐색과 공중 조준 한계를 분리하기 전에는 근접 피해량만 올릴 근거가 없다.

전체 60건 중 탈출 30, 정체 21, 사망 7, 시간 초과 2다. 정체는 4.5초간 새 칸·회수·공개 직접 피해 진전 없음, 시간 초과는 30초다. 도구 미지원·거부는 없고 실제 통행 불가는 입증하지 않았다. idleSamples는 몸체가 보이고 회복이 끝났으나 공격 입력이 없는 표본 수다. 150ms 단위로 이동 대기도 포함한다. mana와 stamina는 공개 skill_used에 해당하는 소비량 합이며 회복은 빼지 않는다. 중정 tactical 술사는 마력 24, 사냥꾼은 스태미나 20을 썼다. 원경에서 숨겨진 피해량은 합산하지 않는다. contacts는 공개 타격이 연결된 고유 공격 수이고 hits는 양수 직접 피해 사건 수다. 범위 판정만으로 명중이나 빗나감을 단정하지 않는다.
