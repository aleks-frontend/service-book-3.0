/** The class on a picker's outermost element, around its control and its list. */
export const PICKER_FIELD = "picker-field";

/** The part of the window a field shows in: between a dialog's header and footer, say. */
export function viewOf(field: Element) {
  let { parentElement: scroller } = field;
  while (scroller && getComputedStyle(scroller).overflowY === "visible") {
    scroller = scroller.parentElement;
  }
  const box = scroller?.getBoundingClientRect();
  return {
    top: Math.max(0, box?.top ?? 0),
    bottom: Math.min(window.innerHeight, box?.bottom ?? window.innerHeight),
  };
}

/**
 * For `closeMenuOnScroll`: true once a scroll has taken the open picker's field out of view,
 * where its list would hang over the dialog's header or footer with nothing to belong to.
 */
export function scrollsFieldAway({ target }: Event) {
  // react-select asks this of every picker; the open one is the one with focus.
  const field = document.activeElement?.closest(`.${PICKER_FIELD}`);
  // Only a scroll of something around the field moves it; the list's own scroll does not.
  if (!field || !(target instanceof Node) || !target.contains(field)) return false;
  const view = viewOf(field);
  const { top, bottom } = field.getBoundingClientRect();
  return bottom <= view.top || top >= view.bottom;
}
