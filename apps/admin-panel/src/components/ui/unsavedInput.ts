import * as React from "react";

/**
 * Whether a dialog or drawer holds typed, unsaved input, so a press outside must not
 * close it. A text field counts while it differs from what it held before the user
 * first touched anything in its dialog or drawer, so prefilled values don't.
 *
 * `data-unsaved` answers instead where that can't tell: on a field that is saved
 * while the dialog or drawer stays open (`false`, or its form's dirty state), and on
 * any element holding input that isn't typed, such as a form whose pick has changed.
 */

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Fields that are typed into. A picker's own input only searches its list. */
const TEXT_FIELDS =
  'input:not([type="file"], [type="checkbox"], [type="radio"], [type="hidden"], [role="combobox"]), textarea';

/** What each field held before it could have been edited. */
const openedWith = new WeakMap<TextField, string>();

/**
 * Notes the fields' values at the user's every press and keystroke, before it takes
 * effect. Not as the dialog opens: a form fills in its fields after that.
 */
function noteValues(event: Event) {
  if (!(event.target instanceof Element)) return;
  const modal = event.target.closest('[role="dialog"]');
  modal?.querySelectorAll<TextField>(TEXT_FIELDS).forEach((field) => {
    if (!openedWith.has(field)) openedWith.set(field, field.value);
  });
}

for (const type of ["pointerdown", "keydown", "beforeinput"]) {
  document.addEventListener(type, noteValues, true);
}

function holdsUnsavedInput(modal: Element) {
  if (modal.querySelector('[data-unsaved="true"]')) return true;
  return Array.from(modal.querySelectorAll<TextField>(TEXT_FIELDS)).some((field) => {
    const before = openedWith.get(field);
    return !field.dataset.unsaved && before !== undefined && field.value !== before;
  });
}

/**
 * For `DialogContent` and `SheetContent`: a ref for the content, merged with the
 * caller's, and an `onPointerDownOutside` handler that keeps it open over unsaved input.
 */
export function useKeepUnsavedInput<T extends HTMLElement>(forwarded: React.ForwardedRef<T>) {
  const content = React.useRef<T | null>(null);
  const ref = React.useCallback(
    (element: T | null) => {
      content.current = element;
      if (typeof forwarded === "function") forwarded(element);
      else if (forwarded) forwarded.current = element;
    },
    [forwarded],
  );
  const keepOpen = (event: Event) => {
    if (content.current && holdsUnsavedInput(content.current)) event.preventDefault();
  };
  return [ref, keepOpen] as const;
}
