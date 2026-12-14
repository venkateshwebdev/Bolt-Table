"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useIsomorphicLayoutEffect, useLatest } from "./hooks";
import type { ColumnPersistenceConfig, ColumnType } from "./types";
import { buildHeaderLayout, leafColumns, type HeaderLayout } from "./utils";

export type Pin = "left" | "right" | false;
export const DEFAULT_COLUMN_WIDTH = 150;
export const MIN_COLUMN_WIDTH = 40;

/** A user override that only applies while the prop it overrode is unchanged. */
interface Override<V> {
  value: V;
  base: V | undefined;
}

interface OrderState {
  order: string[];
  /** Prop key sequence when the user reordered; a different parent ordering wins. */
  base: string[];
}

interface Options<T> {
  columns: readonly (ColumnType<T> | null | undefined)[] | undefined;
  persistence?: ColumnPersistenceConfig | false;
  onColumnPin?: (key: string, pinned: Pin) => void;
  onColumnHide?: (key: string, hidden: boolean) => void;
  onColumnOrderChange?: (order: string[]) => void;
  onColumnResize?: (key: string, width: number) => void;
}

export interface ColumnState<T> {
  /** Latest leaf column definitions with width/hidden/pinned resolved, in display order. */
  columns: ColumnType<T>[];
  /** Same, keyed by column key. */
  byKey: Map<string, ColumnType<T>>;
  layout: HeaderLayout;
  setWidth: (key: string, width: number) => void;
  setPinned: (key: string, pinned: Pin) => void;
  setHidden: (key: string, hidden: boolean) => void;
  /** Applies a full or partial order; unspecified columns keep their relative position at the end. */
  setOrder: (order: string[]) => void;
  /** Moves `from` to the position of `to`. */
  moveColumn: (from: string, to: string) => void;
}

/** Relative order of the keys two sequences share. */
const sharedOrderDiffers = (a: string[], b: string[]) => {
  const inB = new Set(b);
  const inA = new Set(a);
  const fa = a.filter((k) => inB.has(k));
  const fb = b.filter((k) => inA.has(k));
  return fa.some((k, i) => k !== fb[i]);
};

/** Keeps the user's order for existing keys and slots new keys after their previous prop sibling. */
function reconcileOrder(order: string[], propKeys: string[]): string[] {
  const valid = new Set(propKeys);
  const result = order.filter((k) => valid.has(k));
  const placed = new Set(result);
  propKeys.forEach((key, i) => {
    if (placed.has(key)) return;
    let insertAt = 0;
    for (let j = i - 1; j >= 0; j--) {
      const idx = result.indexOf(propKeys[j]);
      if (idx !== -1) {
        insertAt = idx + 1;
        break;
      }
    }
    result.splice(insertAt, 0, key);
    placed.add(key);
  });
  return result;
}

const resolve = <V,>(ov: Override<V> | undefined, prop: V | undefined, fallback: V): V =>
  ov && ov.base === prop ? ov.value : (prop ?? fallback);

