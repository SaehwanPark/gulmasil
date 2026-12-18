# 3D 모험 v2.91 비교 연구: 복셀 비주얼 3선

2026-12-18 · 비실행 참고 자료 · [게임플레이 3선과 기준 빌드](ADVENTURE_V291_GAMEPLAY.md)

이 연구의 목적은 복셀 수나 사실감을 늘리는 것이 아니라 **어두운 던전에서 적, 통행로, 엄폐물, 공격 경계를 읽을 수 있는 화면**을 만드는 것이다. 같은 1인칭의 Barony와 Ancient Dungeon VR을 먼저 보고, Minecraft Dungeons는 사선과 카메라가 다른 블록풍 사례로 색·명도와 경계만 참고한다. 세 작품의 화면 여섯 장을 열어 확인했다. 장면 분석은 정지 이미지 관찰이며 직접 플레이, 애니메이션·오디오 평가, 현재 빌드의 성능 비교가 아니다.

**이미지 사용 범위.** 아래 여섯 장은 제작사·퍼블리셔가 공개한 원본 화면을 링크로 임베드했다. 이미지를 누르면 원본이 열린다. 화면을 복사해 배포할 수 있는 라이선스를 확인하지 않았으므로 로컬 파일로 커밋하거나 게임에 로드하지 않는다. 각 공식 출처는 이미지 서버가 바뀔 경우의 대체 경로다. [굴마실의 애셋 정책](../ASSET_PROVENANCE.md)을 따른다.

| 사례 | 핵심 | 가져오지 않는 것 |
| --- | --- | --- |
| Barony | 몸체 외곽선, 문틀·기둥과 적 사이의 분리 | 복셀 크기, 원본 모델, 협동 HUD |
| Ancient Dungeon VR | 벽·바닥·천장의 재질 리듬과 바이옴의 조명 | 양안 깊이, 컨트롤러, 카메라·손의 연출 |
| Minecraft Dungeons | 통행 면과 위험 면의 명도 차이, 속이 보이는 범위 표시 | 쿼터뷰, 블룸 양, 원본 텍스처 |

## V1. Barony: 적의 체형을 벽과 분리한다

