/**
 * Layers Radix knows nothing of: a pointer-down in one is outside every dialog
 * and drawer as far as Radix can tell, and must not dismiss any of them.
 * `DialogContent` and `SheetContent` both check here; add a new such layer to the list.
 */
const OTHER_LAYERS = [
  // react-hot-toast's container.
  "[data-rht-toaster]",
].join(",");

/** For `onPointerDownOutside`: keeps a modal open when the press was on another layer. */
export function keepOpenForOtherLayers(event: CustomEvent<{ originalEvent: PointerEvent }>) {
  const { target } = event.detail.originalEvent;
  if (target instanceof Element && target.closest(OTHER_LAYERS)) event.preventDefault();
}