export function useColumnState<T>(opts: Options<T>): ColumnState<T> {
  const { columns: rawColumns, persistence } = opts;
  const callbacks = useLatest(opts);

  const leaves = useMemo<ColumnType<T>[]>(
    () => (Array.isArray(rawColumns) ? leafColumns<T>(rawColumns as readonly (ColumnType<T> | null | undefined)[]) : []),
    [rawColumns],
  );
  const layout = useMemo(
    () => buildHeaderLayout<T>(Array.isArray(rawColumns) ? (rawColumns as readonly (ColumnType<T> | null | undefined)[]) : []),
    [rawColumns],
  );
  const propKeys = useMemo(() => leaves.map((c) => c.key), [leaves]);

  const [orderState, setOrderState] = useState<OrderState | null>(null);
  const [widths, setWidths] = useState<Map<string, Override<number>>>(() => new Map());
  const [hidden, setHiddenMap] = useState<Map<string, Override<boolean>>>(() => new Map());
  const [pinned, setPinnedMap] = useState<Map<string, Override<Pin>>>(() => new Map());

  const order = useMemo(() => {
    if (!orderState || sharedOrderDiffers(orderState.base, propKeys)) return propKeys;
    return reconcileOrder(orderState.order, propKeys);
  }, [orderState, propKeys]);

  const columns = useMemo((): ColumnType<T>[] => {
    const byKey = new Map(leaves.map((c) => [c.key, c]));
    return order
      .map((key) => byKey.get(key))
      .filter((c): c is ColumnType<T> => c !== undefined)
      .map((col) => {
        const width = resolve(widths.get(col.key), col.width, DEFAULT_COLUMN_WIDTH);
        return {
          ...col,
          width: Number.isFinite(width) ? width : DEFAULT_COLUMN_WIDTH,
          hidden: resolve(hidden.get(col.key), col.hidden, col.defaultHidden ?? false),
          pinned: resolve(pinned.get(col.key), col.pinned, col.defaultPinned ?? false),
        };
      });
  }, [leaves, order, widths, hidden, pinned]);

  const byKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);
  const leavesRef = useLatest(leaves);
  const columnsRef = useLatest(columns);
  const propKeysRef = useLatest(propKeys);

  const propOf = (key: string) => leavesRef.current.find((c) => c.key === key);

  const setWidth = useCallback((key: string, width: number) => {
    const w = Math.max(MIN_COLUMN_WIDTH, Math.round(width));
    setWidths((prev) => new Map(prev).set(key, { value: w, base: propOf(key)?.width }));
    callbacks.current.onColumnResize?.(key, w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setPinned = useCallback((key: string, pin: Pin) => {
    setPinnedMap((prev) => new Map(prev).set(key, { value: pin, base: propOf(key)?.pinned }));
    callbacks.current.onColumnPin?.(key, pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setHidden = useCallback((key: string, value: boolean) => {
    const current = columnsRef.current.find((c) => c.key === key);
    if (!current || !!current.hidden === value) return;
    setHiddenMap((prev) => new Map(prev).set(key, { value, base: propOf(key)?.hidden }));
    callbacks.current.onColumnHide?.(key, value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setOrder = useCallback((next: string[]) => {
    const full = reconcileOrder(next, propKeysRef.current);
    const current = columnsRef.current.map((c) => c.key);
    if (full.length === current.length && full.every((k, i) => k === current[i])) return;
    setOrderState({ order: full, base: propKeysRef.current });
    callbacks.current.onColumnOrderChange?.(full);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveColumn = useCallback(
    (from: string, to: string) => {
      const keys = columnsRef.current.map((c) => c.key);
      const fi = keys.indexOf(from);
      const ti = keys.indexOf(to);
      if (fi === -1 || ti === -1 || fi === ti) return;
      keys.splice(ti, 0, keys.splice(fi, 1)[0]);
      setOrder(keys);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setOrder],
  );

  // ── Persistence ───────────────────────────────────────────────────────────
  const storageKey = persistence ? `bt_${persistence.storageKey}` : null;
  const persistOrder = persistence ? persistence.persistOrder !== false : false;
  const persistWidths = persistence ? persistence.persistWidths !== false : false;
  const persistVisibility = persistence ? persistence.persistVisibility !== false : false;
  const persistPinned = persistence ? persistence.persistPinned !== false : false;
  const loadedKeyRef = useRef<string | null>(null);
  // The save effect runs in the same commit as the load; skip that one pass so it can't overwrite storage with pre-load state.
  const skipSaveRef = useRef(false);

  // Load before paint so persisted layouts never flash. Runs only on the client.
  useIsomorphicLayoutEffect(() => {
    if (!storageKey || loadedKeyRef.current === storageKey) return;
    loadedKeyRef.current = storageKey;
    skipSaveRef.current = true;
    let saved: {
      order?: string[];
      widths?: Record<string, number>;
      hidden?: Record<string, boolean>;
      pinned?: Record<string, Pin>;
    };
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      saved = JSON.parse(raw);
    } catch {
      return;
    }
    const props = new Map(leavesRef.current.map((c) => [c.key, c]));
    if (persistOrder && Array.isArray(saved.order)) {
      setOrderState({ order: saved.order.filter((k) => typeof k === "string"), base: propKeysRef.current });
    }
    if (persistWidths && saved.widths) {
      const next = new Map<string, Override<number>>();
      for (const [k, w] of Object.entries(saved.widths)) {
        if (props.has(k) && Number.isFinite(Number(w))) next.set(k, { value: Number(w), base: props.get(k)!.width });
      }
      setWidths(next);
    }
    if (persistVisibility && saved.hidden) {
      const next = new Map<string, Override<boolean>>();
      for (const [k, h] of Object.entries(saved.hidden)) {
        if (props.has(k)) next.set(k, { value: !!h, base: props.get(k)!.hidden });
      }
      setHiddenMap(next);
    }
    if (persistPinned && saved.pinned) {
      const next = new Map<string, Override<Pin>>();
      for (const [k, p] of Object.entries(saved.pinned)) {
        if (props.has(k)) next.set(k, { value: p === "left" || p === "right" ? p : false, base: props.get(k)!.pinned });
      }
      setPinnedMap(next);
    }
  }, [storageKey]);

  useIsomorphicLayoutEffect(() => {
    if (!storageKey || loadedKeyRef.current !== storageKey) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    const data: Record<string, unknown> = {};
    if (persistOrder && orderState) data.order = order;
    if (persistWidths) {
      const w: Record<string, number> = {};
      widths.forEach((ov, k) => (w[k] = ov.value));
      data.widths = w;
    }
    if (persistVisibility) {
      const h: Record<string, boolean> = {};
      hidden.forEach((ov, k) => (h[k] = ov.value));
      data.hidden = h;
    }
    if (persistPinned) {
      const p: Record<string, Pin> = {};
      pinned.forEach((ov, k) => (p[k] = ov.value));
      data.pinned = p;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      /* storage full or unavailable */
    }
  }, [storageKey, orderState, order, widths, hidden, pinned, persistOrder, persistWidths, persistVisibility, persistPinned]);

  return { columns, byKey, layout, setWidth, setPinned, setHidden, setOrder, moveColumn };
}
