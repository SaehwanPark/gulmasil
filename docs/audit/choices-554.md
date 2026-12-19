# 클래식 조우와 관문 키 비교

2026-12-19 · [#554 ③](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `ce40b48` (2.124.9).

`src/ui/inputMode.ts`의 resolveKeyIntent는 조우와 관문의 목록 이동·숫자·Enter·도움말을 두 번 정의한다(P2). F 취소는 조우에만 적용한다. 가방의 문자 선택, 대장간의 기본 버튼 동작과 타겟팅의 Enter 우선권은 독립적으로 유지한다. 기존 구현과 변경 구현에서 전체 의도 값, 실제 포커스, 취소 전후 턴, 확정 결과를 대조한다.

[PR #557](https://github.com/SaehwanPark/gulmasil/pull/557) · 회귀 검사 `dc8a196`을 기존 분기에서 먼저 통과시켰다. 브라우저 코드 변경으로 2.124.10을 적용했다.

- `npm test -- inputMode` 25건. resolveKeyIntent의 결과 JSON도 기존 분기와 바이트 단위로 같았다. 조우·관문·타겟·대장간·가방 × 30키(F/J/K/↑/↓/Escape/Enter/Tab/?/Space 및 Digit·Numpad 0~9) × DIV/BUTTON/INPUT/SUMMARY × repeat·ctrlKey·isComposing 각 두 값으로 총 4,800건이다.
- `.agents/check.sh browser e2e/classic-adapters.spec.ts e2e/forge-ux.spec.ts e2e/smoke.spec.ts --workers=2` 변경 전후 각 25건 통과. audit-7의 4층 조우에서 F로 취소한 뒤 본문으로 초점이 돌아오고 재진입 후 2번만 한 턴을 썼다. 일곱 성채 거점에서는 F로 유지, J로 둘째 행 선택, Tab과 Enter로 닫기 버튼을 실행해 이동 없이 같은 턴에 복귀했다. 다시 열어 1번으로 뼈의 성채에 진입했다.