[![Barony: 큰 미노타우로스와 두 작은 인물이 회색 석벽과 갈색 바닥 앞에서 구분되는 복도](https://baronygame.nfshost.com/presskit/product/images/2.jpg)](https://baronygame.nfshost.com/presskit/product/images/2.jpg)

**B1 · Turning Wheel LLC 공식 프레스 화면. 큰 등·뿔과 작은 인물의 팔·장비가 다른 덩어리로 먼저 읽힌다.** [공식 출처](https://baronygame.nfshost.com/presskit/product/index.html#images)

[![Barony: 회보라색 기둥 사이의 붉은 로브와 흰 입자열, 밝은 바닥과 어두운 출입구](https://clan.akamai.steamstatic.com/images/9110426/0a1e716e6ce6a278a62aa952d49da28d15aee995.png)](https://clan.akamai.steamstatic.com/images/9110426/0a1e716e6ce6a278a62aa952d49da28d15aee995.png)

**B2 · Turning Wheel LLC 개발 공지 화면. 기둥 두 개가 통로를 틀 짓고 밝은 타일, 붉은 인물, 흰 입자열이 분리된다.** [공식 출처](https://steamcommunity.com/games/371970/announcements/detail/4547039255696769121)

**비교.** 두 화면은 벽의 텍스처가 남아 있어도 적의 머리·어깨와 바닥의 값이 달라 한눈에 후보를 줄인다. 색이 없어도 B1의 체형 대조와 B2의 기둥·통로 경계는 남지만, 붉은 로브의 우선순위까지 그대로 남는다고 볼 수는 없다. 전투 흐름이나 입자의 판정 시점은 스틸에서 판단하지 않는다.

**이전 가설.** 굴마실 중정의 사수와 추격자는 자세·상체 외곽선·무기 방향으로 먼저 구분하고, 이름표는 확인에 맡긴다. 가까운 방패나 무기가 아래쪽 예고를 가리는 장면은 같은 FOV에서 별도 대조한다. 자세 신호를 개선해도 공개 범위나 실제 충돌 부피는 바뀌지 않아야 한다.

## V2. Ancient Dungeon VR: 재질의 큰 리듬에 작은 변주를 얹는다

[![Ancient Dungeon VR: 붉은 줄이 있는 석벽과 어두운 입구, 전경의 검](https://image.api.playstation.com/vulcan/ap/rnd/202509/2515/19196920298da3d52f1e156f2dd0a1a72e2f75b16b4799fb.jpg)](https://image.api.playstation.com/vulcan/ap/rnd/202509/2515/19196920298da3d52f1e156f2dd0a1a72e2f75b16b4799fb.jpg)

**A1 · Ancient Dungeon 공식 PlayStation 스토어 화면. 같은 재질군 안의 큰 석재 덩어리와 줄, 조명으로 문턱을 분리한다.** [공식 출처](https://store.playstation.com/en-gb/product/EP8035-PPSA19292_00-0180282815609748)

[![Ancient Dungeon VR 초기 베타: 이끼 낀 녹색, 푸른 수직 효과, 주황 용암이 나란히 놓인 세 장면](https://img.itch.zone/aW1nLzMyNjgyNDkuanBn/original/c9msJN.jpg)](https://img.itch.zone/aW1nLzMyNjgyNDkuanBn/original/c9msJN.jpg)

**A2 · 개발자 itch.io 초기 베타 이미지. 좌·중·우의 이끼, 청색 수직선, 용암으로 바이옴의 첫 인상이 갈린다. 현재판 화면으로 보지 않는다.** [공식 출처](https://erthu.itch.io/ancient-dungeon-vr-alpha)

**비교.** A1은 가까운 벽의 표면 리듬이 강조되며 출입구는 큰 어둠 덩어리로 남는다. A2는 같은 블록 단위를 쓰면서 색뿐 아니라 밀도·수직 형태·발광 위치를 바꿔 장소 성격을 구분한다. 반대로 A1처럼 모든 면의 대비가 높으면 작은 예고와 경쟁할 수 있다. VR에서 느껴지는 깊이는 일반 모니터 기준이 아니다.

**이전 가설.** 중정은 넓고 따뜻한 바닥 덩어리와 종탑 윤곽, 회랑은 차가운 벽·수직 리듬과 출구 광원 하나를 남긴다. 전투 면은 기하·재질을 단정하게 하고, 작은 요철과 장식은 시선이 쉬는 주변에 둔다. 동일한 조명을 모든 방에 적용하거나 새 동적 광원·후처리 토글을 먼저 만들지 않는다.

## V3. Minecraft Dungeons: 위험 효과가 지형을 덮어쓰지 않는다

[![Minecraft Dungeons: 밝은 용암 사이로 짙은 석교와 쇠사슬이 이어지는 화면](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1672970/ss_46ee31494b5d144d5ef6670cb5a1564abbc26fab.1920x1080.jpg?t=1787063807)](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1672970/ss_46ee31494b5d144d5ef6670cb5a1564abbc26fab.1920x1080.jpg?t=1787063807)

**M1 · Mojang/Xbox 공식 Steam 갤러리. 짙은 통행 면과 밝은 저지대 사이의 경계, 쇠사슬과 교량의 방향이 이동 축을 만든다.** [공식 출처](https://store.steampowered.com/app/1672970/Minecraft_Dungeons/)

[![Minecraft Dungeons: 금색 반투명 효과의 밝은 테두리 안쪽으로 석재 바닥과 캐릭터가 보이는 화면](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1672970/ss_65f1edd2c869ba7bb98da64f263ec1a8b591d645.1920x1080.jpg?t=1787063807)](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1672970/ss_65f1edd2c869ba7bb98da64f263ec1a8b591d645.1920x1080.jpg?t=1787063807)

**M2 · Mojang/Xbox 공식 Steam 갤러리. 금색 범위의 경계는 강하지만 내부 바닥·인물이 남는다. 이 장면은 적 공격 예고가 아니라 범위 효과의 시각 예시다.** [공식 출처](https://store.steampowered.com/app/1672970/Minecraft_Dungeons/)

**비교.** M1은 조명 자체보다 통행 면의 끊기지 않는 윤곽이 중요하다. M2의 밝은 둘레+투명한 내부는 '범위 안에 무엇이 남아 있나'를 전달한다. 쿼터뷰에서는 한 화면에 경계 전체가 보이지만 굴마실 1인칭에서는 일부만 보일 수 있다. 그 결과 발밑 경계와 정면 방향 단서가 모두 필요하다.

**이전 가설.** 심장의 부채꼴/순차 조준/잔류 불길을 한 장면에 겹치면 색보다 **진행 방향, 둘레, 잔존 상태**를 먼저 구별한다. 불길 채움이 낮은 보병의 자세나 걸어 나갈 면을 지우지 않게 한다. 주황·보라를 복제하거나 발광 효과를 추가하는 것이 목표가 아니다. [기존 굴마실 중정 화면](../screenshots/courtyard.jpg)과 [심장의 v2.91 비교 영상](../audit/media/heart-reinforcements.mp4)을 출발점으로 쓴다.

## 시각 대조 계획

| 대조 | 같은 조건 | 기록할 차이 |
| --- | --- | --- |
| 두 적과 지형 | 중정/회랑, 같은 시드·FOV·시점, 예고 시작·유지·종료 컷 | 이름표 없이 체형·자세가 구분되는가, 전경 장비가 하단 예고를 가리는가 |
| 재질과 랜드마크 | 입구·역방향, 같은 노출/표시 스케일, `800×450`·`1280×720` | 통행 면과 장식 면, 역방향에서도 남는 기준물, 명도만 비교했을 때 소실되는 단서 |
| 경고와 비용 | 심장 전후 캡처, 기본·무음/동작 감소, 같은 기기와 재생 | 위험 경계와 안전한 다음 걸음, 공격/잔존 구별, draw-call·p95 프레임 간격·WebGL 오류 |

같은 입력과 공개 관찰을 고정한 렌더링 비교부터 하고, 규칙이나 경로를 바꾸는 작업과 분리한다. 실제 사람에게는 짧은 구간 뒤 도움 없이 어느 쪽이 안전해 보였는지와 그 근거를 묻는다. 무음·명도 비교는 접근성 진단이며 색각·청각 특성이 다른 사람 검증을 대체하지 않는다. 두 장면을 통과한 규칙만 다른 바이옴으로 확장한다. 실패하면 요소를 더 얹기 전에 지우거나 우선순위를 낮춘다.
