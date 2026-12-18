"use client";

import type { VirtualItem } from "@tanstack/react-virtual";
import React, { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { ClassNamesTypes, StylesTypes } from "./BoltTable";
import { type RowVirtualizer, useIsomorphicLayoutEffect, useLatest, useVirtualItems } from "./hooks";
import {
  type BoltTableIcons,
  ChevronRightIcon,
  GripVerticalIcon,
} from "./icons";
import { defaultLocale, type BoltTableLocale } from "./locale";
import { v } from "./theme";
import type { ColumnType, DataRecord } from "./types";
import {
  DRAG_KEY,
  EXPAND_KEY,
  SELECT_KEY,
  cx,
  fieldOf,
  isPlainColor,
  isSystemKey,
  valueToText,
  warnOnce,
} from "./utils";

// ─── Public-ish config objects (built by BoltTable) ─────────────────────────

export interface BodySelection {
  type: "checkbox" | "radio";
  isDisabled: (record: DataRecord) => boolean;
  onToggle: (record: DataRecord, rowKey: string, event: React.ChangeEvent<HTMLInputElement>) => void;
}

export interface BodyExpansion {
  canExpand: (record: DataRecord) => boolean;
  showIcon: (record: DataRecord) => boolean;
  onToggle: (rowKey: string) => void;
  render: (record: DataRecord, index: number) => React.ReactNode;
  maxHeight?: number;
  expandIcon?: (props: {
    expanded: boolean;
    onExpand: (record: DataRecord, e: React.MouseEvent) => void;
    record: DataRecord;
  }) => React.ReactNode;
}

export interface BodyTree {
  indentSize: number;
  onToggle: (rowKey: string) => void;
  expandIcon?: (expanded: boolean, record: DataRecord, level: number) => React.ReactNode;
}

export interface BodyGrouping {
  onToggle: (groupKey: string) => void;
  render?: (
    groupKey: string,
    groupValue: unknown,
    rows: DataRecord[],
    aggregates: Record<string, unknown>,
    collapsed: boolean,
  ) => React.ReactNode;
  /** Column key → display title, used for aggregate labels. */
  aggregateLabel: (columnKey: string) => string;
}

export interface BodyEditing {
  cell: { rowKey: string; columnKey: string } | null;
  onEdit: (value: unknown, record: DataRecord, dataIndex: string, rowIndex: number) => void;
  onComplete: () => void;
}

export interface BodyRowDrag {
  isDraggable: (record: DataRecord) => boolean;
  onStart: (index: number, e: React.PointerEvent) => void;
}

// Internal row markers produced by BoltTable's data pipeline.
export interface GroupHeaderRecord {
  __bt_group_header__: true;
  __bt_group_key__: string;
  __bt_group_value__: unknown;
  __bt_group_rows__: DataRecord[];
  __bt_group_aggregates__: Record<string, unknown>;
  __bt_group_collapsed__: boolean;
}
export const isGroupHeader = (r: DataRecord): r is DataRecord & GroupHeaderRecord =>
  r.__bt_group_header__ === true;
export const isShimmerRow = (r: DataRecord) => r.__bt_shimmer__ === true;

/** Tree position of a row. Kept beside the record (never on it) so callbacks receive your original objects. */
export interface TreeMeta {
  level: number;
  hasChildren: boolean;
  expanded: boolean;
}

export interface TableBodyProps {
  /** Rows for the virtualized section (current page, shimmer rows or group headers). */
  data: DataRecord[];
  /** Visible columns in visual order. With column virtualization only the columns in view render cells. */
  orderedColumns: ColumnType<DataRecord>[];
  /** Column key → 1-based CSS grid column index in the full grid. */
  columnGridIndexMap: Map<string, number>;
  /** Column key → sticky offset in px for pinned columns. */
  columnOffsets: Map<string, number>;
  /** Keys of the outermost pinned columns (draw a divider on their inner edge). */
  pinEdges: { left?: string; right?: string };
  /** Row virtualizer. Instances from BoltTable re-render only this body when the visible rows change. */
  rowVirtualizer: RowVirtualizer;
  /** Attach the virtualizer's measurement observer to rows (dynamic heights / expanded rows). */
  measureRows: boolean;
  bodyGridRow: number;
  headerHeight: number;
  rowHeight: number;
  enableDynamicRowHeight?: boolean;
  /** Only render cells for the columns scrolled into view (pinned columns always render). */
  enableColumnVirtualization?: boolean;
  isLoading?: boolean;
  getRowKey: (record: DataRecord, index: number) => string;
  selectedKeys?: ReadonlySet<string>;
  expandedKeys?: { has(key: string): boolean };
  /** Tree position of each displayed record (tree data only). */
  treeMeta?: ReadonlyMap<object, TreeMeta>;
  pinnedTopData?: DataRecord[];
  pinnedBottomData?: DataRecord[];
  onPinnedHeightChange?: (top: number, bottom: number) => void;
  /** Reports the virtual content height (capped at `totalSizeCap`) so the table can size itself to its content. */
  onTotalSizeChange?: (size: number) => void;
  totalSizeCap?: number;
  selection?: BodySelection;
  expansion?: BodyExpansion;
  tree?: BodyTree;
  grouping?: BodyGrouping;
  editing?: BodyEditing;
  rowDrag?: BodyRowDrag;
  rowClassName?: (record: DataRecord, index: number) => string;
  rowStyle?: (record: DataRecord, index: number) => CSSProperties | undefined;
  cellStyle?: (record: DataRecord, column: ColumnType<DataRecord>) => CSSProperties | undefined;
  cellClassName?: (record: DataRecord, column: ColumnType<DataRecord>) => string | undefined;
  classNames?: ClassNamesTypes;
  styles?: StylesTypes;
  icons?: BoltTableIcons;
  locale?: BoltTableLocale;
  enableRowAnimation?: boolean;
  /** Rows respond to clicks (pointer cursor). */
  clickable?: boolean;
  /** Number of header rows, for `aria-rowindex`. */
  headerRowCount?: number;
  /** Rows before each section, for `aria-rowindex` (defaults to the header row count). */
  rowIndexOffsets?: { top: number; body: number; bottom: number };
}

type Section = "body" | "top" | "bottom";

/** Everything rows and cells read that isn't per-row. Changes rarely, so memoized rows stay put while scrolling. */
interface BodyEnv {
  rowHeight: number;
  dynamic: boolean;
  isLoading: boolean;
  firstDataColumnKey?: string;
  columnCount: number;
  rowIndexOffsets: { top: number; body: number; bottom: number };
  animate: boolean;
  clickable: boolean;
  selection?: BodySelection;
  expansion?: BodyExpansion;
  tree?: BodyTree;
  grouping?: BodyGrouping;
  onEdit?: BodyEditing["onEdit"];
  onEditComplete?: BodyEditing["onComplete"];
  rowDrag?: BodyRowDrag;
  rowClassName?: TableBodyProps["rowClassName"];
  rowStyle?: TableBodyProps["rowStyle"];
  cellStyle?: TableBodyProps["cellStyle"];
  cellClassName?: TableBodyProps["cellClassName"];
  classNames?: ClassNamesTypes;
  styles?: StylesTypes;
  icons?: BoltTableIcons;
  locale: BoltTableLocale;
  lazyCache: LazyCache;
}

/** Resolved `lazyLoad` values per record and column, so rows scrolled back into view don't fetch again. */
type LazyCache = WeakMap<object, Map<string, LazyEntry>>;
interface LazyEntry {
  done: boolean;
  failed: boolean;
  value: unknown;
  promise: Promise<void>;
}

/** A column's placement in the grid. One object per column, reused by every row so memoized cells can bail out. */
interface CellSlot {
  col: ColumnType<DataRecord>;
  gridColumn: number;
  pinned: "left" | "right" | false;
  offset?: number;
  edge?: "left" | "right";
  system: boolean;
}

const SHIMMER_WIDTHS = [55, 70, 45, 80, 60, 50, 75, 65, 40, 72];
export const Z_PINNED_CELL = 1;
const Z_PINNED_ROWS = 5;
const COLUMN_OVERSCAN = 2;
const INITIAL_VIEWPORT_WIDTH = 1920;

const ALIGN: Record<string, CSSProperties["justifyContent"]> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

// ─── Value formatting ───────────────────────────────────────────────────────

/** Renders raw cell values safely (booleans, dates and objects would otherwise render blank or crash). */
function formatValue(value: unknown): React.ReactNode {
  if (typeof value === "string" || typeof value === "number") return value;
  if (React.isValidElement(value)) return value;
  return valueToText(value);
}

function renderContent(col: ColumnType<DataRecord>, value: unknown, record: DataRecord, index: number) {
  if (!col.render) return formatValue(value);
  try {
    return col.render(value, record, index);
  } catch (err) {
    warnOnce(`render-${col.key}`, `render() of column "${col.key}" threw: ${String(err)}`);
    return formatValue(value);
  }
}

/** Splits a row style into the parts applied to the row element and a plain background color. */
function splitRowStyle(style: CSSProperties | undefined): [CSSProperties | undefined, string | undefined] {
  if (!style) return [undefined, undefined];
  const { background, backgroundColor, ...rest } = style;
  const bg = backgroundColor ?? background;
  if (bg === undefined) return [style, undefined];
  if (isPlainColor(bg)) return [rest, bg];
  return [style, undefined];
}

// ─── Editors ────────────────────────────────────────────────────────────────

function toDateInputValue(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const EDITOR_STYLE: CSSProperties = {
  width: "100%",
  height: "100%",
  minWidth: 0,
  border: "none",
  outline: "none",
  background: "transparent",
  font: "inherit",
  color: "inherit",
  textAlign: "inherit",
  padding: 0,
  margin: 0,
  boxSizing: "border-box",
};

function EditableCell({
  value,
  record,
  column,
  rowIndex,
  onEdit,
  onComplete,
}: {
  value: unknown;
  record: DataRecord;
  column: ColumnType<DataRecord>;
  rowIndex: number;
  onEdit: BodyEditing["onEdit"];
  onComplete: () => void;
}) {
  const editorType = column.editorType ?? "text";
  const options = useMemo(
    () =>
      (column.editorOptions ?? []).map((opt) =>
        typeof opt === "string" ? { label: opt, value: opt as unknown } : opt,
      ),
    [column.editorOptions],
  );
  const selectedIndex =
    editorType === "select"
      ? options.findIndex((o) => Object.is(o.value, value) || (value != null && String(o.value) === String(value)))
      : -1;
  const initialDraft =
    editorType === "date"
      ? toDateInputValue(value)
      : editorType === "select"
        ? selectedIndex >= 0
          ? String(selectedIndex)
          : ""
        : String(value ?? "");
  const [draft, setDraft] = useState(initialDraft);
  const doneRef = useRef(false);
  const inputRef = useRef<HTMLInputElement & HTMLSelectElement>(null);

  useEffect(() => {
    const el = inputRef.current as HTMLInputElement | HTMLSelectElement | null;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement && (el.type === "text" || el.type === "number")) el.select();
  }, []);

  const finish = (next: unknown, changed: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (changed) onEdit(next, record, fieldOf(column), rowIndex);
    onComplete();
  };

  const commitDraft = (raw: string) => {
    let next: unknown = raw;
    if (editorType === "select") {
      // No option chosen (the value matched none): leave the value alone.
      if (raw === "") return finish(undefined, false);
      next = options[Number(raw)]?.value;
    } else if (editorType === "date") {
      // Hand back the same type the cell held (Date / timestamp / string).
      if (raw && value instanceof Date) next = new Date(`${raw}T00:00:00`);
      else if (raw && typeof value === "number") next = new Date(`${raw}T00:00:00`).getTime();
      else if (!raw) next = value instanceof Date || typeof value === "number" ? null : "";
    } else if (editorType === "number" || (typeof value === "number" && editorType === "text")) {
      next = raw.trim() === "" ? null : Number.isNaN(Number(raw)) ? raw : Number(raw);
    }
    const changed =
      editorType === "select"
        ? !Object.is(next, value)
        : editorType === "date"
          ? raw !== toDateInputValue(value)
          : String(next ?? "") !== String(value ?? "");
    finish(next, changed);
  };

  const cancel = () => finish(undefined, false);

  if (editorType === "toggle") {
    return (
      <input
        ref={inputRef}
        data-bt-check=""
        type="checkbox"
        defaultChecked={!!value}
        onChange={(e) => finish(e.target.checked, e.target.checked !== !!value)}
        onBlur={cancel}
        onKeyDown={(e) => e.key === "Escape" && cancel()}
      />
    );
  }

  if (editorType === "select") {
    return (
      <select
        ref={inputRef}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          commitDraft(e.target.value);
        }}
        onBlur={() => commitDraft(draft)}
        onKeyDown={(e) => {
          if (e.key === "Escape") cancel();
          if (e.key === "Enter") commitDraft(draft);
        }}
        style={{ ...EDITOR_STYLE, cursor: "pointer" }}
      >
        {selectedIndex < 0 && <option value="" disabled hidden />}
        {options.map((opt, i) => (
          <option key={i} value={String(i)}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      ref={inputRef}
      type={editorType === "date" ? "date" : editorType === "number" ? "number" : "text"}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commitDraft(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commitDraft(draft);
        if (e.key === "Escape") cancel();
      }}
      style={EDITOR_STYLE}
    />
  );
}

/** Resolves `column.lazyLoad` for one cell (once per record), showing a shimmer until it settles. */
function LazyCellValue({
  column,
  record,
  rowIndex,
  cache,
}: {
  column: ColumnType<DataRecord>;
  record: DataRecord;
  rowIndex: number;
  cache: LazyCache;
}) {
  const [, rerender] = useState(0);
  const lazyLoad = useLatest(column.lazyLoad!);
  const entry = cache.get(record)?.get(column.key);
  useEffect(() => {
    let perRecord = cache.get(record);
    if (!perRecord) cache.set(record, (perRecord = new Map()));
    let current = perRecord.get(column.key);
    if (!current || (current.done && current.failed)) {
      const created: LazyEntry = { done: false, failed: false, value: undefined, promise: Promise.resolve() };
      created.promise = Promise.resolve()
        .then(() => lazyLoad.current(record))
        .then(
          (value) => {
            created.value = value;
          },
          () => {
            created.failed = true;
          },
        )
        .then(() => {
          created.done = true;
        });
      perRecord.set(column.key, (current = created));
    }
    if (current.done) return;
    let cancelled = false;
    current.promise.then(() => !cancelled && rerender((n) => n + 1));
    return () => {
      cancelled = true;
    };
  }, [cache, record, column.key, lazyLoad]);
  if (!entry?.done) return <div data-bt-shimmer="" style={{ width: "60%", height: 14 }} />;
  return <>{renderContent(column, entry.value, record, rowIndex)}</>;
}

// ─── Cells ──────────────────────────────────────────────────────────────────

function Chevron({ expanded, size = 14 }: { expanded: boolean; size?: number }) {
  return (
    <span
      data-bt-chevron=""
      style={{
        display: "inline-flex",
        flexShrink: 0,
        transform: expanded ? "rotate(90deg)" : "none",
        transition: "transform 0.15s ease",
      }}
    >
      <ChevronRightIcon style={{ width: size, height: size }} />
    </span>
  );
}

const TOGGLE_BUTTON: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 20,
  height: 20,
  padding: 0,
  margin: 0,
  border: "none",
  borderRadius: 3,
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
  flexShrink: 0,
};

const SYSTEM_SHIMMER = <div data-bt-shimmer="" style={{ width: 16, height: 16, borderRadius: 3 }} />;

interface CellProps {
  slot: CellSlot;
  env: BodyEnv;
  record: DataRecord;
  rowKey: string;
  rowIndex: number;
  isSelected: boolean;
  isExpanded: boolean;
  isEditing: boolean;
  shimmer: boolean;
  /** Tree position, passed only to the tree's toggle column. */
  treeMeta?: TreeMeta;
  /** Pinned rows can't be dragged (their position isn't part of the scrolling list). */
  inPinnedRow?: boolean;
}

// Static cell styling (flex layout, padding, border, sticky) lives in the scoped
// stylesheet; inline styles only carry what differs per column, so mounting a
// cell sets a handful of properties instead of a dozen.
const Cell = React.memo(function Cell({
  slot,
  env,
  record,
  rowKey,
  rowIndex,
  isSelected,
  isExpanded,
  isEditing,
  shimmer,
  treeMeta,
  inPinnedRow,
}: CellProps) {
  const { col, system } = slot;
  const { classNames, styles, locale } = env;
  const extraClass = !shimmer && !system ? env.cellClassName?.(record, col) : undefined;
  const extraStyle = !shimmer && !system ? env.cellStyle?.(record, col) : undefined;

  const style: CSSProperties = { gridColumn: slot.gridColumn };
  if (slot.pinned === "left") style.left = slot.offset ?? 0;
  else if (slot.pinned === "right") style.right = slot.offset ?? 0;
  if (!system && col.align && col.align !== "left") {
    style.justifyContent = ALIGN[col.align];
    style.textAlign = col.align;
  }
  if (!system && col.style) Object.assign(style, col.style);
  if (slot.pinned && styles?.pinnedCell) Object.assign(style, styles.pinnedCell);
  if (styles?.cell) Object.assign(style, styles.cell);
  if (extraStyle) Object.assign(style, extraStyle);
  if (isEditing) style.boxShadow = `inset 0 0 0 2px ${v("accent")}`;

  let content: React.ReactNode;
  if (shimmer) {
    content = system ? (
      SYSTEM_SHIMMER
    ) : col.shimmerRender ? (
      col.shimmerRender()
    ) : (
      <div
        data-bt-shimmer=""
        style={{
          height: 14,
          width: `${SHIMMER_WIDTHS[(rowIndex * 7 + col.key.length) % SHIMMER_WIDTHS.length]}%`,
          animationDelay: `${((rowIndex * 7 + col.key.length) % 12) * 60}ms`,
        }}
      />
    );
  } else if (col.key === SELECT_KEY && env.selection) {
    const sel = env.selection;
    content = (
      <input
        data-bt-check=""
        type={sel.type}
        aria-label={locale.selectRow}
        checked={isSelected}
        disabled={sel.isDisabled(record)}
        onChange={(e) => sel.onToggle(record, rowKey, e)}
      />
    );
  } else if (col.key === EXPAND_KEY && env.expansion) {
    const exp = env.expansion;
    if (exp.canExpand(record) && exp.showIcon(record)) {
      if (exp.expandIcon) {
        content = exp.expandIcon({
          expanded: isExpanded,
          onExpand: (_, e) => {
            e.stopPropagation();
            exp.onToggle(rowKey);
          },
          record,
        });
      } else {
        const custom = isExpanded ? env.icons?.chevronDown : env.icons?.chevronRight;
        content = (
          <button
            type="button"
            data-bt-focusable=""
            aria-expanded={isExpanded}
            aria-label={isExpanded ? locale.collapseRow : locale.expandRow}
            onClick={(e) => {
              e.stopPropagation();
              exp.onToggle(rowKey);
            }}
            style={{ ...TOGGLE_BUTTON, color: v("accent") }}
          >
            {custom ?? <Chevron expanded={isExpanded} />}
          </button>
        );
      }
    }
  } else if (col.key === DRAG_KEY && env.rowDrag) {
    const drag = env.rowDrag;
    if (!inPinnedRow && drag.isDraggable(record)) {
      content = (
        <span
          data-bt-interactive=""
          data-bt-row-grip=""
          title={locale.dragRow}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.onStart(rowIndex, e);
          }}
        >
          {env.icons?.gripVertical ?? <GripVerticalIcon style={{ width: 12, height: 12 }} />}
        </span>
      );
    }
  } else if (!system) {
    const value = record[fieldOf(col)];
    const editing = isEditing && !!env.onEdit && !!col.editable && !col.render;
    const treeCol = !!env.tree && col.key === env.firstDataColumnKey;
    const level = treeCol ? (treeMeta?.level ?? 0) : 0;
    const hasChildren = treeCol && !!treeMeta?.hasChildren;
    const treeExpanded = treeCol && !!treeMeta?.expanded;

    const inner = editing ? (
      <EditableCell
        value={value}
        record={record}
        column={col}
        rowIndex={rowIndex}
        onEdit={env.onEdit!}
        onComplete={env.onEditComplete!}
      />
    ) : col.lazyLoad ? (
      <LazyCellValue column={col} record={record} rowIndex={rowIndex} cache={env.lazyCache} />
    ) : (
      renderContent(col, value, record, rowIndex)
    );

    content = (
      <>
        {treeCol && (
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              flexShrink: 0,
              paddingLeft: level * env.tree!.indentSize,
              marginRight: 4,
            }}
          >
            {hasChildren ? (
              <button
                type="button"
                data-bt-focusable=""
                aria-expanded={treeExpanded}
                aria-label={treeExpanded ? locale.collapseRow : locale.expandRow}
                onClick={(e) => {
                  e.stopPropagation();
                  env.tree!.onToggle(rowKey);
                }}
                style={{ ...TOGGLE_BUTTON, color: v("textMuted") }}
              >
                {env.tree!.expandIcon?.(treeExpanded, record, level) ?? <Chevron expanded={treeExpanded} />}
              </button>
            ) : (
              <span style={{ width: 20, flexShrink: 0 }} />
            )}
          </span>
        )}
        {editing ? <div data-bt-cell-editor="">{inner}</div> : <div data-bt-cell-content="">{inner}</div>}
      </>
    );
  }

  return (
    <div
      role="gridcell"
      aria-colindex={slot.gridColumn}
      data-bt-cell=""
      data-column-key={col.key}
      data-bt-system={system ? "" : undefined}
      data-bt-pinned={slot.pinned || undefined}
      data-bt-pin-edge={slot.edge}
      className={cx(
        !system && col.className,
        classNames?.cell,
        slot.pinned && classNames?.pinnedCell,
        extraClass,
      )}
      style={style}
    >
      {content}
    </div>
  );
});

