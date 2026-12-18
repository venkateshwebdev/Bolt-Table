"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";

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

interface SavedLayout {
  order?: string[];
  widths?: Record<string, number>;
  hidden?: Record<string, boolean>;
  pinned?: Record<string, Pin>;
}

/** Reads and validates a persisted layout; malformed entries are dropped. */
function readSavedLayout(storageKey: string): SavedLayout | null {
  let raw: unknown;
  try {
    const text = localStorage.getItem(storageKey);
    if (!text) return null;
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const record = <V,>(value: unknown, read: (v: unknown) => V | undefined): Record<string, V> | undefined => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const out: Record<string, V> = {};
    for (const [k, v] of Object.entries(value)) {
      const parsed = read(v);
      if (parsed !== undefined) out[k] = parsed;
    }
    return out;
  };
  return {
    order: Array.isArray(src.order) ? src.order.filter((k): k is string => typeof k === "string") : undefined,
    widths: record(src.widths, (w) => {
      const n = Number(w);
      return w != null && w !== "" && Number.isFinite(n) && n > 0 ? Math.max(MIN_COLUMN_WIDTH, Math.round(n)) : undefined;
    }),
    hidden: record(src.hidden, (h) => (typeof h === "boolean" ? h : undefined)),
    pinned: record(src.pinned, (p): Pin | undefined => (p === "left" || p === "right" ? p : p === false ? false : undefined)),
  };
}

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
  // Saved entries for columns that aren't in `columns` yet (e.g. loaded asynchronously). Applied when they appear, kept on save.
  const pendingRef = useRef<SavedLayout>({});

  const applySaved = (saved: SavedLayout, present: Map<string, ColumnType<T>>): SavedLayout => {
    const pending: SavedLayout = {};
    const take = <V,>(
      entries: Record<string, V> | undefined,
      setter: React.Dispatch<React.SetStateAction<Map<string, Override<V>>>>,
      baseOf: (col: ColumnType<T>) => V | undefined,
      bucket: "widths" | "hidden" | "pinned",
    ) => {
      if (!entries) return;
      const now: Array<[string, Override<V>]> = [];
      for (const [k, value] of Object.entries(entries)) {
        const col = present.get(k);
        if (col) now.push([k, { value, base: baseOf(col) }]);
        else ((pending[bucket] ??= {}) as Record<string, V>)[k] = value;
      }
      if (now.length > 0) setter((prev) => new Map([...prev, ...now]));
    };
    if (persistWidths) take(saved.widths, setWidths, (c) => c.width, "widths");
    if (persistVisibility) take(saved.hidden, setHiddenMap, (c) => c.hidden, "hidden");
    if (persistPinned) take(saved.pinned, setPinnedMap, (c) => c.pinned, "pinned");
    if (persistOrder && saved.order && saved.order.some((k) => !present.has(k))) pending.order = saved.order;
    return pending;
  };

  // Load before paint so persisted layouts never flash. Runs only on the client, once columns exist.
  const hasColumns = leaves.length > 0;
  useIsomorphicLayoutEffect(() => {
    if (!storageKey || loadedKeyRef.current === storageKey || !hasColumns) return;
    const switching = loadedKeyRef.current !== null;
    loadedKeyRef.current = storageKey;
    skipSaveRef.current = true;
    pendingRef.current = {};
    if (switching) {
      // A different saved view: start from the column props, not the previous view's layout.
      setOrderState(null);
      setWidths(new Map());
      setHiddenMap(new Map());
      setPinnedMap(new Map());
    }
    const saved = readSavedLayout(storageKey);
    if (!saved) return;
    if (persistOrder && saved.order) setOrderState({ order: saved.order, base: propKeysRef.current });
    pendingRef.current = applySaved(saved, new Map(leavesRef.current.map((c) => [c.key, c])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, hasColumns]);

  // Columns that arrive after the load pick up their saved values.
  useIsomorphicLayoutEffect(() => {
    const pending = pendingRef.current;
    if (!storageKey || loadedKeyRef.current !== storageKey) return;
    if (!pending.widths && !pending.hidden && !pending.pinned && !pending.order) return;
    const present = new Map(leaves.map((c) => [c.key, c]));
    const next = applySaved({ widths: pending.widths, hidden: pending.hidden, pinned: pending.pinned }, present);
    if (pending.order && pending.order.some((k) => !present.has(k))) next.order = pending.order;
    pendingRef.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaves]);

  useIsomorphicLayoutEffect(() => {
    if (!storageKey || loadedKeyRef.current !== storageKey) return;
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    const pending = pendingRef.current;
    const data: SavedLayout = {};
    if (persistOrder && orderState) {
      // Keep saved positions of columns that haven't arrived yet.
      data.order = pending.order
        ? reconcileOrder(order, [...pending.order, ...order.filter((k) => !pending.order!.includes(k))])
        : order;
    }
    if (persistWidths) {
      const w: Record<string, number> = { ...pending.widths };
      widths.forEach((ov, k) => (w[k] = ov.value));
      data.widths = w;
    }
    if (persistVisibility) {
      const h: Record<string, boolean> = { ...pending.hidden };
      hidden.forEach((ov, k) => (h[k] = ov.value));
      data.hidden = h;
    }
    if (persistPinned) {
      const p: Record<string, Pin> = { ...pending.pinned };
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
