import * as React from "react";

/**
 * Keeps focus going where it was headed inside a modal. A field that removes its own
 * elements as it blurs (a picker closing its list) does so while focus is on neither
 * field, which Radix's focus trap takes for a lost focus: it moves it to the modal
 * itself, and Tab never reaches the next control. Give the handler to the content.
 */
export function useKeepFocusMove() {
  return React.useCallback(({ currentTarget: modal, relatedTarget: next }: React.FocusEvent) => {
    if (!(next instanceof HTMLElement) || next === modal || !modal.contains(next)) return;
    // Once the trap has had its say.
    setTimeout(() => {
      if (document.activeElement === modal) next.focus();
    });
  }, []);
}
