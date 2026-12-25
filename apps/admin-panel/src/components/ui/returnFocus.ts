import * as React from "react";

/**
 * Where focus goes when a dialog or drawer closes: back to what opened it, or to a
 * neighbour if that is gone. Ours are controlled, without a `DialogTrigger`, so Radix
 * would leave focus on the page body.
 *
 * The opener is the last thing focused or pressed outside the dialog. Asking
 * `document.activeElement` as it opens isn't enough: by then the opener may be gone, as
 * a status badge is once its service drops out of a filtered list.
 */

/** What the keyboard can reach. */
export const TABBABLE =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Short-lived layers: what is focused in one is never where focus should go back to. */
const PASSING = '[role="menu"], [role="listbox"], .yarl__portal';

/** The modals that are open. Portalled in the order they open, so the last is on top. */
const OPEN_LAYERS = '[role="dialog"][data-state="open"], .yarl__portal';

type Place = {
  element: Element;
  /** The dialog or drawer it is in. */
  dialog: Element | null;
  /** Its position under each of its ancestors, nearest first, to find what took it. */
  path: { parent: Element; index: number }[];
};

/** The latest places focus has been, newest last. */
const recent: Place[] = [];
const KEPT = 20;

/** Where each dialog or drawer was opened from. */
const openedFrom = new WeakMap<Element, Place>();

function note(element: Element) {
  if (element.closest(PASSING)) return;
  const path: Place["path"] = [];
  for (
    let node = element;
    node !== document.body && node.parentElement;
    node = node.parentElement
  ) {
    path.push({
      parent: node.parentElement,
      index: Array.prototype.indexOf.call(node.parentElement.children, node),
    });
  }
  recent.push({ element, dialog: element.closest('[role="dialog"]'), path });
  if (recent.length > KEPT) recent.shift();
}

document.addEventListener(
  "focusin",
  (event) => event.target instanceof Element && note(event.target),
  true,
);
// Not every press moves focus (Safari's buttons don't take it, and a card can't).
document.addEventListener(
  "pointerdown",
  (event) => {
    if (event.target instanceof Element) note(event.target.closest(TABBABLE) ?? event.target);
  },
  true,
);

const isGone = (dialog: Element) =>
  !dialog.isConnected || dialog.getAttribute("data-state") === "closed";

function canFocus(element: Element): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    element.matches(TABBABLE) &&
    !element.closest('[hidden], [inert], [data-state="closed"][role="dialog"]') &&
    (element.checkVisibility?.({ visibilityProperty: true }) ?? true)
  );
}

function firstIn(root: Element | undefined) {
  if (!root) return undefined;
  return [root, ...root.querySelectorAll(TABBABLE)].find(canFocus);
}

/** The opener, or else whatever is now nearest to where it was. */
function nearest({ element, path }: Place) {
  if (canFocus(element)) return element;
  for (const { parent, index } of path) {
    if (!parent.isConnected) continue;
    // What moved into its place first, then outwards on either side.
    for (let step = 0; step <= parent.children.length; step++) {
      const found =
        firstIn(parent.children[index + step]) ?? firstIn(parent.children[index - step - 1]);
      if (found) return found;
    }
  }
  return undefined;
}

function returnFocus(content: Element) {
  let place = openedFrom.get(content);
  // A dialog that followed another goes back to where that one was opened from.
  while (place?.dialog && isGone(place.dialog)) place = openedFrom.get(place.dialog);
  if (!place) return false;

  let target = nearest(place);
  // Never behind a layer that is still open, such as the photo viewer a confirmation goes back to.
  const layers = document.querySelectorAll<HTMLElement>(OPEN_LAYERS);
  const top = layers[layers.length - 1];
  if (top && !top.contains(target ?? null)) {
    if (top.contains(document.activeElement)) return true;
    target = top.querySelector<HTMLElement>(".yarl__container") ?? top;
  }
  target?.focus();
  return !!target;
}

/**
 * For `DialogContent` and `SheetContent`: a ref for the content, merged with the
 * caller's, and an `onCloseAutoFocus` handler that gives focus back.
 */
export function useReturnFocus<T extends HTMLElement>(forwarded: React.ForwardedRef<T>) {
  const ref = React.useCallback(
    (content: T | null) => {
      if (content && !openedFrom.has(content)) {
        const opener = [...recent].reverse().find((place) => !content.contains(place.element));
        if (opener) openedFrom.set(content, opener);
      }
      if (typeof forwarded === "function") forwarded(content);
      else if (forwarded) forwarded.current = content;
    },
    [forwarded],
  );
  const onCloseAutoFocus = (event: Event) => {
    if (event.defaultPrevented || !(event.currentTarget instanceof Element)) return;
    if (returnFocus(event.currentTarget)) event.preventDefault();
  };
  return [ref, onCloseAutoFocus] as const;
}
