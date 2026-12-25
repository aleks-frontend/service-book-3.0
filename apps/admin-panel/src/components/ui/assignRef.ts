import type * as React from "react";

/** Hands `value` to a ref passed in by a caller, whichever kind it is. */
export function assignRef<T>(ref: React.ForwardedRef<T>, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}
