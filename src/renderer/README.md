# 클래식 던전 렌더러

[상위 안내](../README.md) · [프로젝트](../../README.md)

[클래식 UI](../ui/App.tsx)가 [DungeonCanvas.tsx](DungeonCanvas.tsx)에 관찰과 입력 모드를 전달한다. 시점과 애니메이션은 턴 결과를 따라간다. 아트 파일과 이용 조건은 [애셋 출처](../../docs/ASSET_PROVENANCE.md)를 참조한다.

## 구성

- [DungeonCanvas.tsx](DungeonCanvas.tsx) — PixiJS 캔버스의 초기화·타일·액터·턴 전환과 포인터 입력을 관리한다.
- [camera.ts](camera.ts) — 카메라 제한 범위와 화면 좌표에서 지도 칸으로의 변환을 계산한다.
- [visualRegistry.ts](visualRegistry.ts) — 타일·직업·적·물건의 표시 키를 텍스처 경로에 연결한다.
