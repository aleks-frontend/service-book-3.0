/**
 * Where every picker's menu goes. Fixed, so it floats over a dialog's footer instead of
 * being cut off by the scrolling body. Not portalled: inside a modal dialog, anything
 * outside the dialog's content does not receive clicks.
 */
export function selectMenuProps(isLoading: boolean) {
  return {
    menuPosition: "fixed",
    menuPlacement: "auto",
    // react-select measures the room for a menu when it opens, while it may still be
    // loading, and again only if one of these settings changes. The pixel's difference
    // makes it measure the loaded list, and shrink it or open it upwards.
    maxMenuHeight: isLoading ? 255 : 256,
  } as const;
}