// ─── Rows ───────────────────────────────────────────────────────────────────

interface RowProps {
  record: DataRecord;
  index: number;
  section: Section;
  rowKey: string;
  /** Pixel offset for virtualized rows; undefined for statically-positioned pinned rows. */
  top?: number;
  isSelected: boolean;
  isExpanded: boolean;
  editingColumnKey: string | null;
  measure?: (el: Element | null) => void;
  treeMeta?: TreeMeta;
  slots: CellSlot[];
  env: BodyEnv;
}

const Row = React.memo(function Row({
  record,
  index,
  section,
  rowKey,
  top,
  isSelected,
  isExpanded,
  editingColumnKey,
  measure,
  treeMeta,
  slots,
  env,
}: RowProps) {
  const { classNames, styles, rowHeight } = env;
  const shimmer = env.isLoading || isShimmerRow(record);
  const virtual = top !== undefined;

  const positioning: CSSProperties = virtual
    ? {
        position: "absolute",
        top,
        left: 0,
        width: "100%",
        ...(env.animate ? { transition: "top 0.2s ease" } : null),
      }
    : { position: "relative", width: "100%" };

  if (isGroupHeader(record)) {
    return <GroupRow record={record} index={index} rowKey={rowKey} positioning={positioning} measure={measure} env={env} />;
  }

  let rowCls: string | undefined;
  let rowSty: CSSProperties | undefined;
  if (!shimmer) {
    try {
      rowCls = env.rowClassName?.(record, index);
    } catch (err) {
      warnOnce("rowClassName", `rowClassName threw: ${String(err)}`);
    }
    try {
      rowSty = env.rowStyle?.(record, index);
    } catch (err) {
      warnOnce("rowStyle", `rowStyle threw: ${String(err)}`);
    }
  }
  const [restStyle, rowBg] = splitRowStyle(rowSty);
  const canExpand = !shimmer && !!env.expansion && env.expansion.canExpand(record);
  const expanded = isExpanded && canExpand;

  let expandedContent: React.ReactNode = null;
  if (expanded) {
    try {
      expandedContent = env.expansion!.render(record, index);
    } catch (err) {
      warnOnce("expandedRowRender", `expandedRowRender threw: ${String(err)}`);
    }
  }

  return (
    <div
      ref={measure}
      role="row"
      data-bt-row=""
      data-bt-section={section}
      data-row-key={rowKey}
      data-index={index}
      data-bt-static={shimmer ? "" : undefined}
      data-bt-pinned-row={section !== "body" ? "" : undefined}
      data-bt-row-bg={rowBg ? "" : undefined}
      data-bt-dynamic={env.dynamic ? "" : undefined}
      data-bt-clickable={env.clickable && !shimmer ? "" : undefined}
      aria-rowindex={env.rowIndexOffsets[section] + index + 1}
      aria-selected={env.selection && !shimmer ? isSelected : undefined}
      aria-level={treeMeta ? treeMeta.level + 1 : undefined}
      aria-expanded={canExpand ? expanded : treeMeta?.hasChildren ? treeMeta.expanded : undefined}
      className={cx(classNames?.row, section !== "body" && classNames?.pinnedRow, rowCls)}
      style={{
        ...positioning,
        display: "grid",
        gridTemplateColumns: "var(--bt-cols)",
        gridTemplateRows: env.dynamic ? `minmax(${rowHeight}px, auto) auto` : `${rowHeight}px auto`,
        ...styles?.row,
        ...(section !== "body" ? styles?.pinnedRow : undefined),
        ...restStyle,
        ...(rowBg ? ({ "--bt-row-bg": rowBg } as CSSProperties) : undefined),
      }}
    >
      {slots.map((slot) => (
        <Cell
          key={slot.col.key}
          slot={slot}
          env={env}
          record={record}
          rowKey={rowKey}
          rowIndex={index}
          isSelected={isSelected && slot.col.key === SELECT_KEY}
          isExpanded={isExpanded && slot.col.key === EXPAND_KEY}
          isEditing={editingColumnKey === slot.col.key}
          shimmer={shimmer}
          treeMeta={slot.col.key === env.firstDataColumnKey ? treeMeta : undefined}
          inPinnedRow={section !== "body" && slot.col.key === DRAG_KEY}
        />
      ))}
      {expanded && (
        <div style={{ gridColumn: "1 / -1", gridRow: 2, minWidth: 0 }}>
          <div
            className={classNames?.expandedRow}
            style={{
              position: "sticky",
              left: 0,
              zIndex: Z_PINNED_CELL + 1,
              width: "var(--bt-viewport-width, 100%)",
              boxSizing: "border-box",
              padding: 20,
              overflow: "auto",
              backgroundColor: v("expandedRowBg"),
              borderBottom: `1px solid ${v("border")}`,
              ...(env.expansion!.maxHeight ? { maxHeight: env.expansion!.maxHeight } : null),
              ...styles?.expandedRow,
            }}
          >
            {expandedContent}
          </div>
        </div>
      )}
    </div>
  );
});

