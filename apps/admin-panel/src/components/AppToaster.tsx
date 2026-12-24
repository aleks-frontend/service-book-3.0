import { useSyncExternalStore } from "react";
import { Toaster } from "react-hot-toast";

// Tailwind's `sm`, from where dialog footers lay their buttons in a row.
const wideScreen = window.matchMedia("(min-width: 640px)");

const subscribe = (onChange: () => void) => {
  wideScreen.addEventListener("change", onChange);
  return () => wideScreen.removeEventListener("change", onChange);
};

/**
 * Toasts never cover a dialog's buttons: in the bottom-right corner on a wide screen, and at
 * the top on a narrow one, where the footer and the drawer's "Add line" bar fill the bottom.
 */
export function AppToaster() {
  const wide = useSyncExternalStore(subscribe, () => wideScreen.matches);
  return (
    <Toaster
      position={wide ? "bottom-right" : "top-center"}
      // At the top, stops short of the close button of a tall dialog, and sits high enough
      // that two lines end above the drawer's header buttons.
      containerStyle={wide ? undefined : { top: 8, right: 64 }}
      toastOptions={{
        duration: 4000,
        // Flat, on the theme's tokens: no shadow or rounding, a rule around it.
        style: {
          background: "hsl(var(--popover))",
          color: "hsl(var(--popover-foreground))",
          border: "1px solid hsl(var(--input))",
          borderRadius: "var(--radius)",
          boxShadow: "none",
        },
      }}
    />
  );
}
