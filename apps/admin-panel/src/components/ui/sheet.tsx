import * as React from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { keepOpenForOtherLayers } from "./otherLayers";
import { useReturnFocus } from "./returnFocus";
import { useKeepUnsavedInput } from "./unsavedInput";

const Sheet = SheetPrimitive.Root;

const SheetClose = SheetPrimitive.Close;

const SheetPortal = SheetPrimitive.Portal;

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-[hsl(200_15%_7%/0.6)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-[80ms]",
      className,
    )}
    {...props}
  />
));
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName;

type SheetContentProps = React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content> & {
  /** False when the drawer places its own close button. */
  showClose?: boolean;
  /** False for a drawer over another, whose backdrop already dims the page. */
  dimmed?: boolean;
};

/**
 * A dialog that slides in from the right edge: the app's "drawer". A press outside
 * doesn't close it while it holds typed, unsaved input.
 */
const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(
  (
    {
      className,
      children,
      showClose = true,
      dimmed = true,
      onPointerDownOutside,
      onCloseAutoFocus,
      ...props
    },
    forwardedRef,
  ) => {
    const [returningRef, returnFocus] = useReturnFocus(forwardedRef);
    const [ref, keepUnsavedInput] = useKeepUnsavedInput(returningRef);
    return (
      <SheetPortal>
        {/* Still there when transparent, so a click outside closes this drawer only. */}
        <SheetOverlay className={cn(!dimmed && "bg-transparent")} />
        <SheetPrimitive.Content
          ref={ref}
          className={cn(
            // Slides in fast from the right with a sharp ease-out (ADR-0005).
            "fixed inset-y-0 right-0 z-50 flex h-full w-full flex-col gap-4 overflow-y-auto border-l-4 border-primary bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-right-10 data-[state=closed]:slide-out-to-right-10 data-[state=open]:duration-[160ms] data-[state=closed]:duration-[120ms] data-[state=open]:ease-snap sm:max-w-md",
            className,
          )}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            returnFocus(event);
          }}
          onPointerDownOutside={(event) => {
            onPointerDownOutside?.(event);
            keepOpenForOtherLayers(event);
            keepUnsavedInput(event);
          }}
          {...props}
        >
          {children}
          {showClose && (
            <SheetPrimitive.Close className="absolute right-4 top-4 rounded-sm p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none">
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </SheetPrimitive.Close>
          )}
        </SheetPrimitive.Content>
      </SheetPortal>
    );
  },
);
SheetContent.displayName = SheetPrimitive.Content.displayName;

const SheetHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col space-y-1.5 pr-8", className)} {...props} />
);
SheetHeader.displayName = "SheetHeader";

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    className={cn("font-display text-3xl font-extrabold leading-none text-foreground", className)}
    {...props}
  />
));
SheetTitle.displayName = SheetPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
SheetDescription.displayName = SheetPrimitive.Description.displayName;

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle };
