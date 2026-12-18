# 3D 모험 v2.91 비교 연구

기준: [굴마실 2.91.0](https://github.com/SaehwanPark/gulmasil/commit/88065ef32b4adf4399fa212c4c3ed8eea5c695aa), 새 모험 규칙 50. 클래식과 기존 저장은 변경 범위 밖이다. 다음 두 문서는 비실행 참고 자료다.

- [게임플레이 3선](ADVENTURE_V291_GAMEPLAY.md): Doom II의 적과 사선, Vermintide 2의 타격 결과, Dishonored 2의 왕복 동선.
- [복셀 비주얼 3선과 공식 화면 6장](ADVENTURE_V291_VOXEL_REFERENCES.md): Barony의 실루엣, Ancient Dungeon VR의 재질과 조명, Minecraft Dungeons의 통행·위험 경계.

## 적용 순서

[총괄 #475](https://github.com/SaehwanPark/gulmasil/issues/475) 아래 과제는 완성 기능이 아니라 검증할 슬라이스다.

| 작업 | 먼저 필요한 것 | 완료 시 확인할 것 |
| --- | --- | --- |
| [#478 사선의 첫 학습과 응용](https://github.com/SaehwanPark/gulmasil/issues/478) | 규칙 50 기준 장면 | 직접 전투와 사선 유도 둘 다 가능, 방치 승리는 아님 |
| [#477 명중과 중단 판독](https://github.com/SaehwanPark/gulmasil/issues/477) | 실제 세 가지 해결 사례 | 빗나감, 피해, 공격 중단을 각각 알아볼 수 있고 판정 불변 |
| [#476 복셀 표면·광원·위협 경계](https://github.com/SaehwanPark/gulmasil/issues/476) | 중정과 회랑의 고정 캡처 | 시각 우선순위가 좋아지고 읽기·브라우저 비용이 나빠지지 않음 |
| [#479 랜드마크와 복귀](https://github.com/SaehwanPark/gulmasil/issues/479) | #476의 기준 프레임, 구현은 독립 | 무힌트 복귀, 선택 우회, 기본 보행, 과거 저장이 공존 |

풀 클리어·숙련 조작·최적 장비를 기본 승리 조건으로 만들지 않는다. 개발자의 설계 설명, 화면에 보이는 사실, 굴마실에서 검증할 제안을 구별한다. [기존 품질 기준](../v2/QUALITY_BENCHMARKS.md) · [규칙 50 심장 검증](../audit/heart-reinforcements.md)
