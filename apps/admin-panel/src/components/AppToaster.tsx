import { useSyncExternalStore, type CSSProperties } from "react";
import { Toaster, type ToastPosition } from "react-hot-toast";

/*
 * Where toasts keep off every button, by the room there is. The numbers follow from the
 * widest dialog (`max-w-lg`, 512px), the drawer (`sm:max-w-xl`, 576px) and the widest
 * toast (350px); e2e/toasts.spec.ts checks them.
 */
type Placement = { media: string; position: ToastPosition; containerStyle?: CSSProperties };

const PLACEMENTS: Placement[] = [
  // Beside a centred dialog, or well under one.
  {
    media: "(min-width: 1244px), (min-width: 640px) and (min-height: 860px)",
    position: "bottom-right",
  },
  // A short window, such as a phone in landscape, has dialog footers and the drawer's "Add line"
  // bar along the bottom. At the top left there is room beside the drawer...
  { media: "(min-width: 908px)", position: "top-left", containerStyle: { top: 8, left: 8 } },
  // ...or, narrower, only between its back button and its header's buttons.
  {
    media: "(min-width: 560px)",
    position: "top-center",
    containerStyle: { top: 8, left: "max(64px, calc(100% - 508px))", right: 304 },
  },
  // A phone upright: stops short of the close button of a tall dialog, and sits high enough
  // that two lines end above the drawer's header buttons.
  { media: "all", position: "top-center", containerStyle: { top: 8, right: 64 } },
];

const queries = PLACEMENTS.map(({ media }) => window.matchMedia(media));

const subscribe = (onChange: () => void) => {
  queries.forEach((query) => query.addEventListener("change", onChange));
  return () => queries.forEach((query) => query.removeEventListener("change", onChange));
};

const firstMatch = () => queries.findIndex((query) => query.matches);

/** Toasts never cover a dialog's or drawer's buttons. */
export function AppToaster() {
  const { position, containerStyle } = PLACEMENTS[useSyncExternalStore(subscribe, firstMatch)];
  return (
    <Toaster
      position={position}
      containerStyle={containerStyle}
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
