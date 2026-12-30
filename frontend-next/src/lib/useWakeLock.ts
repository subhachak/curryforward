import { useEffect, useState, useSyncExternalStore } from "react";

const never = () => () => {};

export function useWakeLockSupported() {
  return useSyncExternalStore(never, () => "wakeLock" in navigator, () => false);
}

/** Keeps the screen on while `active`. Returns true if the browser refused (battery saver, say). */
export function useWakeLock(active: boolean) {
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    // The browser drops the lock when the page is hidden, so ask again on return.
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (done) void lock.release();
        else setRefused(false);
      } catch {
        if (!done) setRefused(true);
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);

  return active && refused;
}
