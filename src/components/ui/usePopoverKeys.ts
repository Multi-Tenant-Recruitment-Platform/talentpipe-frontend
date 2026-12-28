import type { FocusEvent, KeyboardEvent, RefObject } from 'react';

/**
 * Keyboard behaviour shared by the header's popovers: the arrow keys step
 * through every link and button in the panel, Escape closes it and hands focus
 * back to the trigger, and tabbing out of it closes it.
 */
export function usePopoverKeys({
  panelRef,
  triggerRef,
  onClose,
}: {
  panelRef: RefObject<HTMLElement | null>;
  triggerRef: RefObject<HTMLElement | null>;
  /** `restoreFocus` sends focus back to the trigger, for Escape. */
  onClose: (restoreFocus: boolean) => void;
}) {
  const stops = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    const all = stops();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const down = event.key === 'ArrowDown';
    // From the panel itself, Down goes to the first and Up to the last.
    const next = at < 0 ? (down ? 0 : all.length - 1) : (at + (down ? 1 : -1) + all.length) % all.length;
    all[next]?.focus();
  }

  function onBlur(event: FocusEvent) {
    // Only a Tab that takes focus somewhere else closes the panel here. No
    // relatedTarget means a click, which antd's outside-click already handles;
    // the trigger toggles the panel itself, so closing first would reopen it.
    const next = event.relatedTarget as Node | null;
    if (next && !panelRef.current?.contains(next) && next !== triggerRef.current) {
      onClose(false);
    }
  }

  return { stops, onKeyDown, onBlur };
}
