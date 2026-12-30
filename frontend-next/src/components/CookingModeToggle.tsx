"use client";

import { useState } from "react";
import { useWakeLock, useWakeLockSupported } from "@/lib/useWakeLock";

/** A switch for reading the recipe at the stove without the screen going dark. */
export function CookingModeToggle() {
  const [on, setOn] = useState(false);
  const supported = useWakeLockSupported();
  const refused = useWakeLock(on);

  if (!supported) return null;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setOn(!on)}
      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-left sm:w-auto sm:justify-start"
    >
      <span>
        <span className="block font-semibold">Cooking mode</span>
        <span className="block text-sm text-muted">
          {refused ? "Your device wouldn't keep the screen on" : on ? "Screen will stay on" : "Keep the screen on"}
        </span>
      </span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on && !refused ? "bg-brand" : "bg-border"}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
      </span>
    </button>
  );
}
