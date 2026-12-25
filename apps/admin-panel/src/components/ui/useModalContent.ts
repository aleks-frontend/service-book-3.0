import type * as React from "react";
import type * as DialogPrimitive from "@radix-ui/react-dialog";

import { useOtherLayers } from "./otherLayers";
import { useReturnFocus } from "./returnFocus";
import { useKeepFocusMove } from "./useKeepFocusMove";
import { useKeepUnsavedInput } from "./unsavedInput";

type ContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>;

type Options = Pick<
  ContentProps,
  "onBlur" | "onCloseAutoFocus" | "onEscapeKeyDown" | "onPointerDownOutside"
> & {
  /** True when closing asks before discarding, so a press outside may always try to. */
  asksBeforeClosing?: boolean;
};

/**
 * What `DialogContent` and `SheetContent` share: focus goes back to the opener on close,
 * a press outside keeps typed, unsaved input, other layers' Escape and presses are left to
 * them, and focus moving within the content is not lost. The caller's own handlers run first.
 */
export function useModalContent<T extends HTMLElement>(
  forwardedRef: React.ForwardedRef<T>,
  {
    asksBeforeClosing = false,
    onBlur,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onPointerDownOutside,
  }: Options,
) {
  const [returningRef, returnFocus] = useReturnFocus(forwardedRef);
  const [ref, keepUnsavedInput] = useKeepUnsavedInput(returningRef);
  const otherLayers = useOtherLayers();
  const keepFocusMove = useKeepFocusMove();

  return {
    overlayProps: { onPointerDown: otherLayers.noteBackdropPress },
    contentProps: {
      ref,
      onBlur: (event) => {
        onBlur?.(event);
        keepFocusMove(event);
      },
      onCloseAutoFocus: (event) => {
        onCloseAutoFocus?.(event);
        returnFocus(event);
      },
      onEscapeKeyDown: (event) => {
        onEscapeKeyDown?.(event);
        otherLayers.onEscapeKeyDown(event);
      },
      onPointerDownOutside: (event) => {
        onPointerDownOutside?.(event);
        otherLayers.onPointerDownOutside(event);
        if (!asksBeforeClosing) keepUnsavedInput(event);
      },
    } satisfies ContentProps & { ref: React.Ref<T> },
  };
}
