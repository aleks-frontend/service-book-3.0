import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import { Button } from "./button";
import { keepOpenForOtherLayers } from "./otherLayers";
import { TABBABLE, useReturnFocus } from "./returnFocus";
import { useKeepFocusMove } from "./useKeepFocusMove";
import { useKeepUnsavedInput } from "./unsavedInput";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-[hsl(200_15%_7%/0.6)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-[80ms]",
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/**
 * The close button leads the tab order from the header, but a modal still opens on its
 * first field or button, as it did before. Returns false when there is none.
 */
function focusFirstAfterHeader(content: HTMLElement) {
  for (const element of content.querySelectorAll<HTMLElement>(TABBABLE)) {
    if (element.tabIndex < 0 || element.closest("[data-dialog-header]")) continue;
    if (!(element.checkVisibility?.() ?? true)) continue;
    element.focus();
    return true;
  }
  return false;
}

/** A picker's input while its list is open. */
const OPEN_COMBOBOX = '[role="combobox"][aria-expanded="true"]';

/**
 * A centred box of three rows: a `DialogHeader` and a `DialogFooter` that stay put, and a
 * `DialogBody` between them that is the only part that scrolls. A press outside doesn't
 * close it while it holds typed, unsaved input.
 */
const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** True when closing asks before discarding, so a press outside may always try to. */
    asksBeforeClosing?: boolean;
  }
>(
  (
    {
      className,
      children,
      asksBeforeClosing = false,
      onOpenAutoFocus,
      onEscapeKeyDown,
      onPointerDownOutside,
      onCloseAutoFocus,
      ...props
    },
    forwardedRef,
  ) => {
    const [returningRef, returnFocus] = useReturnFocus(forwardedRef);
    const [ref, keepUnsavedInput] = useKeepUnsavedInput(returningRef);
    // Radix reports a press outside on the click that follows it, and a picker's list has
    // closed by then, so whether it was open is noted as the backdrop is pressed.
    const pressClosesList = React.useRef(false);
    const keepFocusMove = useKeepFocusMove();
    return (
      <DialogPortal>
        <DialogOverlay
          onPointerDown={() => {
            pressClosesList.current = !!document.activeElement?.matches(OPEN_COMBOBOX);
          }}
        />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            // Dialogs cut in: a fast fade and no scale (ADR-0005). `dvh`, so a phone's address bar can't hide the footer.
            // Centred without a transform and without clipping, so a picker's fixed-position menu can leave the box.
            // `break-words`: text from the database wraps, even a single long word.
            "fixed inset-0 z-50 m-auto flex h-fit max-h-[90dvh] w-full max-w-lg flex-col break-words border bg-card data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-[80ms] sm:rounded-lg",
            className,
          )}
          onBlur={keepFocusMove}
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (event.defaultPrevented) return;
            if (
              event.currentTarget instanceof HTMLElement &&
              focusFirstAfterHeader(event.currentTarget)
            ) {
              event.preventDefault();
            }
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            returnFocus(event);
          }}
          onEscapeKeyDown={(event) => {
            onEscapeKeyDown?.(event);
            // A dialog hears Escape before the field does. With a picker's menu open, the key
            // is for the menu, which still closes on it.
            const target = event.target as Element;
            if (target.closest(OPEN_COMBOBOX)) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            onPointerDownOutside?.(event);
            keepOpenForOtherLayers(event);
            if (!asksBeforeClosing) keepUnsavedInput(event);
            // As with Escape: the press is for the list, which closes as its input blurs.
            if (pressClosesList.current) event.preventDefault();
            pressClosesList.current = false;
          }}
          {...props}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPortal>
    );
  },
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

/**
 * An ink header like the drawer's (without its yellow edge), holding the title, a form's
 * description and the close button. It stays put while the body scrolls; a confirm's text
 * goes in the `DialogBody` instead.
 */
const DialogHeader = ({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) => {
  const { t } = useTranslation();
  return (
    <div
      data-dialog-header=""
      className={cn(
        "dark flex shrink-0 items-start justify-between gap-4 bg-bar sm:rounded-t-[calc(var(--radius)-1px)] py-4 pl-6 pr-4 text-foreground",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 space-y-1.5">{children}</div>
      <DialogPrimitive.Close asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
          <X className="h-5 w-5" aria-hidden />
          <span className="sr-only">{t("Close")}</span>
        </Button>
      </DialogPrimitive.Close>
    </div>
  );
};
DialogHeader.displayName = "DialogHeader";

/** The fields, or a confirm's text: the only part of a modal that scrolls. */
const DialogBody = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-dialog-body=""
    className={cn("min-h-0 flex-1 overflow-y-auto p-6", className)}
    {...props}
  />
);
DialogBody.displayName = "DialogBody";

/** The actions, ruled off from the body and always in view. */
const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-dialog-footer=""
    className={cn(
      "flex shrink-0 flex-col-reverse gap-2 border-t bg-card sm:rounded-b-[calc(var(--radius)-1px)] px-6 py-4 sm:flex-row sm:justify-end",
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("font-display text-2xl font-extrabold leading-none", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
