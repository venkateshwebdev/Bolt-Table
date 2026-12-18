import type { ReactNode } from "react";
import type { AggregateFunction, ColumnType, DataRecord } from "./types";

// ─── Column helpers ─────────────────────────────────────────────────────────

export const SELECT_KEY = "__select__";
export const EXPAND_KEY = "__expand__";
export const DRAG_KEY = "__drag__";
const SYSTEM_KEYS = new Set([SELECT_KEY, EXPAND_KEY, DRAG_KEY]);

export const isSystemKey = (key: string) => SYSTEM_KEYS.has(key);

/** The record property a column reads (`dataIndex`, falling back to `key`). */
export const fieldOf = (col: Pick<ColumnType<any>, "dataIndex" | "key">) =>
  col.dataIndex ?? col.key;

export const cellValue = (record: DataRecord, col: Pick<ColumnType<any>, "dataIndex" | "key">) =>
  record[fieldOf(col)];

/** Plain-text label for a column (used in menus, the column picker, aria labels). */
export const columnLabel = (col: { title?: ReactNode; key: string }) =>
  typeof col.title === "string" || typeof col.title === "number"
    ? String(col.title)
    : col.key;

const isValidColumn = <T>(col: ColumnType<T> | null | undefined): col is ColumnType<T> =>
  col != null && typeof col.key === "string";

type Inheritable<T> = Pick<ColumnType<T>, "hidden" | "pinned" | "defaultHidden" | "defaultPinned">;
const INHERITED = ["hidden", "pinned", "defaultHidden", "defaultPinned"] as const;

/**
 * Leaf columns in declaration order (group columns are replaced by their leaves).
 * `hidden` / `pinned` / `defaultHidden` / `defaultPinned` set on a group apply to
 * leaves that don't set their own.
 */
export function leafColumns<T>(
  columns: readonly (ColumnType<T> | null | undefined)[],
  inherited?: Inheritable<T>,
): ColumnType<T>[] {
  const out: ColumnType<T>[] = [];
  for (const col of columns) {
    if (!isValidColumn(col)) continue;
    if (col.children && col.children.length > 0) {
      const next: Inheritable<T> = {};
      for (const prop of INHERITED) {
        const value = col[prop] ?? inherited?.[prop];
        if (value !== undefined) (next as Record<string, unknown>)[prop] = value;
      }
      for (const leaf of leafColumns(col.children, next)) out.push(leaf);
    } else if (inherited && INHERITED.some((prop) => col[prop] === undefined && inherited[prop] !== undefined)) {
      const leaf = { ...col };
      for (const prop of INHERITED) {
        if (leaf[prop] === undefined && inherited[prop] !== undefined) (leaf as Record<string, unknown>)[prop] = inherited[prop];
      }
      out.push(leaf);
    } else {
      out.push(col);
    }
  }
  return out;
}

export interface HeaderGroupNode {
  key: string;
  title: ReactNode;
  style?: React.CSSProperties;
  className?: string;
  /** 0-based header row this group occupies. */
  level: number;
  leafKeys: string[];
}

export interface HeaderLayout {
  groups: HeaderGroupNode[];
  /** Header row (0-based) where each leaf column starts. Leaves span down to the last header row. */
  leafLevel: Map<string, number>;
  /** Immediate parent group of each leaf (null for top-level leaves). Drag reordering is limited to siblings. */
  parentOf: Map<string, string | null>;
  /** Number of header rows. */
  depth: number;
}

/** Builds the multi-row header layout for nested (grouped) columns. */
export function buildHeaderLayout<T>(columns: readonly (ColumnType<T> | null | undefined)[]): HeaderLayout {
  const groups: HeaderGroupNode[] = [];
  const leafLevel = new Map<string, number>();
  const parentOf = new Map<string, string | null>();
  let depth = 1;

  const walk = (cols: readonly (ColumnType<T> | null | undefined)[], level: number, parent: string | null): string[] => {
    const leaves: string[] = [];
    for (const col of cols) {
      if (!isValidColumn(col)) continue;
      if (col.children && col.children.length > 0) {
        const childLeaves = walk(col.children, level + 1, col.key);
        if (childLeaves.length > 0) {
          groups.push({
            key: col.key,
            title: col.title,
            style: col.style,
            className: col.className,
            level,
            leafKeys: childLeaves,
          });
        }
        for (const leaf of childLeaves) leaves.push(leaf);
      } else {
        leafLevel.set(col.key, level);
        parentOf.set(col.key, parent);
        depth = Math.max(depth, level + 1);
        leaves.push(col.key);
      }
    }
    return leaves;
  };
  walk(columns, 0, null);
  return { groups, leafLevel, parentOf, depth };
}

export function arrayMove<T>(arr: readonly T[], from: number, to: number): T[] {
  const result = arr.slice();
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

// ─── Sorting ────────────────────────────────────────────────────────────────

const collator =
  typeof Intl !== "undefined"
    ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
    : null;

/** Compares two non-null values of possibly mixed type. */
export function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  const sa = String(a);
  const sb = String(b);
  return collator ? collator.compare(sa, sb) : sa < sb ? -1 : sa > sb ? 1 : 0;
}

