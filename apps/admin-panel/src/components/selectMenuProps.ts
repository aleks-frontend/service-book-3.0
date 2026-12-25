import type { GroupBase, Props } from "react-select";
import { scrollsFieldAway } from "./fieldView";
import { FittedMenu, UntabbableMenuList } from "./FittedMenu";

/**
 * Where every picker's menu goes. Fixed, so it floats over a dialog's footer instead of
 * being cut off by the scrolling body, and `FittedMenu` keeps it inside the window. Not
 * portalled: inside a modal dialog, anything outside the dialog's content does not receive
 * clicks.
 *
 * A multi-picker (`isMulti`) keeps its list open after a pick, so several can be picked in a
 * row. On touch screens react-select otherwise blurs the field, which closes it.
 */
export function selectMenuProps<Option, IsMulti extends boolean>(
  isMulti?: boolean,
): Pick<
  Props<Option, IsMulti, GroupBase<Option>>,
  | "components"
  | "styles"
  | "menuShouldScrollIntoView"
  | "closeMenuOnScroll"
  | "tabSelectsValue"
  | "closeMenuOnSelect"
  | "blurInputOnSelect"
> {
  return {
    // Left out for a single picker: its defaults close the list and, on touch, the keyboard.
    ...(isMulti && { closeMenuOnSelect: false, blurInputOnSelect: false }),
    components: { Menu: FittedMenu, MenuList: UntabbableMenuList },
    styles: {
      menu: (base) => ({ ...base, position: "fixed", display: "flex", flexDirection: "column" }),
      // The list scrolls in whatever height the menu has.
      menuList: (base) => ({ ...base, maxHeight: "none", minHeight: 0 }),
    },
    // FittedMenu fits the list into the room there is, so nothing needs scrolling to it.
    menuShouldScrollIntoView: false,
    closeMenuOnScroll: scrollsFieldAway,
    // Tab moves on to the next control; only Enter or a click picks, or creates.
    tabSelectsValue: false,
  };
}
