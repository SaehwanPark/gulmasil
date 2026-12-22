# 모험 화면과 입력

[상위 안내](../README.md) · [프로젝트](../../README.md)

[Adventure.tsx](Adventure.tsx)가 모험 화면을 연다. [controller.ts](controller.ts)가 입력을 [실시간 세션](../application/experimentalClock.ts)에 전달하고 공개 관찰로 HUD와 장면을 갱신한다. 공격 시각과 명중은 세션에서 결정한다. 포인터·키보드 회귀는 [브라우저 검사](../../e2e/README.md)를 참고한다.

## 화면과 조작

- [Adventure.tsx](Adventure.tsx) — 상태창·경험치·미니맵·목표와 정지·종료 화면을 구성한다.
- [controller.ts](controller.ts) — 입력, 논리 시계 진행, 포인터 잠금, 자동 행동과 저장을 세션에 연결한다.
- [Casting.tsx](Casting.tsx) — 조준 대상과 예상 범위, 전술 지도와 시전 확인을 표시한다.
- [FieldMap.tsx](FieldMap.tsx) — 현재 전장의 입구·귀환로·탐색한 지형과 목적지 핀을 표시한다.
- [MapViewport.tsx](MapViewport.tsx) — 큰 지도의 확대·이동과 포인터·키보드 위치 선택을 처리한다.
- [MarchMap.tsx](MarchMap.tsx) — 영지 탐사 일지와 지역별 단서를 지도에 연결한다.
- [Pack.tsx](Pack.tsx) — 가방·장비 비교, 기술·거래·보상과 관문 이동을 제공한다.
- [QuickBar.tsx](QuickBar.tsx) — 공격·기술 단축 입력과 물약 배정, 남은 수량과 실패 표시를 그린다.
- [Settings.tsx](Settings.tsx) — 조작 키와 시야·감도, 동작 감소·음향 설정을 편집한다.
- [ThreatHud.tsx](ThreatHud.tsx) — 공격 예고, 보스 체력과 정예·지휘관 단서를 표시한다.
- [adventure.css](adventure.css) — 모험의 시점·HUD·대화창·좁은 화면 배치를 정의한다.
- [options.ts](options.ts) — 저장한 설정을 검증하고 현재 단축키를 행동과 표시명에 대응시킨다.

## 관찰과 길 찾기

- [aim.ts](aim.ts) — 시선 방향으로 조준한 지점과 바닥 칸을 구한다.
- [contact.ts](contact.ts) — 공개 전투 사건에서 타격·처치·벽 충돌과 빗나감을 구분한다.
- [guidance.ts](guidance.ts) — 현재 목표와 알려진 경로로 다음 걸음·관문 잠금·턱 안내를 정한다.
- [interaction.ts](interaction.ts) — 발밑 장치·물건·관문 중 조사 입력이 실행할 행동을 고른다.
- [sightings.ts](sightings.ts) — 화면에 드러난 적을 판별하고 마지막 목격 위치를 갱신·만료한다.
- [target.ts](target.ts) — 주 공격과 기술에 맞는 시야 안 표적을 고른다.
- [threats.ts](threats.ts) — 피해 예고 영역과 상대 방향을 계산해 임박한 위협부터 알린다.

## 3D 장면과 피드백

- [crypt.ts](crypt.ts) — Three.js 장면·시점·자원 해제를 관리하고 [보이는 범위](../../docs/v2/SIGHT.md)에 맞춰 지형과 몸체를 그린다.
- [court.ts](court.ts) — 종탑 중정의 지형과 장치의 외형을 그린다.
- [feel.ts](feel.ts) — 공개 공격 시각과 효과 설정을 손동작·반동·시전 빛으로 바꾼다.
- [giant.ts](giant.ts) — 거대 수호자의 갑옷과 비행 적의 날개를 구성한다.
- [lamp.ts](lamp.ts) — 공개된 등불 앞의 칸별 광원 표를 만들고 벽·바닥·몸체에 반사광을 더한다.
- [masonry.ts](masonry.ts) — 창살·차양·부조·봉인 등 건축 장식의 형태를 만든다.
- [models.ts](models.ts) — 손에 든 무기와 바닥에 놓인 물건의 모형을 만든다.
- [ornaments.ts](ornaments.ts) — 보상 표식, 전장 장식과 적의 특징을 장면에 더한다.
- [rig.ts](rig.ts) — 벽과 겹쳐도 보이는 1인칭 손과 장비의 자세를 갱신한다.
- [skillLight.ts](skillLight.ts) — 기술 ID별 시각 효과 단서를 제공한다.
- [skillVfx.ts](skillVfx.ts) — 돌진·관통 검기·부채꼴·회전·폭발·다중 사격·단일 기술의 월드 공간 연출을 그린다.
- [sky.ts](sky.ts) — 하늘과 원경의 성을 그리며 날씨에 맞춰 색과 빛을 바꾼다.
- [sound.ts](sound.ts) — 소리의 방향·거리와 공간감을 반영해 모험 음향을 재생한다.
- [stairs.ts](stairs.ts) — 계단 입구와 디딤판을 만들고 층 전환 시점을 보간한다.
- [stone.ts](stone.ts) — 석재 질감과 돌출된 모서리를 만들고 평면과 입체의 줄눈을 맞춘다.
- [village.ts](village.ts) — 성채 거점의 광장과 시설을 그린다.
- [walk.ts](walk.ts) — 액터 이동·피격 이력을 짧은 보행과 반응 동작으로 보간한다.
- [wall.ts](wall.ts) — 벽면과 등불을 배치하고 보이는 방향의 면을 구성한다.
- [Lab.tsx](Lab.tsx) — 효과 채널별로 타격 연출을 비교하는 실험용 화면이다.
- [signalScene.ts](signalScene.ts) — 시각 회귀 확인을 위해 적·보스를 격리된 시험 공간에 놓는다.