export interface SortEntry {
  key: string;
  direction: "asc" | "desc";
}

/**
 * Ranks every row's `field` value: equal values share a rank, empty values get -1.
 * Each distinct value is compared only against other distinct values, so a column
 * with few distinct values sorts with integer comparisons instead of the collator.
 */
function rankValues(rows: readonly DataRecord[], field: string): Int32Array {
  const n = rows.length;
  const slotOf = new Int32Array(n);
  const slots = new Map<unknown, number>();
  const values: unknown[] = [];
  for (let i = 0; i < n; i++) {
    const value = rows[i][field];
    if (value == null) {
      slotOf[i] = -1;
      continue;
    }
    let slot = slots.get(value);
    if (slot === undefined) {
      slot = values.length;
      slots.set(value, slot);
      values.push(value);
    }
    slotOf[i] = slot;
  }
  const order = values.map((_, i) => i).sort((a, b) => compareValues(values[a], values[b]) || 0);
  const rankOfSlot = new Int32Array(values.length);
  let rank = 0;
  for (let k = 0; k < order.length; k++) {
    if (k > 0 && compareValues(values[order[k - 1]], values[order[k]]) !== 0) rank++;
    rankOfSlot[order[k]] = rank;
  }
  const ranks = new Int32Array(n);
  for (let i = 0; i < n; i++) ranks[i] = slotOf[i] < 0 ? -1 : rankOfSlot[slotOf[i]];
  return ranks;
}

/**
 * Stable multi-column sort. Null/undefined values always sort last regardless
 * of direction; custom `sorter` functions receive whole records.
 */
export function sortRows<T extends DataRecord>(
  rows: readonly T[],
  sorts: readonly SortEntry[],
  columnsByKey: ReadonlyMap<string, ColumnType<T>>,
): T[] {
  if (sorts.length === 0) return rows as T[];
  const specs = sorts.map((s) => {
    const col = columnsByKey.get(s.key);
    const sorter = typeof col?.sorter === "function" ? col.sorter : null;
    return {
      dir: s.direction === "asc" ? 1 : -1,
      sorter,
      ranks: sorter ? null : rankValues(rows, col ? fieldOf(col) : s.key),
    };
  });
  const order = Array.from({ length: rows.length }, (_, i) => i);
  order.sort((a, b) => {
    for (const { dir, sorter, ranks } of specs) {
      let cmp: number;
      if (sorter) {
        cmp = sorter(rows[a], rows[b]) * dir;
      } else {
        const ra = ranks![a];
        const rb = ranks![b];
        if (ra < 0 || rb < 0) cmp = ra < 0 ? (rb < 0 ? 0 : 1) : -1;
        else cmp = (ra - rb) * dir;
      }
      if (cmp !== 0 && !Number.isNaN(cmp)) return cmp;
    }
    return a - b;
  });
  return order.map((i) => rows[i]);
}

// ─── Filtering ──────────────────────────────────────────────────────────────

export type FilterOperator =
  | "contains"
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "startsWith"
  | "endsWith";

export const FILTER_OPERATORS: FilterOperator[] = [
  "contains",
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "startsWith",
  "endsWith",
];

const OP_PREFIX = /^(eq|neq|gt|gte|lt|lte|contains|startsWith|endsWith):([\s\S]*)$/;

/** Case-insensitive string ops and numeric comparisons shared by column filters and the filter builder. */
export function matchOperator(op: string, cellRaw: unknown, value: string): boolean {
  const cell = String(cellRaw ?? "").toLowerCase();
  const target = value.toLowerCase();
  const numeric = (cmp: (a: number, b: number) => boolean) => {
    if (cellRaw == null || cellRaw === "" || value.trim() === "") return false;
    const a = cellRaw instanceof Date ? cellRaw.getTime() : Number(cellRaw);
    const b = Number(value);
    return !Number.isNaN(a) && !Number.isNaN(b) && cmp(a, b);
  };
  switch (op) {
    case "eq":
      return cell === target;
    case "neq":
      return cell !== target;
    case "gt":
      return numeric((a, b) => a > b);
    case "gte":
      return numeric((a, b) => a >= b);
    case "lt":
      return numeric((a, b) => a < b);
    case "lte":
      return numeric((a, b) => a <= b);
    case "startsWith":
      return cell.startsWith(target);
    case "endsWith":
      return cell.endsWith(target);
    default:
      return cell.includes(target);
  }
}

/** Splits a `"from..to"` range filter value. Either side may be empty. */
export function parseRange(value: string): [string, string] | null {
  const idx = value.indexOf("..");
  if (idx === -1) return null;
  return [value.slice(0, idx).trim(), value.slice(idx + 2).trim()];
}

/** Builds a range filter value, or `""` (no filter) when both ends are empty. */
export function formatRange(from: string, to: string): string {
  return from || to ? `${from}..${to}` : "";
}

const pad = (n: number) => String(n).padStart(2, "0");
const ISO_DATE = /^(\d{4}-\d{2}-\d{2})/;

