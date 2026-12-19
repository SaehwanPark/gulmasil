# 클래식 조우와 관문 키 비교

2026-12-19 · [#554 ③](https://github.com/SaehwanPark/gulmasil/issues/554) · 부모 `ce40b48` (2.124.9).

`src/ui/inputMode.ts`의 resolveKeyIntent는 조우와 관문의 목록 이동·숫자·Enter·도움말을 두 번 정의한다(P2). F 취소는 조우에만 적용한다. 가방의 문자 선택, 대장간의 기본 버튼 동작과 타겟팅의 Enter 우선권은 독립적으로 유지한다. 기존 구현과 변경 구현에서 전체 의도 값, 실제 포커스, 취소 전후 턴, 확정 결과를 대조한다.
