const DIALOG_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"]), [contenteditable]:not([contenteditable="false"])';

/** Keep browser-native and ARIA-managed tab stops inside the topmost modal. */
export function trapDialogTab(event: KeyboardEvent): void {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
  ).filter(
    /** 배치 영역이 있는 대화창 중 마지막 창을 고르기 위해 숨은 창을 거른다. */
    (dialog) => dialog.getClientRects().length > 0);
  const dialog = dialogs[dialogs.length - 1];
  if (!dialog) return;

  const focusable = Array.from(
    dialog.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR),
  ).filter(
    /** 비활성·숨김·음수 탭 순서인 요소는 순환 대상에서 제외한다. */
    (element) =>
      (!element.hasAttribute('tabindex') || element.tabIndex >= 0) &&
      element.getClientRects().length > 0 &&
      !element.matches(':disabled') &&
      !element.closest('[aria-hidden="true"]'),
  );
  if (focusable.length === 0) return;

  const activeElement = document.activeElement;
  const activeIndex = activeElement instanceof HTMLElement ? focusable.indexOf(activeElement) : -1;
  if (!dialog.contains(activeElement) || activeIndex < 0) {
    event.preventDefault();
    focusable[event.shiftKey ? focusable.length - 1 : 0]?.focus();
  } else if (event.shiftKey && activeIndex === 0) {
    event.preventDefault();
    focusable[focusable.length - 1]?.focus();
  } else if (!event.shiftKey && activeIndex === focusable.length - 1) {
    event.preventDefault();
    focusable[0]?.focus();
  }
}