/** Normalizes a cell value to a local `YYYY-MM-DD` day key for inclusive date-range comparison. */
export function toDateKey(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "string") {
    const m = ISO_DATE.exec(value);
    if (m) return m[1];
  }
  const date = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Applies one column's filter value to a record (custom `filterFn`, range filters, `op:value` syntax, or substring). */
export function matchColumnFilter<T extends DataRecord>(
  col: ColumnType<T> | undefined,
  columnKey: string,
  filterValue: string,
  record: T,
): boolean {
  const field = col ? fieldOf(col) : columnKey;
  if (typeof col?.filterFn === "function") return col.filterFn(filterValue, record, field);
  const raw = record[field];

  if (col?.filterType === "dateRange" || col?.filterType === "numberRange") {
    const range = parseRange(filterValue);
    if (range) {
      const [from, to] = range;
      if (col.filterType === "dateRange") {
        const day = toDateKey(raw);
        if (day == null) return false;
        return (!from || day >= from) && (!to || day <= to);
      }
      if (raw == null || raw === "") return false;
      const num = Number(raw);
      if (Number.isNaN(num)) return false;
      return (!from || num >= Number(from)) && (!to || num <= Number(to));
    }
  }

  const opMatch = OP_PREFIX.exec(filterValue);
  if (opMatch) return matchOperator(opMatch[1], raw, opMatch[2]);
  return matchOperator("contains", raw, filterValue);
}

/** Human-readable summary of a column filter value (for the header menu). */
export function describeFilter(
  col: Pick<ColumnType<any>, "filterType"> | undefined,
  value: string,
  labels: { from: string; to: string; min: string; max: string },
): string {
  if (col?.filterType === "dateRange" || col?.filterType === "numberRange") {
    const range = parseRange(value);
    if (range) {
      const [from, to] = range;
      if (col.filterType === "numberRange") {
        if (from && to) return `${from} – ${to}`;
        return from ? `≥ ${from}` : `≤ ${to}`;
      }
      if (from && to) return `${from} → ${to}`;
      return from ? `${labels.from} ${from}` : `${labels.to} ${to}`;
    }
  }
  return `"${value}"`;
}

// ─── Aggregation ────────────────────────────────────────────────────────────

export function computeAggregate(values: unknown[], fn: AggregateFunction): unknown {
  if (typeof fn === "function") return fn(values);
  if (fn === "count") return values.length;
  // Loops instead of Math.min(...nums): spreading a large group overflows the call stack.
  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (typeof v !== "number" || Number.isNaN(v)) continue;
    sum += v;
    count++;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  switch (fn) {
    case "sum":
      return sum;
    case "avg":
      return count ? sum / count : undefined;
    case "min":
      return count ? min : undefined;
    case "max":
      return count ? max : undefined;
    default:
      return undefined;
  }
}

// ─── Misc ───────────────────────────────────────────────────────────────────

/** Plain-text form of a cell value, as displayed by default (also used for copy). */
export function valueToText(value: unknown): string {
  if (value == null || typeof value === "function") return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toLocaleString();
  if (Array.isArray(value)) return value.map((v) => (v != null && typeof v === "object" ? safeJson(v) : String(v ?? ""))).join(", ");
  return safeJson(value);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export const toKey = (key: React.Key | null | undefined) => String(key);

export function cx(...classes: Array<string | false | null | undefined>): string | undefined {
  const joined = classes.filter(Boolean).join(" ");
  return joined || undefined;
}

/** `CSS.escape` with a fallback for non-browser environments. */
export function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/["\\]/g, "\\$&");
}

declare const process: { env?: Record<string, string | undefined> } | undefined;

const warned = new Set<string>();
/** Logs a development-only warning once per id. */
export function warnOnce(id: string, message: string): void {
  if (warned.has(id)) return;
  if (typeof process !== "undefined" && process?.env?.NODE_ENV === "production") return;
  warned.add(id);
  console.warn(`[bolt-table] ${message}`);
}

/** True when a CSS value is a single color usable inside `linear-gradient()` (not a gradient or url). */
export function isPlainColor(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && !/gradient\(|url\(|image\(/i.test(value);
}

const INTERACTIVE_TAGS = new Set([
  "INPUT",
  "BUTTON",
  "A",
  "SELECT",
  "TEXTAREA",
  "LABEL",
  "VIDEO",
  "AUDIO",
  "SUMMARY",
  "DETAILS",
  "DIALOG",
]);
const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "option",
  "combobox",
  "listbox",
  "spinbutton",
  "slider",
]);

/** True when the event target (or an ancestor below `boundary`) is an interactive control. */
export function isInteractiveTarget(target: EventTarget | null, boundary: Element): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== boundary) {
    if (
      INTERACTIVE_TAGS.has(el.tagName) ||
      (el as HTMLElement).isContentEditable ||
      INTERACTIVE_ROLES.has(el.getAttribute("role") ?? "") ||
      (el instanceof HTMLElement && el.tabIndex >= 0 && el.hasAttribute("tabindex")) ||
      el.hasAttribute("data-bt-interactive") ||
      (el instanceof HTMLElement && el.draggable)
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Writes text to the clipboard, falling back to `execCommand` on insecure origins. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
