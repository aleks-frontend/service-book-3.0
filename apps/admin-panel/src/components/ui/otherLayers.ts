import * as React from "react";

/**
 * Layers Radix knows nothing of: their Escape or pointer-down must not dismiss a dialog
 * or drawer. Both check here, through `useModalContent`; add a new such layer to this file.
 * (The photo lightbox takes its own Escape, in `PhotoThumbnails`.)
 */

/** Drawn outside every dialog and drawer, as far as Radix can tell. */
const OUTSIDE_LAYERS = [
  // react-hot-toast's container.
  "[data-rht-toaster]",
].join(",");

/** A picker's input while its list is open. */
const OPEN_COMBOBOX = '[role="combobox"][aria-expanded="true"]';

/** The handlers that keep a modal open when Escape or a press was for another layer. */
export function useOtherLayers() {
  // Radix reports a press outside on the click that follows it, and a picker's list has
  // closed by then, so whether it was open is noted as the backdrop is pressed.
  const pressClosesList = React.useRef(false);

  return {
    /** For the backdrop's `onPointerDown`. */
    noteBackdropPress() {
      pressClosesList.current = !!document.activeElement?.matches(OPEN_COMBOBOX);
    },
    onEscapeKeyDown(event: KeyboardEvent) {
      // A dialog hears Escape before the field does. With a picker's menu open, the key
      // is for the menu, which still closes on it.
      if (event.target instanceof Element && event.target.closest(OPEN_COMBOBOX)) {
        event.preventDefault();
      }
    },
    onPointerDownOutside(event: CustomEvent<{ originalEvent: PointerEvent }>) {
      const { target } = event.detail.originalEvent;
      if (target instanceof Element && target.closest(OUTSIDE_LAYERS)) event.preventDefault();
      // As with Escape: the press is for the list, which closes as its input blurs.
      if (pressClosesList.current) event.preventDefault();
      pressClosesList.current = false;
    },
  };
}