function formatAggregate(value: unknown): string {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value.toLocaleString() : value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return value == null ? "–" : String(value);
}

function GroupRow({
  record,
  index,
  rowKey,
  positioning,
  measure,
  env,
}: {
  record: DataRecord & GroupHeaderRecord;
  index: number;
  rowKey: string;
  positioning: CSSProperties;
  measure?: (el: Element | null) => void;
  env: BodyEnv;
}) {
  const { classNames, styles, grouping } = env;
  const gk = record.__bt_group_key__;
  const collapsed = record.__bt_group_collapsed__;
  const rows = record.__bt_group_rows__;
  const aggregates = record.__bt_group_aggregates__;
  const value = record.__bt_group_value__;
  const toggle = () => grouping?.onToggle(gk);

  const custom = grouping?.render?.(gk, value, rows, aggregates, collapsed);

  return (
    <div
      ref={measure}
      role="row"
      data-bt-row=""
      data-bt-static=""
      data-bt-section="body"
      data-row-key={rowKey}
      data-index={index}
      data-bt-group-header={gk}
      aria-rowindex={env.rowIndexOffsets.body + index + 1}
      aria-expanded={!collapsed}
      style={{ ...positioning, height: env.dynamic ? undefined : env.rowHeight, minHeight: env.rowHeight }}
    >
      <div
        role="gridcell"
        aria-colspan={env.columnCount}
        className={classNames?.groupHeader}
        onClick={toggle}
        style={{
          height: "100%",
          minHeight: env.rowHeight,
          boxSizing: "border-box",
          borderBottom: `1px solid ${v("border")}`,
          background: v("groupHeaderBg"),
          cursor: "pointer",
          userSelect: "none",
          ...styles?.groupHeader,
        }}
      >
        <div
          style={{
            position: "sticky",
            left: 0,
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "var(--bt-viewport-width, 100%)",
            height: "100%",
            minHeight: env.rowHeight,
            boxSizing: "border-box",
            padding: "0 8px",
            overflow: "hidden",
            whiteSpace: "nowrap",
          }}
        >
          <button
            type="button"
            data-bt-focusable=""
            aria-expanded={!collapsed}
            aria-label={collapsed ? env.locale.expandRow : env.locale.collapseRow}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            style={{ ...TOGGLE_BUTTON, color: v("accent") }}
          >
            <Chevron expanded={!collapsed} />
          </button>
          {custom ?? (
            <>
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                {String(value ?? gk)}
              </span>
              <span style={{ color: v("textMuted"), flexShrink: 0 }}>({rows.length})</span>
              {Object.entries(aggregates).map(([k, agg]) => (
                <span key={k} style={{ color: v("textMuted"), flexShrink: 0, marginLeft: 4 }}>
                  {grouping?.aggregateLabel(k) ?? k}:{" "}
                  <span style={{ color: v("text"), fontWeight: 500 }}>{formatAggregate(agg)}</span>
                </span>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Column virtualization ──────────────────────────────────────────────────

const widthOf = (col: ColumnType<DataRecord>) => col.width ?? 150;

type ColumnRange = { start: number; end: number };

/** Index range of unpinned columns intersecting `[scrollLeft, scrollLeft + clientWidth)`, plus overscan. */
function visibleColumnRange(cols: ColumnType<DataRecord>[], scrollLeft: number, clientWidth: number): ColumnRange {
  let leftW = 0;
  let rightW = 0;
  for (const c of cols) {
    if (c.pinned === "left") leftW += widthOf(c);
    else if (c.pinned === "right") rightW += widthOf(c);
  }
  const viewStart = scrollLeft + leftW;
  const viewEnd = scrollLeft + clientWidth - rightW;
  let x = 0;
  let start = -1;
  let end = cols.length - 1;
  for (let i = 0; i < cols.length; i++) {
    const colStart = x;
    x += widthOf(cols[i]);
    if (cols[i].pinned) continue;
    if (start === -1 && x > viewStart) start = i;
    if (colStart >= viewEnd) {
      end = i;
      break;
    }
  }
  if (start === -1) start = 0;
  return { start: Math.max(0, start - COLUMN_OVERSCAN), end: Math.min(cols.length - 1, end + COLUMN_OVERSCAN) };
}

/**
 * Columns to render when column virtualization is on (null = all). The first
 * render assumes a typical viewport width (the same on the server and the
 * client, so hydration matches); the layout effect corrects it before paint.
 */
function useColumnRange(
  rowVirtualizer: RowVirtualizer,
  columns: ColumnType<DataRecord>[],
  enabled: boolean,
): ColumnRange | null {
  const [range, setRange] = useState<ColumnRange | null>(null);
  const columnsRef = useLatest(columns);

  useIsomorphicLayoutEffect(() => {
    const el = rowVirtualizer.options.getScrollElement();
    if (!enabled || !el) return;
    let last = "";
    const compute = (sync: boolean) => {
      const signature = `${el.scrollLeft}:${el.clientWidth}`;
      if (signature === last) return;
      last = signature;
      const next = visibleColumnRange(columnsRef.current, el.scrollLeft, el.clientWidth);
      const update = () => setRange((prev) => (prev && prev.start === next.start && prev.end === next.end ? prev : next));
      if (sync) flushSync(update);
      else update();
    };
    compute(false);
    const onScroll = () => compute(true);
    el.addEventListener("scroll", onScroll, { passive: true });
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => compute(false));
      ro.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro?.disconnect();
    };
  }, [rowVirtualizer, enabled, columns]);

  if (!enabled) return null;
  return range ?? visibleColumnRange(columns, 0, INITIAL_VIEWPORT_WIDTH);
}

// ─── Body ───────────────────────────────────────────────────────────────────

const TableBody: React.FC<TableBodyProps> = (props) => {
  const {
    data,
    orderedColumns,
    columnGridIndexMap,
    columnOffsets,
    pinEdges,
    rowVirtualizer,
    measureRows,
    bodyGridRow,
    headerHeight,
    getRowKey,
    selectedKeys,
    expandedKeys,
    pinnedTopData = EMPTY,
    pinnedBottomData = EMPTY,
    onPinnedHeightChange,
    onTotalSizeChange,
    totalSizeCap = Infinity,
    editing,
  } = props;

  const { items: virtualItems, totalSize } = useVirtualItems(rowVirtualizer);
  const headerRows = props.headerRowCount ?? 1;
  const offsets = props.rowIndexOffsets;
  const rowIndexOffsets = useMemo(
    () => ({
      top: offsets?.top ?? headerRows,
      body: offsets?.body ?? headerRows,
      bottom: offsets?.bottom ?? headerRows,
    }),
    [offsets?.top, offsets?.body, offsets?.bottom, headerRows],
  );
  const [lazyCache] = useState<LazyCache>(() => new WeakMap());

  const firstDataColumnKey = useMemo(
    () => orderedColumns.find((c) => !isSystemKey(c.key))?.key,
    [orderedColumns],
  );

  const env = useMemo<BodyEnv>(
    () => ({
      rowHeight: props.rowHeight,
      dynamic: !!props.enableDynamicRowHeight,
      isLoading: !!props.isLoading,
      firstDataColumnKey,
      columnCount: orderedColumns.length,
      rowIndexOffsets: rowIndexOffsets,
      animate: !!props.enableRowAnimation,
      clickable: !!props.clickable,
      selection: props.selection,
      expansion: props.expansion,
      tree: props.tree,
      grouping: props.grouping,
      onEdit: editing?.onEdit,
      onEditComplete: editing?.onComplete,
      rowDrag: props.rowDrag,
      rowClassName: props.rowClassName,
      rowStyle: props.rowStyle,
      cellStyle: props.cellStyle,
      cellClassName: props.cellClassName,
      classNames: props.classNames,
      styles: props.styles,
      icons: props.icons,
      locale: props.locale ?? defaultLocale,
      lazyCache,
    }),
    [
      props.rowHeight,
      props.enableDynamicRowHeight,
      props.isLoading,
      firstDataColumnKey,
      orderedColumns.length,
      rowIndexOffsets,
      props.enableRowAnimation,
      props.clickable,
      props.selection,
      props.expansion,
      props.tree,
      props.grouping,
      editing?.onEdit,
      editing?.onComplete,
      props.rowDrag,
      props.rowClassName,
      props.rowStyle,
      props.cellStyle,
      props.cellClassName,
      props.classNames,
      props.styles,
      props.icons,
      props.locale,
      lazyCache,
    ],
  );

  const allSlots = useMemo<CellSlot[]>(
    () =>
      orderedColumns.map((col) => {
        const pinned = col.pinned || false;
        return {
          col,
          gridColumn: columnGridIndexMap.get(col.key) ?? 1,
          pinned,
          offset: pinned ? columnOffsets.get(col.key) : undefined,
          edge: col.key === pinEdges.left ? "left" : col.key === pinEdges.right ? "right" : undefined,
          system: isSystemKey(col.key),
        };
      }),
    [orderedColumns, columnGridIndexMap, columnOffsets, pinEdges],
  );

  const colRange = useColumnRange(rowVirtualizer, orderedColumns, !!props.enableColumnVirtualization);
  const slots = useMemo(
    () => (colRange ? allSlots.filter((s, i) => s.pinned || (i >= colRange.start && i <= colRange.end)) : allSlots),
    [allSlots, colRange],
  );

  const reportSize = useLatest(onTotalSizeChange);
  const cappedSize = Math.min(totalSize, totalSizeCap);
  useIsomorphicLayoutEffect(() => {
    reportSize.current?.(cappedSize);
  }, [cappedSize]);

  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const reportPinned = useLatest(onPinnedHeightChange);
  const hasTop = pinnedTopData.length > 0;
  const hasBottom = pinnedBottomData.length > 0;
  useIsomorphicLayoutEffect(() => {
    const report = () =>
      reportPinned.current?.(topRef.current?.offsetHeight ?? 0, bottomRef.current?.offsetHeight ?? 0);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    if (topRef.current) ro.observe(topRef.current);
    if (bottomRef.current) ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, [hasTop, hasBottom]);

  const editingCell = editing?.cell ?? null;
  const measure = measureRows ? rowVirtualizer.measureElement : undefined;

  const renderRow = (record: DataRecord, index: number, section: Section, item?: VirtualItem) => {
    const rowKey = getRowKey(record, index);
    return (
      <Row
        key={`${section}:${rowKey}`}
        record={record}
        index={index}
        section={section}
        rowKey={rowKey}
        top={item?.start}
        isSelected={!!selectedKeys?.has(rowKey)}
        isExpanded={!!expandedKeys?.has(rowKey)}
        editingColumnKey={editingCell?.rowKey === rowKey ? editingCell.columnKey : null}
        measure={item ? measure : undefined}
        treeMeta={props.treeMeta?.get(record)}
        slots={slots}
        env={env}
      />
    );
  };

  if (orderedColumns.length === 0) return null;

  const overlay: CSSProperties = {
    gridColumn: "1 / -1",
    gridRow: bodyGridRow,
    position: "relative",
    zIndex: Z_PINNED_ROWS,
    pointerEvents: "none",
    minWidth: 0,
  };

  return (
    <>
      <div
        role="rowgroup"
        data-bt-body=""
        style={{
          gridColumn: "1 / -1",
          gridRow: bodyGridRow,
          position: "relative",
          height: totalSize,
          minWidth: 0,
        }}
      >
        {virtualItems.map((item) => {
          const record = data[item.index];
          return record == null ? null : renderRow(record, item.index, "body", item);
        })}
      </div>

      {hasTop && (
        <div style={overlay}>
          <div
            ref={topRef}
            role="rowgroup"
            style={{
              position: "sticky",
              top: headerHeight,
              pointerEvents: "auto",
              boxShadow: "0 2px 6px -1px rgba(0,0,0,0.08)",
            }}
          >
            {pinnedTopData.map((record, i) => renderRow(record, i, "top"))}
          </div>
        </div>
      )}

      {hasBottom && (
        <div style={{ ...overlay, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <div
            ref={bottomRef}
            role="rowgroup"
            style={{
              position: "sticky",
              bottom: 0,
              pointerEvents: "auto",
              boxShadow: "0 -2px 6px -1px rgba(0,0,0,0.08)",
            }}
          >
            {pinnedBottomData.map((record, i) => renderRow(record, i, "bottom"))}
          </div>
        </div>
      )}
    </>
  );
};

const EMPTY: DataRecord[] = [];

TableBody.displayName = "TableBody";

export default TableBody;
