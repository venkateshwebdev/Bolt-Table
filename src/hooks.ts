import React, { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Ref that always holds the latest value (updated during render). */
export function useLatest<T>(value: T): React.MutableRefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** Stable callback identity that always invokes the latest closure. */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useLatest(fn);
  return useCallback((...args: A) => ref.current(...args), [ref]);
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeColorScheme(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

const getColorScheme = () =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(DARK_QUERY).matches;

/** System dark-mode preference. Hydration-safe: the server snapshot is always light. */
export function useSystemDark(enabled: boolean): boolean {
  const dark = useSyncExternalStore(
    enabled ? subscribeColorScheme : noopSubscribe,
    getColorScheme,
    () => false,
  );
  return enabled && dark;
}
const noopSubscribe = () => () => {};

/** Runs `cleanup` refs on unmount — used for document-level drag listeners. */
export function useUnmountCleanup(): React.MutableRefObject<(() => void) | null> {
  const ref = useRef<(() => void) | null>(null);
  useEffect(() => () => ref.current?.(), []);
  return ref;
}
