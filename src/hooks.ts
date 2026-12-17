import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualizerOptions,
} from "@tanstack/react-virtual";
import React, { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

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

// ─── Row virtualizer ────────────────────────────────────────────────────────

export type RowVirtualizer = Virtualizer<HTMLDivElement, Element> & {
  /** Notifies `listener` whenever the virtualizer state changes. `sync` is true for scroll-driven changes outside React's commit phase. */
  subscribe?: (listener: (sync: boolean) => void) => () => void;
};

type RowVirtualizerOptions = Omit<
  VirtualizerOptions<HTMLDivElement, Element>,
  "observeElementRect" | "observeElementOffset" | "scrollToFn" | "onChange"
>;

type InternalRowVirtualizer = RowVirtualizer & { __notify: (sync: boolean) => void };

/**
 * Like `useVirtualizer`, but virtualizer changes (scrolling, measuring) never
 * re-render the calling component. Components that render virtual items call
 * `useVirtualItems` to re-render only when the visible items actually change.
 */
export function useRowVirtualizer(options: RowVirtualizerOptions): RowVirtualizer {
  const resolved: VirtualizerOptions<HTMLDivElement, Element> = {
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    ...options,
    onChange: (v, sync) => (v as InternalRowVirtualizer).__notify(sync),
  };
  const [instance] = useState(() => {
    const v = new Virtualizer(resolved) as InternalRowVirtualizer;
    const listeners = new Set<(sync: boolean) => void>();
    // measureElement runs from ref callbacks (React's commit phase), where flushSync is not allowed.
    let measuring = false;
    const measureElement = v.measureElement;
    v.measureElement = (node) => {
      measuring = true;
      try {
        measureElement(node);
      } finally {
        measuring = false;
      }
    };
    v.__notify = (sync) => {
      const canFlush = sync && !measuring;
      listeners.forEach((listener) => listener(canFlush));
    };
    v.subscribe = (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
    return v;
  });
  instance.setOptions(resolved);
  useIsomorphicLayoutEffect(() => instance._didMount(), [instance]);
  useIsomorphicLayoutEffect(() => instance._willUpdate());
  return instance;
}

/**
 * Subscribes to a row virtualizer and returns its current items and total size.
 * Re-renders only when either changes — not for every scroll event — and
 * renders synchronously for scroll-driven changes so rows never lag a frame.
 */
export function useVirtualItems(virtualizer: RowVirtualizer) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const items = virtualizer.getVirtualItems();
  const totalSize = virtualizer.getTotalSize();
  const rendered = useRef({ items, totalSize });
  rendered.current = { items, totalSize };
  useIsomorphicLayoutEffect(() => {
    if (!virtualizer.subscribe) return;
    return virtualizer.subscribe((sync) => {
      const prev = rendered.current;
      if (virtualizer.getVirtualItems() === prev.items && virtualizer.getTotalSize() === prev.totalSize) return;
      if (sync) flushSync(rerender);
      else rerender();
    });
  }, [virtualizer]);
  return { items, totalSize };
}

/** Returns the previous value while `next` is shallowly equal to it (two levels deep for nested style objects). */
export function useStableValue<T>(next: T): T {
  const ref = useRef(next);
  if (!shallowEqual(ref.current, next, 2)) ref.current = next;
  return ref.current;
}

/** `useMemo` with a variable-length dependency list (compared element-wise with `Object.is`). */
export function useArrayMemo<T>(factory: () => T, deps: readonly unknown[]): T {
  const ref = useRef<{ deps: readonly unknown[]; value: T } | null>(null);
  const prev = ref.current;
  if (!prev || prev.deps.length !== deps.length || prev.deps.some((d, i) => !Object.is(d, deps[i]))) {
    ref.current = { deps, value: factory() };
  }
  return ref.current!.value;
}

function shallowEqual(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth === 0 || typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (React.isValidElement(a) || React.isValidElement(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!shallowEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth - 1)) return false;
  }
  return true;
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
