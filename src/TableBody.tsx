"use client";

import type { VirtualItem, Virtualizer } from "@tanstack/react-virtual";
import React, {
  CSSProperties,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { ClassNamesTypes, StylesTypes } from "./BoltTable";
import { useIsomorphicLayoutEffect } from "./hooks";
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
export const TREE_LEVEL = "__bt_tree_level__";
export const TREE_HAS_CHILDREN = "__bt_tree_has_children__";
export const TREE_EXPANDED = "__bt_tree_expanded__";

export interface TableBodyProps {
  /** Rows for the virtualized section (current page, shimmer rows or group headers). */
  data: DataRecord[];
  /** Columns to render, in visual order (a subset when column virtualization is on). */
  orderedColumns: ColumnType<DataRecord>[];
  /** Column key → 1-based CSS grid column index in the full grid. */
  columnGridIndexMap: Map<string, number>;
  /** Column key → sticky offset in px for pinned columns. */
  columnOffsets: Map<string, number>;
  /** Keys of the outermost pinned columns (draw a divider on their inner edge). */
  pinEdges: { left?: string; right?: string };
  gridTemplateColumns: string;
  scrollAreaWidth: number;
  rowVirtualizer: Virtualizer<HTMLDivElement, Element>;
  /** Attach the virtualizer's measurement observer to rows (dynamic heights / expanded rows). */
  measureRows: boolean;
  bodyGridRow: number;
  headerHeight: number;
  rowHeight: number;
  enableDynamicRowHeight?: boolean;
  isLoading?: boolean;
  getRowKey: (record: DataRecord, index: number) => string;
  selectedKeys?: ReadonlySet<string>;
  expandedKeys?: ReadonlySet<string>;
  pinnedTopData?: DataRecord[];
  pinnedBottomData?: DataRecord[];
  onPinnedHeightChange?: (top: number, bottom: number) => void;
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
  /** Number of header rows, for `aria-rowindex`. */
  headerRowCount?: number;
}

type Section = "body" | "top" | "bottom";

interface BodyContextValue extends TableBodyProps {
  firstDataColumnKey?: string;
  locale: BoltTableLocale;
}

const BodyContext = createContext<BodyContextValue | null>(null);
const useBody = () => useContext(BodyContext)!;

const SHIMMER_WIDTHS = [55, 70, 45, 80, 60, 50, 75, 65, 40, 72];
export const Z_PINNED_CELL = 1;
const Z_PINNED_ROWS = 5;

const ALIGN: Record<string, CSSProperties["justifyContent"]> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

// ─── Value formatting ───────────────────────────────────────────────────────

/** Renders raw cell values safely (booleans, dates and objects would otherwise render blank or crash). */
function formatValue(value: unknown): React.ReactNode {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean" || typeof value === "bigint") return String(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toLocaleString();
  if (React.isValidElement(value)) return value;
  if (Array.isArray(value)) return value.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ");
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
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
  const initialDraft =
    editorType === "date"
      ? toDateInputValue(value)
      : editorType === "select"
        ? String(Math.max(0, options.findIndex((o) => Object.is(o.value, value) || String(o.value) === String(value))))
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
    if (changed && column.dataIndex) onEdit(next, record, column.dataIndex, rowIndex);
    onComplete();
  };

  const commitDraft = (raw: string) => {
    let next: unknown = raw;
    if (editorType === "select") next = options[Number(raw)]?.value;
    else if (editorType === "number" || (typeof value === "number" && editorType === "text")) {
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

/** Resolves `column.lazyLoad` for one cell, showing a shimmer until it settles. */
function LazyCellValue({
  column,
  record,
  rowIndex,
}: {
  column: ColumnType<DataRecord>;
  record: DataRecord;
  rowIndex: number;
}) {
  const [state, setState] = useState<{ loaded: boolean; value: unknown }>({ loaded: false, value: undefined });
  const lazyLoad = column.lazyLoad!;
  useEffect(() => {
    let cancelled = false;
    setState({ loaded: false, value: undefined });
    lazyLoad(record).then(
      (value) => !cancelled && setState({ loaded: true, value }),
      () => !cancelled && setState({ loaded: true, value: undefined }),
    );
    return () => {
      cancelled = true;
    };
  }, [lazyLoad, record]);
  if (!state.loaded) return <div data-bt-shimmer="" style={{ width: "60%", height: 14 }} />;
  return <>{renderContent(column, state.value, record, rowIndex)}</>;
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

interface CellLayout {
  gridColumn: number;
  pinned: "left" | "right" | false;
  offset?: number;
  edge?: "left" | "right";
}

function cellBaseStyle(
  ctx: BodyContextValue,
  col: ColumnType<DataRecord>,
  layout: CellLayout,
): CSSProperties {
  const style: CSSProperties = {
    gridColumn: layout.gridColumn,
    gridRow: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: isSystemKey(col.key) ? "center" : ALIGN[col.align ?? "left"],
    textAlign: col.align ?? "left",
    minWidth: 0,
    overflow: "hidden",
    boxSizing: "border-box",
    padding: isSystemKey(col.key) ? 0 : ctx.enableDynamicRowHeight ? "6px 8px" : "0 8px",
    borderBottom: `1px solid ${v("border")}`,
  };
  if (layout.pinned) {
    style.position = "sticky";
    style.zIndex = Z_PINNED_CELL;
    if (layout.pinned === "left") style.left = layout.offset ?? 0;
    else style.right = layout.offset ?? 0;
  }
  if (layout.edge === "left") style.boxShadow = `inset -1px 0 0 ${v("border")}`;
  else if (layout.edge === "right") style.boxShadow = `inset 1px 0 0 ${v("border")}`;
  return style;
}

function Cell({
  col,
  layout,
  record,
  rowKey,
  rowIndex,
  isSelected,
  isExpanded,
  isEditing,
  shimmer,
}: {
  col: ColumnType<DataRecord>;
  layout: CellLayout;
  record: DataRecord;
  rowKey: string;
  rowIndex: number;
  isSelected: boolean;
  isExpanded: boolean;
  isEditing: boolean;
  shimmer: boolean;
}) {
  const ctx = useBody();
  const { classNames, styles, locale } = ctx;
  const system = isSystemKey(col.key);
  const extraClass = !shimmer && !system ? ctx.cellClassName?.(record, col) : undefined;
  const extraStyle = !shimmer && !system ? ctx.cellStyle?.(record, col) : undefined;

  const style: CSSProperties = {
    ...cellBaseStyle(ctx, col, layout),
    ...(system ? undefined : col.style),
    ...(layout.pinned ? styles?.pinnedCell : undefined),
    ...styles?.cell,
    ...extraStyle,
  };
  if (isEditing) style.boxShadow = `inset 0 0 0 2px ${v("accent")}`;

  let content: React.ReactNode;
  if (shimmer) {
    content = system ? (
      <div data-bt-shimmer="" style={{ width: 16, height: 16, borderRadius: 3 }} />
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
  } else if (col.key === SELECT_KEY && ctx.selection) {
    const sel = ctx.selection;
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
  } else if (col.key === EXPAND_KEY && ctx.expansion) {
    const exp = ctx.expansion;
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
        const custom = isExpanded ? ctx.icons?.chevronDown : ctx.icons?.chevronRight;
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
  } else if (col.key === DRAG_KEY && ctx.rowDrag) {
    const drag = ctx.rowDrag;
    if (drag.isDraggable(record)) {
      content = (
        <span
          data-bt-interactive=""
          title={locale.dragRow}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.onStart(rowIndex, e);
          }}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
            cursor: "grab",
            touchAction: "none",
            color: v("textMuted"),
          }}
        >
          {ctx.icons?.gripVertical ?? <GripVerticalIcon style={{ width: 12, height: 12 }} />}
        </span>
      );
    }
  } else {
    const value = record[fieldOf(col)];
    const editing = isEditing && ctx.editing && !!col.editable && !col.render;
    const treeCol = ctx.tree && col.key === ctx.firstDataColumnKey;
    const level = treeCol ? Number(record[TREE_LEVEL] ?? 0) : 0;
    const hasChildren = !!treeCol && record[TREE_HAS_CHILDREN] === true;
    const treeExpanded = !!treeCol && record[TREE_EXPANDED] === true;

    const inner = editing ? (
      <EditableCell
        value={value}
        record={record}
        column={col}
        rowIndex={rowIndex}
        onEdit={ctx.editing!.onEdit}
        onComplete={ctx.editing!.onComplete}
      />
    ) : col.lazyLoad ? (
      <LazyCellValue column={col} record={record} rowIndex={rowIndex} />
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
              paddingLeft: level * ctx.tree!.indentSize,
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
                  ctx.tree!.onToggle(rowKey);
                }}
                style={{ ...TOGGLE_BUTTON, color: v("textMuted") }}
              >
                {ctx.tree!.expandIcon?.(treeExpanded, record, level) ?? <Chevron expanded={treeExpanded} />}
              </button>
            ) : (
              <span style={{ width: 20, flexShrink: 0 }} />
            )}
          </span>
        )}
        {editing ? (
          <div style={{ flex: "1 1 auto", minWidth: 0, alignSelf: "stretch", display: "flex", alignItems: "center" }}>
            {inner}
          </div>
        ) : (
          <div
            data-bt-cell-content=""
            style={{
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: ctx.enableDynamicRowHeight ? "normal" : "nowrap",
              overflowWrap: ctx.enableDynamicRowHeight ? "anywhere" : undefined,
            }}
          >
            {inner}
          </div>
        )}
      </>
    );
  }

  return (
    <div
      role="gridcell"
      aria-colindex={layout.gridColumn}
      data-bt-cell=""
      data-column-key={col.key}
      data-bt-pinned={layout.pinned || undefined}
      className={cx(
        !system && col.className,
        classNames?.cell,
        layout.pinned && classNames?.pinnedCell,
        extraClass,
      )}
      style={style}
    >
      {content}
    </div>
  );
}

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
}: RowProps) {
  const ctx = useBody();
  const { classNames, styles, rowHeight } = ctx;
  const shimmer = !!ctx.isLoading || isShimmerRow(record);
  const virtual = top !== undefined;

  const positioning: CSSProperties = virtual
    ? {
        position: "absolute",
        top,
        left: 0,
        width: "100%",
        ...(ctx.enableRowAnimation ? { transition: "top 0.2s ease" } : null),
      }
    : { position: "relative", width: "100%" };

  if (isGroupHeader(record)) {
    return <GroupRow record={record} index={index} rowKey={rowKey} positioning={positioning} measure={measure} />;
  }

  let rowCls: string | undefined;
  let rowSty: CSSProperties | undefined;
  if (!shimmer) {
    try {
      rowCls = ctx.rowClassName?.(record, index);
    } catch (err) {
      warnOnce("rowClassName", `rowClassName threw: ${String(err)}`);
    }
    try {
      rowSty = ctx.rowStyle?.(record, index);
    } catch (err) {
      warnOnce("rowStyle", `rowStyle threw: ${String(err)}`);
    }
  }
  const [restStyle, rowBg] = splitRowStyle(rowSty);
  const expanded = isExpanded && !shimmer && !!ctx.expansion && ctx.expansion.canExpand(record);

  let expandedContent: React.ReactNode = null;
  if (expanded) {
    try {
      expandedContent = ctx.expansion!.render(record, index);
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
      aria-rowindex={section === "body" ? (ctx.headerRowCount ?? 1) + index + 1 : undefined}
      aria-selected={ctx.selection && !shimmer ? isSelected : undefined}
      aria-expanded={ctx.expansion && !shimmer && ctx.expansion.canExpand(record) ? expanded : undefined}
      className={cx(classNames?.row, section !== "body" && classNames?.pinnedRow, rowCls)}
      style={{
        ...positioning,
        display: "grid",
        gridTemplateColumns: ctx.gridTemplateColumns,
        gridTemplateRows: ctx.enableDynamicRowHeight
          ? `minmax(${rowHeight}px, auto) auto`
          : `${rowHeight}px auto`,
        ...styles?.row,
        ...(section !== "body" ? styles?.pinnedRow : undefined),
        ...restStyle,
        ...(rowBg ? ({ "--bt-row-bg": rowBg } as CSSProperties) : undefined),
      }}
    >
      {ctx.orderedColumns.map((col) => {
        const pinned = col.pinned || false;
        return (
          <Cell
            key={col.key}
            col={col}
            layout={{
              gridColumn: ctx.columnGridIndexMap.get(col.key) ?? 1,
              pinned,
              offset: pinned ? ctx.columnOffsets.get(col.key) : undefined,
              edge:
                col.key === ctx.pinEdges.left ? "left" : col.key === ctx.pinEdges.right ? "right" : undefined,
            }}
            record={record}
            rowKey={rowKey}
            rowIndex={index}
            isSelected={isSelected}
            isExpanded={isExpanded}
            isEditing={editingColumnKey === col.key}
            shimmer={shimmer}
          />
        );
      })}
      {expanded && (
        <div style={{ gridColumn: "1 / -1", gridRow: 2, minWidth: 0 }}>
          <div
            className={classNames?.expandedRow}
            style={{
              position: "sticky",
              left: 0,
              zIndex: Z_PINNED_CELL + 1,
              width: ctx.scrollAreaWidth > 0 ? ctx.scrollAreaWidth : "100%",
              boxSizing: "border-box",
              padding: 20,
              overflow: "auto",
              backgroundColor: v("expandedRowBg"),
              borderBottom: `1px solid ${v("border")}`,
              ...(ctx.expansion!.maxHeight ? { maxHeight: ctx.expansion!.maxHeight } : null),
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
}: {
  record: DataRecord & GroupHeaderRecord;
  index: number;
  rowKey: string;
  positioning: CSSProperties;
  measure?: (el: Element | null) => void;
}) {
  const ctx = useBody();
  const { classNames, styles, grouping } = ctx;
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
      aria-rowindex={(ctx.headerRowCount ?? 1) + index + 1}
      aria-expanded={!collapsed}
      style={{ ...positioning, height: ctx.enableDynamicRowHeight ? undefined : ctx.rowHeight, minHeight: ctx.rowHeight }}
    >
      <div
        role="gridcell"
        aria-colspan={ctx.orderedColumns.length}
        className={classNames?.groupHeader}
        onClick={toggle}
        style={{
          height: "100%",
          minHeight: ctx.rowHeight,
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
            width: ctx.scrollAreaWidth > 0 ? ctx.scrollAreaWidth : "100%",
            height: "100%",
            minHeight: ctx.rowHeight,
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
            aria-label={collapsed ? ctx.locale.expandRow : ctx.locale.collapseRow}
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

// ─── Body ───────────────────────────────────────────────────────────────────

const TableBody: React.FC<TableBodyProps> = (props) => {
  const {
    data,
    orderedColumns,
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
    editing,
  } = props;

  const firstDataColumnKey = useMemo(
    () => orderedColumns.find((c) => !isSystemKey(c.key))?.key,
    [orderedColumns],
  );
  const ctx = useMemo<BodyContextValue>(
    () => ({ ...props, firstDataColumnKey, locale: props.locale ?? defaultLocale }),
    // Rows only depend on these; `data`, selection and the virtualizer are passed per row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      orderedColumns,
      firstDataColumnKey,
      props.columnGridIndexMap,
      props.columnOffsets,
      props.pinEdges,
      props.gridTemplateColumns,
      props.scrollAreaWidth,
      props.rowHeight,
      props.enableDynamicRowHeight,
      props.isLoading,
      props.selection,
      props.expansion,
      props.tree,
      props.grouping,
      props.editing,
      props.rowDrag,
      props.rowClassName,
      props.rowStyle,
      props.cellStyle,
      props.cellClassName,
      props.classNames,
      props.styles,
      props.icons,
      props.locale,
      props.enableRowAnimation,
      props.headerRowCount,
    ],
  );

  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const reportRef = useRef(onPinnedHeightChange);
  reportRef.current = onPinnedHeightChange;
  const hasTop = pinnedTopData.length > 0;
  const hasBottom = pinnedBottomData.length > 0;
  useIsomorphicLayoutEffect(() => {
    const report = () =>
      reportRef.current?.(topRef.current?.offsetHeight ?? 0, bottomRef.current?.offsetHeight ?? 0);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    if (topRef.current) ro.observe(topRef.current);
    if (bottomRef.current) ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, [hasTop, hasBottom]);

  const totalSize = rowVirtualizer.getTotalSize();
  const virtualItems = rowVirtualizer.getVirtualItems();
  const editingCell = editing?.cell ?? null;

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
        measure={item && measureRows ? rowVirtualizer.measureElement : undefined}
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
    <BodyContext.Provider value={ctx}>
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
    </BodyContext.Provider>
  );
};

const EMPTY: DataRecord[] = [];

TableBody.displayName = "TableBody";

export default TableBody;
