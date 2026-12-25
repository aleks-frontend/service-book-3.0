import { useLayoutEffect, useState } from "react";
import { autoUpdate } from "@floating-ui/dom";
import { components, type GroupBase, type MenuListProps, type MenuProps } from "react-select";
import { viewOf } from "./fieldView";

const MAX_HEIGHT = 256;
/** The menu's own margin by the field, and as much again to the window's edge. */
const MARGINS = 8;

/** Puts the menu under its field, or over it, no taller than the window has room for. */
function fit(menu: HTMLElement) {
  const field = menu.parentElement;
  const list = menu.firstElementChild;
  if (!field || !list) return;
  const { top, bottom, left, width } = field.getBoundingClientRect();
  const below = window.innerHeight - bottom - MARGINS;
  // Downwards it may float over a footer, but upwards it stops short of a header.
  const above = top - viewOf(field).top - MARGINS;
  // What the whole list asks for, however short it is at the moment.
  const wanted = Math.min(MAX_HEIGHT, list.scrollHeight + menu.offsetHeight - menu.clientHeight);
  const upwards = wanted > below && above > below;
  Object.assign(menu.style, {
    top: upwards ? "auto" : `${bottom}px`,
    bottom: upwards ? `${window.innerHeight - top}px` : "auto",
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${Math.max(0, Math.min(MAX_HEIGHT, upwards ? above : below))}px`,
  });
}

/**
 * A picker's menu, placed and sized from the room there is now: react-select measures only
 * when a menu opens, and a list still loading, a resized window or a field grown taller
 * then pushes it off the screen.
 */
export function FittedMenu<Option, IsMulti extends boolean>(
  props: MenuProps<Option, IsMulti, GroupBase<Option>>,
) {
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);

  // A new list of options.
  useLayoutEffect(() => {
    if (menu) fit(menu);
  });
  // The window or the field changing.
  useLayoutEffect(() => {
    if (!menu?.parentElement) return;
    return autoUpdate(menu.parentElement, menu, () => fit(menu));
  }, [menu]);

  // react-select's own ref is left out, so it doesn't measure the menu too.
  return <components.Menu {...props} innerRef={setMenu} />;
}

/**
 * A picker's scrolling list, left out of the tab order: the browser would otherwise let
 * Tab into a box that scrolls, and the list is gone as soon as the field blurs.
 */
export function UntabbableMenuList<Option, IsMulti extends boolean>(
  props: MenuListProps<Option, IsMulti, GroupBase<Option>>,
) {
  return <components.MenuList {...props} innerProps={{ ...props.innerProps, tabIndex: -1 }} />;
}
