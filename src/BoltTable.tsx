"use client";

import { measureElement as defaultMeasureElement } from "@tanstack/react-virtual";
import React, { CSSProperties, useCallback, useMemo, useRef, useState } from "react";

import { getAICellStyle, getAIRowStyle } from "./ai";
import { FilterBuilder, type FilterBuilderRule } from "./components/FilterBuilder";
import { Pagination, StatusBar } from "./components/Footer";
import {
  MenuDivider,
  MenuItem,
  Popover,
  PortalScopeContext,
  ScopedPortal,
  type PopoverAnchor,
  type PortalScope,
} from "./components/Menu";
import { AIPanels, MasterDetailPanel } from "./components/Panels";
import { Toolbar, type ColumnPickerEntry } from "./components/Toolbar";
import DraggableHeader, { Z_HEADER, Z_HEADER_PINNED } from "./DraggableHeader";
import {
  useEvent,
  useIsomorphicLayoutEffect,
  useLatest,
  useArrayMemo,
  useRowVirtualizer,
  useStableValue,
  useSystemDark,
  useUnmountCleanup,
} from "./hooks";
import { type BoltTableIcons, CopyIcon, GripVerticalIcon, PencilIcon, PinIcon, PinOffIcon } from "./icons";
import { defaultLocale, type BoltTableLocale } from "./locale";
import ResizeOverlay, { type ResizeOverlayHandle } from "./ResizeOverlay";
import { buildStylesheet } from "./stylesheet";
import TableBody, {
  isGroupHeader,
  isShimmerRow,
  type BodyEditing,
  type BodyExpansion,
  type BodyGrouping,
  type BodyRowDrag,
  type BodySelection,
  type BodyTree,
  type TreeMeta,
} from "./TableBody";
import { themeToStyle, v, type BoltTableThemeOverrides } from "./theme";
import type {
  AIResponse,
  BoltTableAIConfig,
  ColumnContextMenuItem,
  ColumnPersistenceConfig,
  ColumnType,
  ConditionalFormatRule,
  DataMode,
  DataRecord,
  ExpandableConfig,
  PaginationType,
  RowGroupingConfig,
  RowPinningConfig,
  RowSelectionConfig,
  SortDirection,
  TreeDataConfig,
} from "./types";
import { useAI } from "./useAI";
import { DEFAULT_COLUMN_WIDTH, MIN_COLUMN_WIDTH, useColumnState, type Pin } from "./useColumnState";
import {
  DRAG_KEY,
  EXPAND_KEY,
  SELECT_KEY,
  columnLabel,
  computeAggregate,
  copyText,
  cssEscape,
  fieldOf,
  isInteractiveTarget,
  isPlainColor,
  isSystemKey,
  matchColumnFilter,
  matchOperator,
  sortRows,
  valueToText,
  warnOnce,
  type SortEntry,
} from "./utils";

/** `T` can be any object type — including TypeScript `interface`s, which don't satisfy `Record<string, unknown>`. */
export interface BoltTableProps<T extends object = DataRecord> {
  /** Column definitions controlling what columns are shown, their order, width, pinning, sort/filter, and rendering. */
  readonly columns: ColumnType<T>[];

  /** The row data to display. Each element corresponds to one table row. */
  readonly data: T[];

  /** Height of each row in pixels (the minimum height when `enableDynamicRowHeight` is on). Defaults to `40`. */
  readonly rowHeight?: number;

  /** Estimated height (px) for expanded row content, used before actual measurement. */
  readonly expandedRowHeight?: number;

  /** Max height in pixels for expanded row panels. Scrolls when exceeded. */
  readonly maxExpandedRowHeight?: number;

  /**
   * Primary color for interactive elements (sort indicators, selected rows, checkboxes, etc.).
   * Every accent-derived color follows it unless overridden in `themeOverrides`. Any CSS color works.
   */
  readonly accentColor?: string;

  /**
   * Color scheme for the table.
   * - `"auto"` (default): follows the system preference.
   * - `"dark"` / `"light"`: forces that palette.
   */
  readonly theme?: "auto" | "dark" | "light";

  /**
   * Per-token color overrides on top of the light/dark palette (e.g. `{ headerBg: "#111", rowSelectedBg: "…" }`).
   * Tokens can also be set from CSS via `--bt-*` custom properties on the wrapper's class.
   */
  readonly themeOverrides?: BoltTableThemeOverrides;

  /** Translations for every built-in string. */
  readonly locale?: Partial<BoltTableLocale>;

  /** Additional CSS class name applied to the outermost wrapper div. */
  readonly className?: string;

  /** Granular CSS class name overrides for specific parts of the table. */
  readonly classNames?: ClassNamesTypes;

  /** Inline style overrides for specific parts of the table. */
  readonly styles?: StylesTypes;

  /** @deprecated Use `icons.gripVertical` instead. */
  readonly gripIcon?: React.ReactNode;

  /** Custom icon overrides for the table's built-in icons. */
  readonly icons?: BoltTableIcons;

  /** When true, the drag grip icon is hidden from all column headers. */
  readonly hideGripIcon?: boolean;

  /**
   * Pagination configuration for the footer, or `false` to disable pagination.
   * When omitted, pagination turns on automatically for more than 15 rows (unless `onEndReached` is set).
   */
  readonly pagination?: PaginationType | false;

  /** Called when the page or page size changes (including resets to page 1 after filtering). */
  readonly onPaginationChange?: (page: number, pageSize: number) => void;

  /** Called when the user finishes resizing a column. */
  readonly onColumnResize?: (columnKey: string, newWidth: number) => void;

  /** Called after the user drops a column header into a new position. */
  readonly onColumnOrderChange?: (newOrder: string[]) => void;

  /** Called when the user pins or unpins a column. */
  readonly onColumnPin?: (columnKey: string, pinned: "left" | "right" | false) => void;

  /** Called when the user hides or shows a column. */
  readonly onColumnHide?: (columnKey: string, hidden: boolean) => void;

  /** Number of skeleton rows shown while loading without pagination. Defaults to `15`. */
  readonly loadingCellsCount?: number;

  /** Determines the unique key for each row: a property name, a function, or a number/symbol property key. Defaults to `"id"`. */
  readonly rowKey?: string | ((record: T) => string) | number | symbol;

  /** Expandable row configuration. Prepends an expand toggle column when provided. */
  readonly expandable?: ExpandableConfig<T>;

  /** Row selection configuration. Prepends a checkbox/radio column when provided. */
  readonly rowSelection?: RowSelectionConfig<T>;

  /** Row pinning configuration. Pass `true` for internal state management, or an object for controlled mode. */
  readonly rowPinning?: RowPinningConfig | boolean;

  /** Called when the user pins or unpins a row via the cell context menu. */
  readonly onRowPin?: (rowKey: React.Key, pinned: "top" | "bottom" | false) => void;

  /** Called when the user scrolls near the bottom of the table (or when the data doesn't fill it). Use for infinite scroll. */
  readonly onEndReached?: () => void;

  /** How many rows from the end of the list should trigger onEndReached. */
  readonly onEndReachedThreshold?: number;

  /** When true and data is empty, shows shimmer skeleton rows. With data, appends shimmer rows at bottom. */
  readonly isLoading?: boolean;

  /** Where sorting happens. Defaults to `"server"` when `onSortChange` is provided, otherwise `"client"`. */
  readonly sortMode?: DataMode;

  /** Where column filters and the global search are applied. Defaults to `"server"` when `onFilterChange` is provided, otherwise `"client"`. */
  readonly filterMode?: DataMode;

  /** Whether `data` is the full dataset (`"client"`) or one page from your server (`"server"`). Defaults to `"server"` when `pagination.total` exceeds `data.length`. */
  readonly paginationMode?: DataMode;

  /** Called when the user changes sort direction. */
  readonly onSortChange?: (columnKey: string, direction: SortDirection) => void;

  /** Enable sorting by multiple columns simultaneously. Hold Shift while clicking a header to add columns. */
  readonly multiSort?: boolean;

  /** Called when the multi-sort state changes. Only fires when `multiSort` is true. */
  readonly onMultiSortChange?: (sorts: ReadonlyArray<{ columnKey: string; direction: SortDirection }>) => void;

  /** Called when the user applies or clears a column filter. */
  readonly onFilterChange?: (filters: Record<string, string>) => void;

  /** Custom items to append to the column header right-click context menu. */
  readonly columnContextMenuItems?: ColumnContextMenuItem[];

  /** @deprecated Ignored — the table fills a parent with its own height and otherwise sizes to its content (max 10 rows). */
  readonly autoHeight?: boolean;

  /** When true, renders a full shimmer skeleton layout. */
  readonly layoutLoading?: boolean;

  /** Custom React node to render when the table has no data and is not loading. */
  readonly emptyRenderer?: React.ReactNode;

  /** Declarative conditional formatting rules. */
  readonly conditionalFormatting?: ConditionalFormatRule<T>[];

  /** Group rows by a column value, with collapsible headers and optional aggregations. */
  readonly rowGrouping?: RowGroupingConfig<T>;

  /** Display data as a tree hierarchy. */
  readonly treeData?: TreeDataConfig<T>;

  /** Show an advanced filter builder button in the toolbar (client-side filtering only). */
  readonly enableFilterBuilder?: boolean;

  /** Render a detail panel below the table when a row is clicked. */
  readonly masterDetail?: (record: T, close: () => void) => React.ReactNode;

  /** Returns a CSS class name for a given row. */
  readonly rowClassName?: (record: T, index: number) => string;

  /** Returns inline CSS styles for a given row. A plain background color also tints pinned cells. */
  readonly rowStyle?: (record: T, index: number) => React.CSSProperties;

  /** When true, removes the filter option from all header column context menus. */
  readonly disabledFilters?: boolean;

  /** Called after a cell value is copied to the clipboard via the context menu. */
  readonly onCopy?: (text: string, columnKey: string, record: T, rowIndex: number) => void;

  /**
   * Server-side pagination: keep showing pinned rows after navigating to a page whose `data` doesn't contain them.
   * (With client-side pagination pinned rows are always visible.)
   */
  readonly keepPinnedRowsAcrossPages?: boolean;

  /** Called when a user finishes editing an editable cell. */
  readonly onEdit?: (value: unknown, record: T, dataIndex: string, rowIndex: number) => void;

  /** Called when a row is clicked. When provided, rows show a pointer cursor. */
  readonly onRowClick?: (record: T, index: number, event: React.MouseEvent) => void;

  /**
   * Only render the cells of columns scrolled into view (headers always render).
   * Defaults to on for tables with more than 30 visible columns, unless `enableDynamicRowHeight` is set
   * (row heights would change as columns scroll in). Pass `false` to always render every column.
   */
  readonly enableColumnVirtualization?: boolean;

  /** Enable content-based row heights. Cell text wraps instead of truncating. */
  readonly enableDynamicRowHeight?: boolean;

  /** Persist column order/widths/visibility/pinning to localStorage. */
  readonly columnPersistence?: ColumnPersistenceConfig | false;

  /** Show the column picker button in the toolbar. Defaults to `true`. */
  readonly showColumnSettings?: boolean;

  /** Hide the global search input. Defaults to `false`. */
  readonly hideGlobalSearch?: boolean;

  /** Controlled global search value. */
  readonly globalSearchValue?: string;

  /** Called when the global search value changes. */
  readonly onGlobalSearchChange?: (value: string) => void;

  /** Extra content rendered in the toolbar between the search bar and the column-settings button. */
  readonly toolbarContent?: React.ReactNode;

  /** Extra content rendered on the right side of the toolbar. */
  readonly toolbarRight?: React.ReactNode;

  /** Label for the column-settings button. Defaults to "Columns". */
  readonly columnSettingsLabel?: React.ReactNode;

  /** Enable the AI assistant in the toolbar. Requires `onAIQuery` (recommended) or `aiConfig`. */
  readonly aiMode?: boolean;

  /** @deprecated Calls the AI provider from the browser with your API key. Use `onAIQuery` instead. */
  readonly aiConfig?: BoltTableAIConfig;

  /** AI query handler (call your server here). Return an `AIResponse` with operations to apply. */
  readonly onAIQuery?: (query: string, context: { data: T[]; columns: ColumnType<T>[] }) => Promise<AIResponse>;

  /** Called after the AI applies operations. */
  readonly onAIResponse?: (response: AIResponse) => void;

  /** Placeholder text for the AI search bar. */
  readonly aiPlaceholder?: string;

  /** Label for the AI button. Defaults to "Ask AI". */
  readonly aiButtonLabel?: React.ReactNode;

  /** Animate row positions when data changes (sort, filter, reorder). */
  readonly enableRowAnimation?: boolean;

  /** Show a status bar at the bottom of the table. */
  readonly showStatusBar?: boolean;

  /** Custom renderer for the status bar. */
  readonly statusBarContent?: (info: {
    totalRows: number;
    filteredRows: number;
    selectedRows: number;
    currentPage: number;
    pageSize: number;
  }) => React.ReactNode;

  /** Returns a textual analysis of the data for the "Insights" button. Falls back to `aiConfig` if not provided. */
  readonly onAIInsights?: (data: T[], columns: ColumnType<T>[]) => Promise<string>;

  /** Returns a chart for the "Chart" button. The button only appears when this is provided. */
  readonly onAIChart?: (data: T[], columns: ColumnType<T>[]) => Promise<React.ReactNode>;

  /** Enable row drag-and-drop reordering. Requires `onRowReorder`. Rows can't be dragged while the table is sorted. */
  readonly rowDragEnabled?: boolean;

  /**
   * Called when the user drops a row. Indices refer to positions in your `data` array, so
   * `arrayMove(data, fromIndex, toIndex)` is always correct — even when sorted, filtered or paginated.
   */
  readonly onRowReorder?: (fromIndex: number, toIndex: number) => void;
}

export interface ClassNamesTypes {
  /** Applied to the outermost wrapper div. */
  wrapper?: string;
  /** Applied to all column header cells. */
  header?: string;
  /** Applied to all body cells. */
  cell?: string;
  /** Applied to each row element. */
  row?: string;
  /** Applied to the floating drag overlay header while dragging a column. */
  dragHeader?: string;
  /** Applied additionally to pinned column header cells. */
  pinnedHeader?: string;
  /** Applied additionally to pinned column body cells. */
  pinnedCell?: string;
  /** Applied to the expanded row content panel. */
  expandedRow?: string;
  /** Applied to each pinned row. */
  pinnedRow?: string;
  /** Applied to the toolbar. */
  toolbar?: string;
  /** Applied to the global search input. */
  searchInput?: string;
  /** Applied to the status bar. */
  statusBar?: string;
  /** Applied to the filter builder drawer. */
  filterDrawer?: string;
  /** Applied to the AI input bar. */
  aiBar?: string;
  /** Applied to the master-detail panel. */
  masterDetailPanel?: string;
  /** Applied to group header rows. */
  groupHeader?: string;
  /** Applied to the empty state container. */
  emptyState?: string;
  /** Applied to the pagination footer. */
  pagination?: string;
  /** Applied to all pagination buttons. */
  paginationButton?: string;
  /** Applied additionally to the active page button. */
  paginationActiveButton?: string;
  /** Applied to the page-size select. */
  paginationSelect?: string;
  /** Applied to the "X–Y of Z" text. */
  paginationInfo?: string;
}

export interface StylesTypes {
  /** Inline styles for the outermost wrapper div. A plain `background`/`backgroundColor` also becomes the theme background. */
  wrapper?: CSSProperties;
  /** Inline styles for all column header cells. */
  header?: CSSProperties;
  /** Inline styles for all body cells. */
  cell?: CSSProperties;
  /** Inline styles for each row element. */
  row?: CSSProperties;
  /** Inline styles for the drag overlay header. */
  dragHeader?: CSSProperties;
  /** Inline styles for pinned column header cells. */
  pinnedHeader?: CSSProperties;
  /** Inline styles for pinned column body cells. */
  pinnedCell?: CSSProperties;
  /** Inline styles for the expanded row content panel. */
  expandedRow?: CSSProperties;
  /** Inline styles for pinned rows. */
  pinnedRow?: CSSProperties;
  /** Background of pinned rows. Shortcut for `themeOverrides.pinnedRowBg` (falls back to `pinnedBg`). */
  pinnedRowBg?: string;
  /** `backgroundColor` sets the hovered-row color. Shortcut for `themeOverrides.rowHoverBg`. */
  rowHover?: CSSProperties;
  /** `backgroundColor` sets the selected-row color. Shortcut for `themeOverrides.rowSelectedBg`. */
  rowSelected?: CSSProperties;
  /** Background of pinned columns. Shortcut for `themeOverrides.pinnedColumnBg`. */
  pinnedBg?: string;
  /** Inline styles applied to built-in context menu items. */
  contextMenuItem?: CSSProperties;
  /** Inline styles for the toolbar. */
  toolbar?: CSSProperties;
  /** Inline styles for the global search input. */
  searchInput?: CSSProperties;
  /** Inline styles for the status bar. */
  statusBar?: CSSProperties;
  /** Inline styles for the filter builder drawer. */
  filterDrawer?: CSSProperties;
  /** Inline styles for the AI input bar. */
  aiBar?: CSSProperties;
  /** Inline styles for the master-detail panel. */
  masterDetailPanel?: CSSProperties;
  /** Inline styles for group header rows. */
  groupHeader?: CSSProperties;
  /** Inline styles for the empty state container. */
  emptyState?: CSSProperties;
  /** Inline styles for the pagination footer. */
  pagination?: CSSProperties;
  /** Inline styles for all pagination buttons. */
  paginationButton?: CSSProperties;
  /** Inline styles for the active page button. */
  paginationActiveButton?: CSSProperties;
  /** Inline styles for the page-size select. */
  paginationSelect?: CSSProperties;
  /** Inline styles for the "X–Y of Z" text. */
  paginationInfo?: CSSProperties;
}

// ─── Constants ──────────────────────────────────────────────────────────────

const HEADER_ROW_HEIGHT = 36;
const DEFAULT_PAGE_SIZE = 15;
const MAX_AUTO_ROWS = 10;
const INFINITE_SHIMMER_COUNT = 5;
/** Visible column count above which column virtualization turns on by default. */
const AUTO_COLUMN_VIRTUALIZATION = 30;
const AUTOSCROLL_EDGE = 40;
const AUTOSCROLL_SPEED = 14;
const EMPTY_CLASSNAMES: ClassNamesTypes = {};
const EMPTY_STYLES: StylesTypes = {};
const EMPTY_ROWS: never[] = [];
const indexItemKey = (index: number) => index;
const EMPTY_KEY_SET: ReadonlySet<string> = new Set();

const SYSTEM_COLUMNS: Record<string, ColumnType<DataRecord>> = {
  [DRAG_KEY]: { key: DRAG_KEY, title: "", width: 36, pinned: "left" },
  [SELECT_KEY]: { key: SELECT_KEY, title: "", width: 48, pinned: "left" },
  [EXPAND_KEY]: { key: EXPAND_KEY, title: "", width: 40, pinned: "left" },
};

// ─── Row keys ───────────────────────────────────────────────────────────────

interface KeyIndex {
  /** Record object → unique string key (deduplicated). */
  keyOf: WeakMap<object, string>;
  /** Unique key → the key value your app uses (number/string), for callbacks. */
  rawOf: Map<string, React.Key>;
  /** Unique key → record (top-level rows and tree descendants). */
  recordOf: Map<string, DataRecord>;
  /** Unique key → index in the `data` prop (top-level rows only). */
  dataIndexOf: Map<string, number>;
}

function readRowKey(record: DataRecord, rowKey: BoltTableProps["rowKey"]): React.Key | null {
  let raw: unknown;
  try {
    raw =
      typeof rowKey === "function"
        ? rowKey(record)
        : (record as Record<PropertyKey, unknown>)[rowKey as PropertyKey];
  } catch {
    return null;
  }
  if (raw == null || (typeof raw === "number" && Number.isNaN(raw)) || raw === "") return null;
  return typeof raw === "number" || typeof raw === "string" ? raw : String(raw);
}

/**
 * Indexes `data` by row key. Indices refer to positions in the `data` prop as passed
 * (null entries included), so `onRowReorder` indices always match the caller's array.
 */
function buildKeyIndex(
  data: readonly unknown[],
  rowKey: BoltTableProps["rowKey"],
  childrenKey: string | null,
): KeyIndex {
  const index: KeyIndex = {
    keyOf: new WeakMap(),
    rawOf: new Map(),
    recordOf: new Map(),
    dataIndexOf: new Map(),
  };
  const add = (record: DataRecord, fallback: string, rawFallback: React.Key, dataIndex: number | null) => {
    if (index.keyOf.has(record)) {
      warnOnce("duplicate-record", "The same row object appears more than once in `data`; its rows share one key.");
    }
    const raw = readRowKey(record, rowKey);
    let key = raw != null ? String(raw) : fallback;
    if (index.recordOf.has(key)) {
      warnOnce("duplicate-key", `Duplicate row key "${key}". Row keys must be unique; check the \`rowKey\` prop.`);
      let n = 1;
      while (index.recordOf.has(`${key}__dup${n}`)) n++;
      key = `${key}__dup${n}`;
    }
    index.keyOf.set(record, key);
    index.rawOf.set(key, raw ?? rawFallback);
    index.recordOf.set(key, record);
    if (dataIndex != null) index.dataIndexOf.set(key, dataIndex);
    if (childrenKey) {
      const children = record[childrenKey];
      if (Array.isArray(children)) {
        children.forEach((child, j) => {
          if (child != null && typeof child === "object") add(child as DataRecord, `${key}__${j}`, `${key}__${j}`, null);
        });
      }
    }
    return key;
  };
  data.forEach((record, i) => {
    if (record != null && typeof record === "object") add(record as DataRecord, `__row_${i}`, i, i);
  });
  return index;
}

// ─── Row predicates (shared by flat and tree data) ────────────────────────────

/** Global-search match: any of `fields` contains `needle` (already lowercased). */
function searchPredicate(needle: string, fields: string[]) {
  return (row: DataRecord) => {
    for (const f of fields) {
      const val = row[f];
      if (val != null && String(val).toLowerCase().includes(needle)) return true;
    }
    return false;
  };
}

/** Column filters AND the filter builder's rules, or null when nothing filters. A rule that throws keeps the row. */
function filterPredicate<T extends DataRecord>(
  columnFilters: Record<string, string>,
  builder: { rules: FilterBuilderRule[]; logic: "and" | "or" } | null,
  columnsByKey: ReadonlyMap<string, ColumnType<T>>,
): ((row: DataRecord) => boolean) | null {
  const keys = Object.keys(columnFilters);
  const cols = keys.map((key) => columnsByKey.get(key));
  const rules = builder?.rules.length
    ? builder.rules.map((rule) => {
        const col = columnsByKey.get(rule.column);
        return { ...rule, field: col ? fieldOf(col) : rule.column };
      })
    : null;
  if (keys.length === 0 && !rules) return null;
  const check = (row: DataRecord) => (rule: NonNullable<typeof rules>[number]) => {
    try {
      return matchOperator(rule.operator, row[rule.field], rule.value);
    } catch {
      return true;
    }
  };
  return (row) => {
    for (let i = 0; i < keys.length; i++) {
      try {
        if (!matchColumnFilter(cols[i], keys[i], columnFilters[keys[i]], row as T)) return false;
      } catch {
        /* a throwing filterFn keeps the row */
      }
    }
    if (!rules) return true;
    return builder!.logic === "or" ? rules.some(check(row)) : rules.every(check(row));
  };
}

// ─── Component ──────────────────────────────────────────────────────────────

/**
 * Public entry point. Accepts any object row type (interfaces included) and
 * delegates to the implementation, which works with string-indexable records.
 */
export default function BoltTable<T extends object = DataRecord>(props: BoltTableProps<T>) {
  return <BoltTableImpl {...(props as unknown as BoltTableProps<DataRecord>)} />;
}

function BoltTableImpl<T extends DataRecord = DataRecord>({
  columns: rawColumns,
  data: rawData,
  rowHeight = 40,
  expandedRowHeight = 200,
  maxExpandedRowHeight,
  accentColor,
  theme = "auto",
  themeOverrides,
  locale: localeOverrides,
  className,
  classNames: classNamesProp = EMPTY_CLASSNAMES,
  styles: stylesProp = EMPTY_STYLES,
  gripIcon,
  hideGripIcon,
  icons,
  pagination,
  onPaginationChange,
  onColumnResize,
  onColumnOrderChange,
  onColumnPin,
  onColumnHide,
  rowSelection,
  rowPinning,
  onRowPin,
  expandable,
  rowKey = "id",
  onEndReached,
  onEndReachedThreshold = 5,
  isLoading = false,
  sortMode: sortModeProp,
  filterMode: filterModeProp,
  paginationMode: paginationModeProp,
  onSortChange,
  multiSort = false,
  onMultiSortChange,
  onFilterChange,
  columnContextMenuItems,
  autoHeight,
  layoutLoading,
  emptyRenderer,
  rowClassName,
  rowStyle,
  conditionalFormatting,
  rowGrouping,
  treeData,
  masterDetail,
  enableFilterBuilder = false,
  disabledFilters,
  onCopy,
  keepPinnedRowsAcrossPages,
  onEdit,
  onRowClick,
  enableColumnVirtualization,
  enableDynamicRowHeight = false,
  columnPersistence = false,
  showColumnSettings = true,
  hideGlobalSearch = false,
  globalSearchValue,
  onGlobalSearchChange,
  toolbarContent,
  toolbarRight,
  columnSettingsLabel,
  aiMode = false,
  aiConfig,
  onAIQuery,
  onAIResponse,
  aiPlaceholder,
  aiButtonLabel,
  onAIInsights,
  onAIChart,
  enableRowAnimation = false,
  showStatusBar = false,
  statusBarContent,
  rowDragEnabled = false,
  onRowReorder,
  loadingCellsCount = 15,
}: BoltTableProps<T>) {
  // Inline `styles={{…}}` / `classNames={{…}}` objects are new on every parent render;
  // keep the previous ones while their contents are unchanged so memoized rows stay put.
  const styles = useStableValue(stylesProp);
  const classNames = useStableValue(classNamesProp);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  /** True for elements of this table — not of a table nested inside one of its rows. */
  const ownsElement = (el: Element | null | undefined) => !!el && el.closest('[role="grid"]') === gridRef.current;
  const resizeOverlayRef = useRef<ResizeOverlayHandle>(null);
  const dragCleanupRef = useUnmountCleanup();

  // ── Deprecations / mode inference ─────────────────────────────────────────
  if (gripIcon !== undefined) warnOnce("gripIcon", "`gripIcon` is deprecated; use `icons={{ gripVertical }}`.");
  if (autoHeight !== undefined) warnOnce("autoHeight", "`autoHeight` is deprecated and ignored.");
  const sortMode: DataMode = sortModeProp ?? (onSortChange ? "server" : "client");
  const filterMode: DataMode = filterModeProp ?? (onFilterChange ? "server" : "client");
  if (!sortModeProp && onSortChange)
    warnOnce("sortMode", '`onSortChange` without `sortMode` disables client-side sorting. Pass `sortMode="server"` (or `"client"` to keep sorting in the table) to make this explicit.');
  if (!filterModeProp && onFilterChange)
    warnOnce("filterMode", '`onFilterChange` without `filterMode` disables client-side column filters. Pass `filterMode="server"` (or `"client"`) to make this explicit.');
  // Explicit server filtering also hands the global search to the server; the inferred legacy mode kept it client-side.
  const clientSearch = filterModeProp !== "server";
  const builderAvailable = enableFilterBuilder && filterMode === "client";
  if (enableFilterBuilder && filterMode === "server")
    warnOnce("filterBuilderServer", "The filter builder only works with client-side filtering and is hidden in server filter mode.");

  const stableLocaleOverrides = useStableValue(localeOverrides);
  const locale = useMemo<BoltTableLocale>(
    () => (stableLocaleOverrides ? { ...defaultLocale, ...stableLocaleOverrides } : defaultLocale),
    [stableLocaleOverrides],
  );

  // ── Theme ─────────────────────────────────────────────────────────────────
  const rootId = React.useId();
  const systemDark = useSystemDark(theme === "auto");
  const isDark = theme === "dark" || (theme === "auto" && systemDark);
  const stylesheet = useMemo(() => buildStylesheet(rootId, isDark), [rootId, isDark]);

  const wrapperBg = styles.wrapper?.backgroundColor ?? styles.wrapper?.background;
  const themeVars = useMemo(
    () =>
      themeToStyle({
        ...(isPlainColor(wrapperBg) ? { background: wrapperBg } : null),
        ...(styles.pinnedBg ? { pinnedColumnBg: styles.pinnedBg } : null),
        ...(styles.pinnedRowBg || styles.pinnedBg ? { pinnedRowBg: styles.pinnedRowBg ?? styles.pinnedBg } : null),
        ...(styles.rowHover?.backgroundColor ? { rowHoverBg: String(styles.rowHover.backgroundColor) } : null),
        ...(styles.rowSelected?.backgroundColor
          ? {
              rowSelectedBg: String(styles.rowSelected.backgroundColor),
              rowSelectedHoverBg: String(styles.rowSelected.backgroundColor),
            }
          : null),
        ...(accentColor ? { accent: accentColor } : null),
        ...themeOverrides,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      wrapperBg,
      styles.pinnedBg,
      styles.pinnedRowBg,
      styles.rowHover?.backgroundColor,
      styles.rowSelected?.backgroundColor,
      accentColor,
      themeOverrides ? JSON.stringify(themeOverrides) : "",
    ],
  );
  const portalScope = useMemo<PortalScope>(
    () => ({
      rootId,
      style: { ...themeVars, colorScheme: isDark ? "dark" : "light" },
      getFontSource: () => wrapperRef.current,
    }),
    [rootId, themeVars, isDark],
  );

  // ── Parent height detection ───────────────────────────────────────────────
  // If removing the table from layout doesn't shrink its parent, the parent has
  // its own height and the table fills it; otherwise size to content.
  const [parentAvailableHeight, setParentAvailableHeight] = useState(0);
  useIsomorphicLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const parent = wrapper?.parentElement;
    if (!wrapper || !parent || typeof ResizeObserver === "undefined") return;
    let measuring = false;
    const measure = () => {
      if (measuring) return;
      measuring = true;
      const withTable = parent.clientHeight;
      const prevPosition = wrapper.style.position;
      const prevVisibility = wrapper.style.visibility;
      wrapper.style.position = "absolute";
      wrapper.style.visibility = "hidden";
      const withoutTable = parent.clientHeight;
      wrapper.style.position = prevPosition;
      wrapper.style.visibility = prevVisibility;
      const next = withoutTable >= withTable ? withoutTable : 0;
      setParentAvailableHeight((prev) => (prev === next ? prev : next));
      measuring = false;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  // ── Data & keys ───────────────────────────────────────────────────────────
  const data = useMemo<T[]>(
    () => (Array.isArray(rawData) ? rawData.filter((r): r is T => r != null && typeof r === "object") : EMPTY_ROWS),
    [rawData],
  );
  const childrenKey = treeData ? (treeData.childrenKey ?? "children") : null;
  const keyIndex = useMemo(
    () => buildKeyIndex(Array.isArray(rawData) ? rawData : EMPTY_ROWS, rowKey as BoltTableProps["rowKey"], childrenKey),
    [rawData, rowKey, childrenKey],
  );

  const getRowKey = useCallback(
    (record: DataRecord, index: number): string => {
      const known = keyIndex.keyOf.get(record);
      if (known !== undefined) return known;
      if (isGroupHeader(record)) return `__group__${record.__bt_group_key__}`;
      if (isShimmerRow(record)) return String(record.__bt_key__);
      const raw = readRowKey(record, rowKey as BoltTableProps["rowKey"]);
      return raw != null ? String(raw) : `__row_${index}`;
    },
    [keyIndex, rowKey],
  );
  const rawKeyOf = useCallback((key: string): React.Key => keyIndex.rawOf.get(key) ?? key, [keyIndex]);

  // ── Columns ───────────────────────────────────────────────────────────────
  const colState = useColumnState<T>({
    columns: rawColumns,
    persistence: columnPersistence,
    onColumnPin,
    onColumnHide,
    onColumnOrderChange,
    onColumnResize,
  });
  const columnsByKey = colState.byKey;

  // ── Sorting ───────────────────────────────────────────────────────────────
  const [sortState, setSortState] = useState<SortEntry[]>([]);
  const sortStateRef = useLatest(sortState);
  const commitSort = (result: SortEntry[], columnKey: string, direction: SortDirection) => {
    setSortState(result);
    onSortChange?.(columnKey, direction);
    if (multiSort) onMultiSortChange?.(result.map((s) => ({ columnKey: s.key, direction: s.direction })));
  };
  const handleSort = useEvent((columnKey: string, direction?: SortDirection, additive?: boolean) => {
    const prev = sortStateRef.current;
    const existing = prev.find((s) => s.key === columnKey);
    let next: SortDirection;
    if (direction !== undefined) next = existing?.direction === direction ? null : direction;
    else next = !existing ? "asc" : existing.direction === "asc" ? "desc" : null;

    let result: SortEntry[];
    if (additive && multiSort) {
      result = prev.filter((s) => s.key !== columnKey);
      if (next) {
        const idx = prev.findIndex((s) => s.key === columnKey);
        const entry = { key: columnKey, direction: next };
        if (idx >= 0) result.splice(idx, 0, entry);
        else result.push(entry);
      }
    } else {
      result = next ? [{ key: columnKey, direction: next }] : [];
    }
    commitSort(result, columnKey, next);
  });

  // ── Filters & search ──────────────────────────────────────────────────────
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const columnFiltersRef = useLatest(columnFilters);
  const handleColumnFilter = useEvent((columnKey: string, value: string) => {
    const next = { ...columnFiltersRef.current };
    if (value) next[columnKey] = value;
    else delete next[columnKey];
    if ((columnFiltersRef.current[columnKey] ?? "") === (next[columnKey] ?? "")) return;
    setColumnFilters(next);
    onFilterChange?.(next);
  });
  const handleClearFilter = useEvent((columnKey: string) => handleColumnFilter(columnKey, ""));

  // Sorts and filters on columns that were removed from `columns` have no header left to clear them: drop them.
  const prevColumnKeysRef = useRef<ReadonlyMap<string, unknown>>(colState.byKey);
  useIsomorphicLayoutEffect(() => {
    const prev = prevColumnKeysRef.current;
    prevColumnKeysRef.current = colState.byKey;
    const removed = (key: string) => prev.has(key) && !colState.byKey.has(key);
    const sorts = sortStateRef.current;
    if (sorts.some((s) => removed(s.key))) {
      const next = sorts.filter((s) => !removed(s.key));
      setSortState(next);
      for (const s of sorts) if (removed(s.key)) onSortChange?.(s.key, null);
      if (multiSort) onMultiSortChange?.(next.map((s) => ({ columnKey: s.key, direction: s.direction })));
    }
    const filters = columnFiltersRef.current;
    if (Object.keys(filters).some(removed)) {
      const next = { ...filters };
      for (const key of Object.keys(next)) if (removed(key)) delete next[key];
      setColumnFilters(next);
      onFilterChange?.(next);
    }
  }, [colState.byKey]);

  const [internalSearch, setInternalSearch] = useState("");
  const search = globalSearchValue ?? internalSearch;
  const setSearch = useEvent((value: string) => {
    if (onGlobalSearchChange) onGlobalSearchChange(value);
    if (globalSearchValue === undefined) setInternalSearch(value);
  });

  const [showFilterBuilder, setShowFilterBuilder] = useState(false);
  const builderId = useRef(2);
  const [builderRules, setBuilderRules] = useState<FilterBuilderRule[]>([
    { id: 1, column: "", operator: "contains", value: "" },
  ]);
  const [builderLogic, setBuilderLogic] = useState<"and" | "or">("and");
  const [activeBuilder, setActiveBuilder] = useState<{ rules: FilterBuilderRule[]; logic: "and" | "or" } | null>(null);

  // ── Pagination state (declared early: filters reset it) ───────────────────
  const pgObj = typeof pagination === "object" && pagination ? pagination : null;
  // The user's page / page-size choice applies until the corresponding prop changes, so a static
  // `pagination={{ current: 1, pageSize: 50 }}` still works, and a parent that updates the props stays in control.
  const [pageChoice, setPageChoice] = useState<{ value: number; base: number | undefined } | null>(null);
  const [sizeChoice, setSizeChoice] = useState<{ value: number; base: number | undefined } | null>(null);
  const propPageRef = useLatest(pgObj?.current);
  const propSizeRef = useLatest(pgObj?.pageSize);
  const setInternalPage = (page: number) => setPageChoice({ value: page, base: propPageRef.current });
  const setInternalPageSize = (size: number) => setSizeChoice({ value: size, base: propSizeRef.current });

  // ── AI ────────────────────────────────────────────────────────────────────
  const [aiFilterVersion, setAiFilterVersion] = useState(0);
  /** Page requested by the AI; applied after the filter reset that the same response may trigger. */
  const aiPageRef = useRef<number | null>(null);
  const [aiPageRequest, setAiPageRequest] = useState(0);
  /** The sort the AI applied, so clearing the AI can undo it (unless the user sorted since). */
  const aiSortRef = useRef<SortEntry | null>(null);
  /** AI operations may name a column by key or dataIndex. */
  const resolveColumnKey = (id: string) =>
    colState.byKey.has(id) ? id : (colState.columns.find((c) => fieldOf(c) === id)?.key ?? id);
  const applyAISort = useEvent((sort: { column: string; direction: "asc" | "desc" } | null) => {
    if (sort) {
      const key = resolveColumnKey(sort.column);
      aiSortRef.current = { key, direction: sort.direction };
      commitSort([{ key, direction: sort.direction }], key, sort.direction);
      return;
    }
    const prev = aiSortRef.current;
    aiSortRef.current = null;
    const current = sortStateRef.current;
    if (prev && current.length === 1 && current[0].key === prev.key && current[0].direction === prev.direction) {
      commitSort([], prev.key, null);
    }
  });
  const ai = useAI<T>({
    enabled: aiMode,
    aiConfig,
    onAIQuery,
    onAIResponse,
    onAIInsights,
    onAIChart,
    data,
    columns: colState.columns,
    getRowKey: (record, i) => getRowKey(record, i),
    storageKey: columnPersistence ? `bt-ai-filters-${columnPersistence.storageKey}` : "bt-ai-filters",
    locale,
    actions: {
      setHidden: (key, hidden) => colState.setHidden(resolveColumnKey(key), hidden),
      setWidth: (key, width) => colState.setWidth(resolveColumnKey(key), width),
      setOrder: (order) => colState.setOrder(order.map(resolveColumnKey)),
      setPinned: (key, pin) => colState.setPinned(resolveColumnKey(key), pin),
      setPage: (p) => {
        aiPageRef.current = p;
        setAiPageRequest((n) => n + 1);
      },
      setSort: applyAISort,
      onRowsFiltered: () => setAiFilterVersion((n) => n + 1),
    },
  });

  // ── Data pipeline ─────────────────────────────────────────────────────────
  // Each stage depends only on the column properties it reads, so re-rendering
  // with a new (e.g. inline) `columns` array doesn't re-filter or re-sort the data.
  const searchFields = useMemo(
    () => colState.columns.filter((c) => !c.hidden).map(fieldOf).join("\u0000"),
    [colState.columns],
  );
  // Typing stays responsive on large tables: the input updates first, filtering follows.
  const deferredSearch = React.useDeferredValue(search);
  // A row matching "lagos" also matches "lago": while the query only grows, re-check just the previous matches.
  const lastSearchRef = useRef<{ data: T[]; fields: string; needle: string; result: T[] } | null>(null);
  // (Tree data filters and sorts every level in `treeView` below instead.)
  const searched = useMemo(() => {
    if (!deferredSearch || !clientSearch || childrenKey) {
      lastSearchRef.current = null;
      return data;
    }
    const needle = deferredSearch.toLowerCase();
    const last = lastSearchRef.current;
    const source = last && last.data === data && last.fields === searchFields && needle.includes(last.needle) ? last.result : data;
    const result = source.filter(searchPredicate(needle, searchFields ? searchFields.split("\u0000") : []));
    lastSearchRef.current = { data, fields: searchFields, needle, result };
    return result;
  }, [data, deferredSearch, clientSearch, searchFields, childrenKey]);

  // What the filter and sort stages read from the columns (not the columns' identity).
  const filterColumnDeps: unknown[] = [];
  for (const key of Object.keys(columnFilters)) {
    const col = columnsByKey.get(key);
    filterColumnDeps.push(col?.dataIndex, col?.filterType, col?.filterFn);
  }
  for (const rule of activeBuilder?.rules ?? []) filterColumnDeps.push(columnsByKey.get(rule.column)?.dataIndex);
  const sortColumnDeps: unknown[] = [];
  for (const s of sortState) {
    const col = columnsByKey.get(s.key);
    sortColumnDeps.push(col?.dataIndex, col?.sorter);
  }

  const filtered = useArrayMemo(() => {
    if (filterMode !== "client" || childrenKey) return searched;
    const keep = filterPredicate(columnFilters, activeBuilder, columnsByKey);
    return keep ? searched.filter(keep) : searched;
  }, [searched, filterMode, childrenKey, columnFilters, activeBuilder, ...filterColumnDeps]);

  const sortSafely = (rows: T[]): T[] => {
    if (sortMode !== "client" || sortState.length === 0) return rows;
    try {
      return sortRows(rows, sortState, columnsByKey);
    } catch (err) {
      warnOnce("sorter", `A column sorter threw: ${String(err)}`);
      return rows;
    }
  };

  // Tree data: search/filter/sort every level. A node shows when it matches or a descendant does
  // (children of a matching node stay visible); paths to matches open while a filter is active.
  const treeView = useArrayMemo(() => {
    if (!childrenKey) return null;
    const needle = clientSearch && deferredSearch ? deferredSearch.toLowerCase() : "";
    const matchSearch = needle ? searchPredicate(needle, searchFields ? searchFields.split("\u0000") : []) : null;
    const matchFilters = filterMode === "client" ? filterPredicate(columnFilters, activeBuilder, columnsByKey) : null;
    const active = !!(matchSearch || matchFilters);
    const sorting = sortMode === "client" && sortState.length > 0;
    const childrenOf = new Map<object, T[]>();
    const forced = new Set<object>();
    if (!active && !sorting) return { roots: data, childrenOf, forced };
    const visit = (rows: unknown, inherited: boolean): { kept: T[]; matched: boolean } => {
      const kept: T[] = [];
      let matched = false;
      if (!Array.isArray(rows)) return { kept, matched };
      for (const row of rows as T[]) {
        if (row == null || typeof row !== "object") continue;
        const own = active && !inherited && (!matchSearch || matchSearch(row)) && (!matchFilters || matchFilters(row));
        const kids = row[childrenKey];
        const sub = Array.isArray(kids) ? visit(kids, inherited || own) : null;
        if (!active || inherited || own || sub?.matched) {
          kept.push(row);
          if (sub) childrenOf.set(row, sortSafely(sub.kept));
          if (sub?.matched) forced.add(row);
        }
        if (own || sub?.matched) matched = true;
      }
      return { kept, matched };
    };
    return { roots: sortSafely(visit(data, false).kept), childrenOf, forced };
  }, [
    data,
    childrenKey,
    clientSearch,
    deferredSearch,
    searchFields,
    filterMode,
    columnFilters,
    activeBuilder,
    sortMode,
    sortState,
    ...filterColumnDeps,
    ...sortColumnDeps,
  ]);

  const sorted = useArrayMemo(
    () => (treeView ? treeView.roots : sortSafely(filtered)),
    [filtered, treeView, sortMode, sortState, ...sortColumnDeps],
  );

  const aiProcessed = useMemo(() => {
    if (!ai.filterKeys) return sorted;
    const keys = ai.filterKeys;
    return sorted.filter((row, i) => keys.has(getRowKey(row, i)));
  }, [sorted, ai.filterKeys, getRowKey]);

  // Row grouping. Collapsed = defaultCollapsed XOR user-toggled (uncontrolled) or the controlled set.
  const [toggledGroups, setToggledGroups] = useState<Set<string>>(() => new Set());
  const isGroupCollapsed = useCallback(
    (gk: string) =>
      rowGrouping?.collapsedGroups
        ? rowGrouping.collapsedGroups.has(gk)
        : !!rowGrouping?.defaultCollapsed !== toggledGroups.has(gk),
    [rowGrouping?.collapsedGroups, rowGrouping?.defaultCollapsed, toggledGroups],
  );
  const toggleGroup = useEvent((gk: string) => {
    const nextCollapsed = !isGroupCollapsed(gk);
    if (!rowGrouping?.collapsedGroups) {
      setToggledGroups((prev) => {
        const s = new Set(prev);
        if (s.has(gk)) s.delete(gk);
        else s.add(gk);
        return s;
      });
    }
    rowGrouping?.onGroupToggle?.(gk, nextCollapsed);
  });

  const aggregations = useStableValue(rowGrouping?.aggregations);
  const groupDeps: unknown[] = [aiProcessed, rowGrouping?.groupBy, aggregations, isGroupCollapsed];
  if (rowGrouping?.groupBy) {
    groupDeps.push(columnsByKey.get(rowGrouping.groupBy)?.dataIndex);
    for (const key of Object.keys(aggregations ?? {})) groupDeps.push(columnsByKey.get(key)?.dataIndex);
  }
  const grouped = useArrayMemo(() => {
    if (!rowGrouping?.groupBy) return aiProcessed;
    const groupCol = columnsByKey.get(rowGrouping.groupBy);
    const field = groupCol ? fieldOf(groupCol) : rowGrouping.groupBy;
    const groups = new Map<string, T[]>();
    for (const row of aiProcessed) {
      const gk = String(row[field] ?? "");
      const bucket = groups.get(gk);
      if (bucket) bucket.push(row);
      else groups.set(gk, [row]);
    }
    const aggregateFields = Object.entries(aggregations ?? {}).map(([colKey, fn]) => {
      const col = columnsByKey.get(colKey);
      return { colKey, fn, field: col ? fieldOf(col) : colKey };
    });
    const result: T[] = [];
    groups.forEach((rows, gk) => {
      const collapsed = isGroupCollapsed(gk);
      const aggregates: Record<string, unknown> = {};
      for (const { colKey, fn, field: f } of aggregateFields) {
        try {
          aggregates[colKey] = computeAggregate(rows.map((r) => r[f]), fn);
        } catch (err) {
          warnOnce(`aggregate-${colKey}`, `The "${colKey}" aggregation threw: ${String(err)}`);
          aggregates[colKey] = undefined;
        }
      }
      result.push({
        __bt_group_header__: true,
        __bt_group_key__: gk,
        __bt_group_value__: rows[0]?.[field],
        __bt_group_rows__: rows,
        __bt_group_aggregates__: aggregates,
        __bt_group_collapsed__: collapsed,
      } as unknown as T);
      // A loop, not push(...rows): spreading a large group overflows the call stack.
      if (!collapsed) for (const row of rows) result.push(row);
    });
    return result;
  }, groupDeps);

  // Tree data. Expanded = defaultExpandAll XOR user-toggled (uncontrolled) or the controlled set.
  const [treeToggled, setTreeToggled] = useState<Set<string>>(
    () => new Set(treeData?.defaultExpandAll ? [] : (treeData?.defaultExpandedKeys ?? []).map(String)),
  );
  const treeControlled = useMemo(
    () => (treeData?.expandedKeys ? new Set(treeData.expandedKeys.map(String)) : null),
    [treeData?.expandedKeys],
  );
  const isTreeExpanded = useCallback(
    (key: string, toggled = treeToggled) =>
      treeControlled ? treeControlled.has(key) : !!treeData?.defaultExpandAll !== toggled.has(key),
    [treeControlled, treeData?.defaultExpandAll, treeToggled],
  );
  // Nodes opened because a descendant matches the active filter; the user can still collapse them
  // (remembered until the filter changes).
  const treeFilterSignature = `${deferredSearch}\u0000${JSON.stringify(columnFilters)}\u0000${activeBuilder ? JSON.stringify(activeBuilder) : ""}`;
  const [filterCollapsed, setFilterCollapsed] = useState<{ signature: string; keys: Set<string> }>(() => ({
    signature: "",
    keys: new Set(),
  }));
  const filterCollapsedNow = filterCollapsed.signature === treeFilterSignature ? filterCollapsed.keys : EMPTY_KEY_SET;
  const toggleTree = useEvent((key: string) => {
    if (!treeData) return;
    const record = keyIndex.recordOf.get(key);
    if (record && treeView?.forced.has(record)) {
      const keys = new Set(filterCollapsedNow);
      if (keys.has(key)) keys.delete(key);
      else keys.add(key);
      setFilterCollapsed({ signature: treeFilterSignature, keys });
      return;
    }
    const raw = rawKeyOf(key);
    if (treeControlled) {
      const current = treeData.expandedKeys ?? [];
      treeData.onExpandChange?.(
        treeControlled.has(key) ? current.filter((k) => String(k) !== key) : [...current, raw],
      );
      return;
    }
    const next = new Set(treeToggled);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setTreeToggled(next);
    if (treeData.onExpandChange && childrenKey) {
      const expanded: React.Key[] = [];
      keyIndex.recordOf.forEach((record, k) => {
        const children = record[childrenKey];
        if (Array.isArray(children) && children.length > 0 && isTreeExpanded(k, next)) expanded.push(rawKeyOf(k));
      });
      treeData.onExpandChange(expanded);
    }
  });

  // Tree data: flatten expanded nodes. Records stay the caller's own objects; their tree position lives in `treeMeta`.
  const { treeRows, treeMeta } = useMemo(() => {
    if (!treeData || !childrenKey) return { treeRows: grouped, treeMeta: undefined };
    const flat: T[] = [];
    const meta = new Map<object, TreeMeta>();
    const walk = (rows: T[], level: number) => {
      for (const row of rows) {
        if (row == null || typeof row !== "object") continue;
        if (isGroupHeader(row)) {
          flat.push(row);
          continue;
        }
        const key = getRowKey(row, flat.length);
        const children = (treeView?.childrenOf.get(row) ?? row[childrenKey]) as T[] | undefined;
        const hasChildren = Array.isArray(children) && children.length > 0;
        const expanded =
          hasChildren && (treeView?.forced.has(row) ? !filterCollapsedNow.has(key) : isTreeExpanded(key));
        meta.set(row, { level, hasChildren, expanded });
        flat.push(row);
        if (expanded) walk(children!, level + 1);
      }
    };
    walk(grouped, 0);
    return { treeRows: flat, treeMeta: meta };
  }, [grouped, !!treeData, childrenKey, getRowKey, isTreeExpanded, treeView, filterCollapsedNow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Row pinning.
  const [internalRowPinning, setInternalRowPinning] = useState<RowPinningConfig>({ top: [], bottom: [] });
  const resolvedRowPinning: RowPinningConfig | undefined =
    rowPinning === true ? internalRowPinning : rowPinning && typeof rowPinning === "object" ? rowPinning : undefined;
  const pinnedTopKeys = useMemo(() => (resolvedRowPinning?.top ?? []).map(String), [resolvedRowPinning?.top]);
  const pinnedBottomKeys = useMemo(() => (resolvedRowPinning?.bottom ?? []).map(String), [resolvedRowPinning?.bottom]);
  const pinnedCacheRef = useRef<Map<string, T>>(new Map());

  const { pinnedTopRows, pinnedBottomRows, unpinnedRows } = useMemo(() => {
    if (pinnedTopKeys.length === 0 && pinnedBottomKeys.length === 0) {
      pinnedCacheRef.current.clear();
      return { pinnedTopRows: EMPTY_ROWS as T[], pinnedBottomRows: EMPTY_ROWS as T[], unpinnedRows: treeRows };
    }
    const top = new Set(pinnedTopKeys);
    const bottom = new Set(pinnedBottomKeys);
    const found = new Map<string, T>();
    const rest: T[] = [];
    treeRows.forEach((row, i) => {
      const key = getRowKey(row, i);
      if (top.has(key) || bottom.has(key)) found.set(key, row);
      else rest.push(row);
    });
    if (keepPinnedRowsAcrossPages) {
      found.forEach((row, key) => pinnedCacheRef.current.set(key, row));
      for (const key of pinnedCacheRef.current.keys()) {
        if (!top.has(key) && !bottom.has(key)) pinnedCacheRef.current.delete(key);
      }
    }
    const pick = (keys: string[]) =>
      keys
        .map((k) => found.get(k) ?? (keepPinnedRowsAcrossPages ? pinnedCacheRef.current.get(k) : undefined))
        .filter((r): r is T => r !== undefined);
    return { pinnedTopRows: pick(pinnedTopKeys), pinnedBottomRows: pick(pinnedBottomKeys), unpinnedRows: rest };
  }, [treeRows, pinnedTopKeys, pinnedBottomKeys, getRowKey, keepPinnedRowsAcrossPages]);

  const handleRowPin = useEvent((key: string, pin: "top" | "bottom" | false) => {
    const raw = rawKeyOf(key);
    if (rowPinning === true) {
      setInternalRowPinning((prev) => {
        const top = (prev.top ?? []).filter((k) => String(k) !== key);
        const bottom = (prev.bottom ?? []).filter((k) => String(k) !== key);
        if (pin === "top") top.push(raw);
        else if (pin === "bottom") bottom.push(raw);
        return { top, bottom };
      });
    }
    onRowPin?.(raw, pin);
  });

  // ── Pagination ────────────────────────────────────────────────────────────
  const pgEnabled =
    pagination === false ? false : pgObj ? true : data.length > DEFAULT_PAGE_SIZE && !onEndReached;
  const paginationMode: DataMode =
    paginationModeProp ?? (pgObj?.total != null && pgObj.total > data.length ? "server" : "client");
  const pageSize = Math.max(
    1,
    Number(sizeChoice && sizeChoice.base === pgObj?.pageSize ? sizeChoice.value : (pgObj?.pageSize ?? DEFAULT_PAGE_SIZE)) ||
      DEFAULT_PAGE_SIZE,
  );
  const rawTotal = paginationMode === "server" ? (pgObj?.total ?? data.length) : unpinnedRows.length;
  const lastKnownTotalRef = useRef(0);
  if (!isLoading || rawTotal > 0) lastKnownTotalRef.current = rawTotal;
  const total = isLoading && lastKnownTotalRef.current > 0 ? lastKnownTotalRef.current : rawTotal;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const requestedPage = pgEnabled
    ? Number(pageChoice && pageChoice.base === pgObj?.current ? pageChoice.value : (pgObj?.current ?? 1)) || 1
    : 1;
  const currentPage = paginationMode === "client" ? Math.min(Math.max(1, requestedPage), totalPages) : requestedPage;
  const currentPageRef = useLatest(currentPage);

  const handlePageChange = useEvent((p: number) => {
    const page = Math.floor(p);
    if (page < 1 || page > totalPages || page === currentPageRef.current) return;
    setInternalPage(page);
    onPaginationChange?.(page, pageSize);
  });
  const handlePageSizeChange = useEvent((size: number) => {
    setInternalPage(1);
    setInternalPageSize(size);
    onPaginationChange?.(1, size);
  });

  // Any change to the visible row set returns to page 1 and the top of the list.
  const rowSetSignature = [
    deferredSearch,
    JSON.stringify(columnFilters),
    activeBuilder ? JSON.stringify(activeBuilder) : "",
    aiFilterVersion,
  ].join("\u0000");
  const prevRowSetSignature = useRef(rowSetSignature);
  useIsomorphicLayoutEffect(() => {
    const changed = prevRowSetSignature.current !== rowSetSignature;
    // A page requested by the AI wins over the reset its own filter just caused.
    const requested = aiPageRef.current;
    prevRowSetSignature.current = rowSetSignature;
    aiPageRef.current = null;
    if (changed) scrollRef.current?.scrollTo({ top: 0 });
    if (!pgEnabled) return;
    let target: number;
    if (changed || requested != null) {
      target = requested == null ? 1 : Math.min(Math.max(1, Math.floor(requested)), totalPages);
    } else if (paginationMode === "client" && requestedPage !== currentPage) {
      // The page no longer exists (fewer rows than before): settle on the last one and tell the parent.
      target = currentPage;
    } else {
      return;
    }
    if (requestedPage !== target) {
      setInternalPage(target);
      onPaginationChange?.(target, pageSize);
    }
  }, [rowSetSignature, aiPageRequest, requestedPage, currentPage, pgEnabled, paginationMode]);

  useIsomorphicLayoutEffect(() => {
    if (pgEnabled) scrollRef.current?.scrollTo({ top: 0 });
  }, [currentPage]);

  const pageRows = useMemo(() => {
    if (!pgEnabled || paginationMode !== "client") return unpinnedRows;
    const start = (currentPage - 1) * pageSize;
    return unpinnedRows.slice(start, start + pageSize);
  }, [unpinnedRows, pgEnabled, paginationMode, currentPage, pageSize]);

  // ── Loading skeletons ─────────────────────────────────────────────────────
  const showShimmer = (isLoading && treeRows.length === 0) || !!layoutLoading;
  const shimmerCount = pgEnabled ? pageSize : loadingCellsCount;
  const shimmerRows = useMemo(
    () =>
      showShimmer
        ? Array.from({ length: shimmerCount }, (_, i) => ({ __bt_shimmer__: true, __bt_key__: `__shimmer_${i}__` }) as unknown as T)
        : null,
    [showShimmer, shimmerCount],
  );
  const showInfiniteShimmer = isLoading && pageRows.length > 0 && !showShimmer && !pgEnabled;
  const displayRows = useMemo(() => {
    if (shimmerRows) return shimmerRows;
    if (showInfiniteShimmer) {
      return [
        ...pageRows,
        ...Array.from(
          { length: INFINITE_SHIMMER_COUNT },
          (_, i) => ({ __bt_shimmer__: true, __bt_key__: `__shimmer_more_${i}__` }) as unknown as T,
        ),
      ];
    }
    return pageRows;
  }, [shimmerRows, showInfiniteShimmer, pageRows]);

  // ── Expansion ─────────────────────────────────────────────────────────────
  // Uncontrolled: expanded = defaultExpandAllRows XOR user-toggled, so rows loaded later expand too.
  const [expandAllByDefault] = useState(() => !!expandable?.defaultExpandAllRows);
  const [expandToggled, setExpandToggled] = useState<Set<string>>(
    () => new Set(expandAllByDefault ? [] : (expandable?.defaultExpandedRowKeys ?? []).map(String)),
  );
  const controlledExpanded = expandable?.expandedRowKeys;
  const expandedSet = useMemo<{ has(key: string): boolean }>(() => {
    if (controlledExpanded) return new Set(controlledExpanded.map(String));
    if (expandAllByDefault) return { has: (key: string) => !expandToggled.has(key) };
    return expandToggled;
  }, [controlledExpanded, expandAllByDefault, expandToggled]);
  const toggleExpand = useEvent((key: string) => {
    const exp = expandable;
    if (!exp) return;
    if (exp.expandedRowKeys) {
      const open = expandedSet.has(key);
      exp.onExpandedRowsChange?.(
        open ? exp.expandedRowKeys.filter((k) => String(k) !== key) : [...exp.expandedRowKeys, rawKeyOf(key)],
      );
      return;
    }
    const next = new Set(expandToggled);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setExpandToggled(next);
    if (exp.onExpandedRowsChange) {
      const keys = expandAllByDefault
        ? Array.from(keyIndex.dataIndexOf.keys()).filter((k) => !next.has(k))
        : Array.from(next);
      exp.onExpandedRowsChange(keys.map(rawKeyOf));
    }
  });

  // ── Selection ─────────────────────────────────────────────────────────────
  const selectedKeys = useMemo(
    () => new Set((rowSelection?.selectedRowKeys ?? []).filter((k) => k != null).map(String)),
    [rowSelection?.selectedRowKeys],
  );
  const isRowDisabled = useCallback(
    (record: DataRecord) => !!rowSelection?.getCheckboxProps?.(record as T)?.disabled,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rowSelection?.getCheckboxProps],
  );
  const recordsForKeys = (keys: React.Key[]) =>
    keys.map((k) => keyIndex.recordOf.get(String(k))).filter((r): r is T => r !== undefined) as T[];

  const toggleRowSelection = useEvent(
    (record: DataRecord, key: string, e: React.ChangeEvent<HTMLInputElement>) => {
      const sel = rowSelection;
      if (!sel) return;
      const raw = rawKeyOf(key);
      if (sel.type === "radio") {
        sel.onSelect?.(record as T, true, [record as T], e.nativeEvent);
        sel.onChange?.([raw], [record as T], { type: "single" });
        return;
      }
      const current = sel.selectedRowKeys ?? [];
      const wasSelected = selectedKeys.has(key);
      const nextKeys = wasSelected ? current.filter((k) => String(k) !== key) : [...current, raw];
      const rows = recordsForKeys(nextKeys);
      sel.onSelect?.(record as T, !wasSelected, rows, e.nativeEvent);
      sel.onChange?.(nextKeys, rows, { type: "multiple" });
    },
  );

  // Rows "select all" acts on. Only needed while the header checkbox exists (it calls getCheckboxProps for every row).
  const showSelectAll = !!rowSelection && rowSelection.type !== "radio" && !rowSelection.hideSelectAll;
  const selectScope = useMemo(() => {
    if (!showSelectAll) return EMPTY_ROWS as { record: T; key: string }[];
    const source = treeData ? treeRows : aiProcessed;
    const scope: { record: T; key: string }[] = [];
    source.forEach((record, i) => {
      if (isGroupHeader(record) || isRowDisabled(record)) return;
      scope.push({ record, key: getRowKey(record, i) });
    });
    return scope;
  }, [showSelectAll, !!treeData, treeRows, aiProcessed, isRowDisabled, getRowKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeSelectedCount = useMemo(
    () => selectScope.reduce((n, s) => n + (selectedKeys.has(s.key) ? 1 : 0), 0),
    [selectScope, selectedKeys],
  );
  const allSelected = selectScope.length > 0 && scopeSelectedCount === selectScope.length;
  const someSelected = scopeSelectedCount > 0 && !allSelected;

  const toggleSelectAll = useEvent((checked: boolean) => {
    const sel = rowSelection;
    if (!sel) return;
    const current = sel.selectedRowKeys ?? [];
    let nextKeys: React.Key[];
    let changed: T[];
    if (checked) {
      const missing = selectScope.filter((s) => !selectedKeys.has(s.key));
      nextKeys = [...current, ...missing.map((s) => rawKeyOf(s.key))];
      changed = missing.map((s) => s.record);
    } else {
      const scopeKeys = new Set(selectScope.map((s) => s.key));
      nextKeys = current.filter((k) => !scopeKeys.has(String(k)));
      changed = selectScope.filter((s) => selectedKeys.has(s.key)).map((s) => s.record);
    }
    const rows = recordsForKeys(nextKeys);
    sel.onSelectAll?.(checked, rows, changed);
    sel.onChange?.(nextKeys, rows, { type: "all" });
  });

  // ── Column layout ─────────────────────────────────────────────────────────
  const hasDrag = rowDragEnabled && !!onRowReorder;
  const { leftPinned, rightPinned, orderedColumns } = useMemo(() => {
    const system: ColumnType<T>[] = [];
    if (hasDrag) system.push(SYSTEM_COLUMNS[DRAG_KEY] as ColumnType<T>);
    if (rowSelection) system.push(SYSTEM_COLUMNS[SELECT_KEY] as ColumnType<T>);
    if (expandable) system.push(SYSTEM_COLUMNS[EXPAND_KEY] as ColumnType<T>);
    const visible = colState.columns.filter((c) => !c.hidden);
    const left = [...system, ...visible.filter((c) => c.pinned === "left")];
    const center = visible.filter((c) => !c.pinned);
    const right = visible.filter((c) => c.pinned === "right");
    return { leftPinned: left, rightPinned: right, orderedColumns: [...left, ...center, ...right] };
  }, [colState.columns, hasDrag, !!rowSelection, !!expandable]); // eslint-disable-line react-hooks/exhaustive-deps

  const columnVirtualization =
    enableColumnVirtualization ?? (!enableDynamicRowHeight && orderedColumns.length > AUTO_COLUMN_VIRTUALIZATION);

  const widthOf = (col: ColumnType<T>) => col.width ?? DEFAULT_COLUMN_WIDTH;
  const totalTableWidth = useMemo(() => orderedColumns.reduce((s, c) => s + widthOf(c), 0), [orderedColumns]);
  const gridTemplateColumns = useMemo(
    () =>
      orderedColumns
        .map((c, i) => (i === orderedColumns.length - 1 ? `minmax(${widthOf(c)}px, 1fr)` : `${widthOf(c)}px`))
        .join(" "),
    [orderedColumns],
  );
  const columnOffsets = useMemo(() => {
    const offsets = new Map<string, number>();
    let lo = 0;
    for (const col of leftPinned) {
      offsets.set(col.key, lo);
      lo += widthOf(col);
    }
    let ro = 0;
    for (let i = rightPinned.length - 1; i >= 0; i--) {
      offsets.set(rightPinned[i].key, ro);
      ro += widthOf(rightPinned[i]);
    }
    return offsets;
  }, [leftPinned, rightPinned]);
  const pinEdges = useMemo(
    () => ({ left: leftPinned.at(-1)?.key, right: rightPinned[0]?.key }),
    [leftPinned, rightPinned],
  );
  const columnGridIndexMap = useMemo(
    () => new Map(orderedColumns.map((c, i) => [c.key, i + 1])),
    [orderedColumns],
  );

  const headerDepth = colState.layout.depth;
  const HEADER_HEIGHT = headerDepth * HEADER_ROW_HEIGHT;

  // ── Scroll area size ──────────────────────────────────────────────────────
  const [scrollAreaWidth, setScrollAreaWidth] = useState(0);
  const orderedColumnsRef = useLatest(orderedColumns);

  useIsomorphicLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setScrollAreaWidth((prev) => (prev === el.clientWidth ? prev : el.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layoutLoading]);

  // ── Virtualizer ───────────────────────────────────────────────────────────
  const [pinnedHeights, setPinnedHeights] = useState({ top: 0, bottom: 0 });
  const pinnedTopHeight = pinnedTopRows.length ? pinnedHeights.top || pinnedTopRows.length * rowHeight : 0;
  const pinnedBottomHeight = pinnedBottomRows.length ? pinnedHeights.bottom || pinnedBottomRows.length * rowHeight : 0;
  const onPinnedHeightChange = useCallback(
    (top: number, bottom: number) =>
      setPinnedHeights((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom })),
    [],
  );

  const measureRows = enableDynamicRowHeight || !!expandable;
  // Dynamic heights: rows not measured yet are estimated at the average measured (collapsed) row
  // height rather than the minimum, so the scrollbar and jumps (e.g. to the end) land where they should.
  const measuredRef = useRef({ sizes: new Map<React.Key, number>(), sum: 0 });
  const expandedSetRef = useLatest(expandedSet);
  const measureRowElement = useCallback<NonNullable<Parameters<typeof useRowVirtualizer>[0]["measureElement"]>>(
    (element, entry, instance) => {
      const size = defaultMeasureElement(element, entry, instance);
      const key = instance.options.getItemKey(instance.indexFromElement(element));
      const m = measuredRef.current;
      const prev = m.sizes.get(key);
      if (expandedSetRef.current.has(String(key))) {
        if (prev !== undefined) {
          m.sum -= prev;
          m.sizes.delete(key);
        }
      } else if (prev !== size) {
        m.sum += size - (prev ?? 0);
        m.sizes.set(key, size);
      }
      return size;
    },
    [expandedSetRef],
  );
  const estimateSize = useCallback(
    (index: number) => {
      const row = displayRows[index];
      if (!row || isShimmerRow(row) || isGroupHeader(row)) return rowHeight;
      const m = measuredRef.current;
      const base = enableDynamicRowHeight && m.sizes.size > 0 ? Math.max(rowHeight, m.sum / m.sizes.size) : rowHeight;
      if (!expandable) return base;
      return expandedSet.has(getRowKey(row, index)) ? base + expandedRowHeight : base;
    },
    [displayRows, expandable, expandedSet, getRowKey, rowHeight, expandedRowHeight, enableDynamicRowHeight],
  );
  // Measured sizes are cached per item key, so measured rows need their row key. With fixed
  // heights the key is irrelevant: index keys keep the virtualizer from rebuilding its
  // per-row measurement cache every time the row order changes (sort, filter, page).
  const rowKeyItemKey = useCallback(
    (index: number) => {
      const row = displayRows[index];
      return row ? getRowKey(row, index) : `__missing_${index}`;
    },
    [displayRows, getRowKey],
  );
  const getItemKey = measureRows ? rowKeyItemKey : indexItemKey;
  const getScrollElement = useCallback(() => scrollRef.current, []);
  // Scrolling never re-renders this component: only TableBody subscribes to the virtualizer.
  const rowVirtualizer = useRowVirtualizer({
    count: displayRows.length,
    getScrollElement,
    estimateSize,
    overscan: 8,
    getItemKey,
    paddingStart: pinnedTopHeight,
    paddingEnd: pinnedBottomHeight,
    ...(enableDynamicRowHeight ? { measureElement: measureRowElement } : null),
  });
  const virtualizerRef = useLatest(rowVirtualizer);

  useIsomorphicLayoutEffect(() => {
    virtualizerRef.current.measure();
  }, [rowHeight, expandedRowHeight, enableDynamicRowHeight]);

  // ── Infinite scroll ───────────────────────────────────────────────────────
  const endFiredRef = useRef(false);
  /** `data.length` when onEndReached last fired; an automatic re-check only happens once new rows arrived. */
  const lengthAtFireRef = useRef(-1);
  const endReachedState = useLatest({
    onEndReached,
    isLoading,
    count: displayRows.length,
    dataLength: data.length,
    threshold: onEndReachedThreshold,
  });
  const checkEndReached = useCallback(() => {
    const { onEndReached: cb, isLoading: loading, count, dataLength, threshold } = endReachedState.current;
    if (!cb || loading || endFiredRef.current || count === 0) return;
    const items = virtualizerRef.current.getVirtualItems();
    if (items.length === 0) return;
    if (count - 1 - items[items.length - 1].index <= threshold) {
      endFiredRef.current = true;
      lengthAtFireRef.current = dataLength;
      cb();
    }
  }, [endReachedState, virtualizerRef]);

  React.useEffect(() => {
    endFiredRef.current = false;
    // If the loaded rows don't fill the viewport there is no scroll to trigger the next page,
    // so check right away — but only when new rows arrived, never in a loop on an exhausted source.
    if (isLoading || data.length === lengthAtFireRef.current) return;
    const id = requestAnimationFrame(checkEndReached);
    return () => cancelAnimationFrame(id);
    // displayRows.length: filtering/searching can leave too few rows to scroll.
  }, [data.length, displayRows.length, isLoading, checkEndReached]);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", checkEndReached, { passive: true });
    return () => el.removeEventListener("scroll", checkEndReached);
  }, [checkEndReached, layoutLoading]);

  // ── Conditional formatting / AI styling ───────────────────────────────────
  const cfRowRules = useMemo(() => (conditionalFormatting ?? []).filter((r) => r.applyToRow), [conditionalFormatting]);
  const cfCellRules = useMemo(() => (conditionalFormatting ?? []).filter((r) => !r.applyToRow), [conditionalFormatting]);

  // A row rule with `columns` matches when any listed column's value satisfies it; without, it's called once per row.
  const rowRuleMatches = useCallback(
    (rule: ConditionalFormatRule<T>, record: DataRecord): boolean => {
      try {
        if (!rule.columns?.length) return rule.condition(undefined, record as T, "");
        return rule.columns.some((key) => {
          const col = columnsByKey.get(key);
          return rule.condition(record[col ? fieldOf(col) : key], record as T, key);
        });
      } catch {
        return false;
      }
    },
    [columnsByKey],
  );

  const combinedRowClassName = useMemo(() => {
    if (!rowClassName && !cfRowRules.some((r) => r.className)) return undefined;
    return (record: DataRecord, index: number) => {
      const classes: string[] = [];
      if (rowClassName) classes.push(rowClassName(record as T, index));
      for (const rule of cfRowRules) {
        if (rule.className && rowRuleMatches(rule, record)) classes.push(rule.className);
      }
      return classes.filter(Boolean).join(" ");
    };
  }, [rowClassName, cfRowRules, rowRuleMatches]);

  const combinedRowStyle = useMemo(() => {
    if (!rowStyle && !cfRowRules.some((r) => r.style) && ai.styleOps.length === 0) return undefined;
    return (record: DataRecord, index: number): CSSProperties | undefined => {
      let merged: CSSProperties | undefined = rowStyle ? rowStyle(record as T, index) : undefined;
      for (const rule of cfRowRules) {
        if (rule.style && rowRuleMatches(rule, record)) merged = { ...merged, ...rule.style };
      }
      const aiStyle = ai.styleOps.length ? getAIRowStyle(record, ai.styleOps) : undefined;
      return aiStyle ? { ...merged, ...aiStyle } : merged;
    };
  }, [rowStyle, cfRowRules, ai.styleOps, rowRuleMatches]);

  const cellStyle = useMemo(() => {
    if (cfCellRules.length === 0 && ai.cellStyleOps.length === 0) return undefined;
    return (record: DataRecord, col: ColumnType<DataRecord>): CSSProperties | undefined => {
      let merged: CSSProperties | undefined;
      const value = record[fieldOf(col)];
      for (const rule of cfCellRules) {
        if (!rule.style || (rule.columns?.length && !rule.columns.includes(col.key))) continue;
        try {
          if (rule.condition(value, record as T, col.key)) merged = { ...merged, ...rule.style };
        } catch {
          /* skip bad rule */
        }
      }
      const aiStyle = ai.cellStyleOps.length ? getAICellStyle(record, fieldOf(col), ai.cellStyleOps) : undefined;
      return aiStyle ? { ...merged, ...aiStyle } : merged;
    };
  }, [cfCellRules, ai.cellStyleOps]);

  const cellClassName = useMemo(() => {
    if (!cfCellRules.some((r) => r.className)) return undefined;
    return (record: DataRecord, col: ColumnType<DataRecord>) => {
      const value = record[fieldOf(col)];
      const classes: string[] = [];
      for (const rule of cfCellRules) {
        if (!rule.className || (rule.columns?.length && !rule.columns.includes(col.key))) continue;
        try {
          if (rule.condition(value, record as T, col.key)) classes.push(rule.className);
        } catch {
          /* skip bad rule */
        }
      }
      return classes.join(" ") || undefined;
    };
  }, [cfCellRules]);

  // ── Editing ───────────────────────────────────────────────────────────────
  const [editingCell, setEditingCell] = useState<{ rowKey: string; columnKey: string } | null>(null);
  const finishEdit = useCallback(() => setEditingCell(null), []);
  const handleEdit = useEvent((value: unknown, record: DataRecord, dataIndex: string, rowIndex: number) =>
    onEdit?.(value, record as T, dataIndex, rowIndex),
  );
  const isEditable = (col: ColumnType<T> | undefined) => !!col?.editable && !col.render && !!onEdit;

  // ── Body configuration (memoized so rows only re-render when something they use changes) ──
  const selectionConfig = useMemo<BodySelection | undefined>(
    () =>
      rowSelection
        ? { type: rowSelection.type ?? "checkbox", isDisabled: isRowDisabled, onToggle: toggleRowSelection }
        : undefined,
    [!!rowSelection, rowSelection?.type, isRowDisabled, toggleRowSelection], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const expansionConfig = useMemo<BodyExpansion | undefined>(
    () =>
      expandable
        ? {
            canExpand: (r) => expandable.rowExpandable?.(r as T) ?? true,
            showIcon: (r) => expandable.showExpandIcon?.(r as T) ?? true,
            onToggle: toggleExpand,
            render: (r, i) => expandable.expandedRowRender(r as T, i, 0, true),
            maxHeight: maxExpandedRowHeight,
            expandIcon: expandable.expandIcon as BodyExpansion["expandIcon"],
          }
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      !!expandable,
      expandable?.rowExpandable,
      expandable?.showExpandIcon,
      expandable?.expandedRowRender,
      expandable?.expandIcon,
      maxExpandedRowHeight,
      toggleExpand,
    ],
  );
  const treeConfig = useMemo<BodyTree | undefined>(
    () =>
      treeData
        ? {
            indentSize: treeData.indentSize ?? 20,
            onToggle: toggleTree,
            expandIcon: treeData.expandIcon as BodyTree["expandIcon"],
          }
        : undefined,
    [!!treeData, treeData?.indentSize, treeData?.expandIcon, toggleTree], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const groupingConfig = useMemo<BodyGrouping | undefined>(
    () =>
      rowGrouping
        ? {
            onToggle: toggleGroup,
            render: rowGrouping.groupHeaderRender as BodyGrouping["render"],
            aggregateLabel: (key) => {
              const col = columnsByKey.get(key);
              return col ? columnLabel(col) : key;
            },
          }
        : undefined,
    [!!rowGrouping, rowGrouping?.groupHeaderRender, toggleGroup, columnsByKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const editingConfig = useMemo<BodyEditing | undefined>(
    () => (onEdit ? { cell: editingCell, onEdit: handleEdit, onComplete: finishEdit } : undefined),
    [!!onEdit, editingCell, handleEdit, finishEdit], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ── Header context-menu items (stable per column) ─────────────────────────
  const headerMenuItems = useMemo(() => {
    const map = new Map<string, ColumnContextMenuItem[] | undefined>();
    for (const col of colState.columns) {
      map.set(
        col.key,
        col.columnHeaderContextMenuItems
          ? [...(columnContextMenuItems ?? []), ...col.columnHeaderContextMenuItems]
          : columnContextMenuItems,
      );
    }
    return map;
  }, [colState.columns, columnContextMenuItems]);

  // ── Drag ghosts ───────────────────────────────────────────────────────────
  const ghostRef = useRef<HTMLDivElement>(null);
  const rowGhostRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  React.useEffect(() => setMounted(true), []);

  /** Runs `step` every frame while `active()` returns a scroll delta. */
  const startAutoScroll = (getDelta: () => { x: number; y: number }) => {
    let raf = 0;
    const tick = () => {
      const el = scrollRef.current;
      const d = getDelta();
      if (el && (d.x || d.y)) {
        el.scrollLeft += d.x;
        el.scrollTop += d.y;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  };

  const addGlobalCursor = (cursor: string) => {
    const style = document.createElement("style");
    style.textContent = `*{cursor:${cursor}!important;user-select:none!important}`;
    document.head.appendChild(style);
    return () => style.remove();
  };

  // ── Column drag & drop ────────────────────────────────────────────────────
  const handleColumnDragStart = useEvent((columnKey: string, ev: PointerEvent, headerEl: HTMLElement) => {
    const scrollEl = scrollRef.current;
    const col = columnsByKey.get(columnKey);
    if (!scrollEl || !col || isSystemKey(columnKey) || col.pinned) return;
    dragCleanupRef.current?.();

    const rect = headerEl.getBoundingClientRect();
    const offsetX = Math.min(Math.max(ev.clientX - rect.left, 0), rect.width);
    const offsetY = Math.min(Math.max(ev.clientY - rect.top, 0), rect.height);
    const ghost = ghostRef.current;
    if (ghost) {
      ghost.querySelector("[data-bt-ghost-label]")!.textContent = columnLabel(col);
      ghost.style.display = "flex";
      ghost.style.width = `${rect.width}px`;
      ghost.style.height = `${rect.height}px`;
      ghost.style.left = `${ev.clientX - offsetX}px`;
      ghost.style.top = `${ev.clientY - offsetY}px`;
    }
    headerEl.setAttribute("data-dragging", "");
    const removeCursor = addGlobalCursor("grabbing");
    const parent = colState.layout.parentOf.get(columnKey) ?? null;
    const fromIndex = orderedColumnsRef.current.findIndex((c) => c.key === columnKey);
    let target: string | null = null;
    let targetEl: HTMLElement | null = null;
    let pointerX = ev.clientX;

    const stopScroll = startAutoScroll(() => {
      const r = scrollEl.getBoundingClientRect();
      const cols = orderedColumnsRef.current;
      const leftW = cols.filter((c) => c.pinned === "left").reduce((s, c) => s + widthOf(c), 0);
      const rightW = cols.filter((c) => c.pinned === "right").reduce((s, c) => s + widthOf(c), 0);
      if (pointerX < r.left + leftW + AUTOSCROLL_EDGE) return { x: -AUTOSCROLL_SPEED, y: 0 };
      if (pointerX > r.right - rightW - AUTOSCROLL_EDGE) return { x: AUTOSCROLL_SPEED, y: 0 };
      return { x: 0, y: 0 };
    });

    const onMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      if (ghost) {
        ghost.style.left = `${e.clientX - offsetX}px`;
        ghost.style.top = `${e.clientY - offsetY}px`;
      }
      let nextTarget: string | null = null;
      let nextEl: HTMLElement | null = null;
      scrollEl.querySelectorAll<HTMLElement>("[data-bt-header][data-column-key]:not([data-bt-pinned])").forEach((h) => {
        if (!ownsElement(h)) return;
        const key = h.dataset.columnKey!;
        if (key === columnKey || isSystemKey(key)) return;
        if ((colState.layout.parentOf.get(key) ?? null) !== parent) return;
        const r = h.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX < r.right) {
          nextTarget = key;
          nextEl = h;
        }
      });
      if (nextEl !== targetEl) {
        targetEl?.removeAttribute("data-drag-over");
        targetEl = nextEl;
        target = nextTarget;
        if (targetEl && target) {
          const toIndex = orderedColumnsRef.current.findIndex((c) => c.key === target);
          (targetEl as HTMLElement).setAttribute("data-drag-over", toIndex > fromIndex ? "after" : "before");
        }
      }
    };

    const cleanup = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      stopScroll();
      removeCursor();
      headerEl.removeAttribute("data-dragging");
      targetEl?.removeAttribute("data-drag-over");
      if (ghost) ghost.style.display = "none";
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      const drop = target;
      cleanup();
      if (drop) colState.moveColumn(columnKey, drop);
    };
    const onCancel = () => cleanup();
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onCancel);
    dragCleanupRef.current = cleanup;
  });

  // ── Column resize ─────────────────────────────────────────────────────────
  const handleResizeStart = useEvent((columnKey: string, e: React.PointerEvent) => {
    const scrollEl = scrollRef.current;
    const col = columnsByKey.get(columnKey);
    if (!scrollEl || !col || col.pinned || isSystemKey(columnKey)) return;
    dragCleanupRef.current?.();
    const startX = e.clientX;
    let currentX = startX;
    const handle = e.currentTarget as HTMLElement;
    handle.setAttribute("data-active", "");

    const headerEl = handle.closest<HTMLElement>("[data-bt-header]");
    // The last column stretches to fill the table, so start from its rendered width, not its configured one.
    const startWidth = headerEl ? Math.round(headerEl.getBoundingClientRect().width) || widthOf(col) : widthOf(col);
    if (headerEl) {
      const areaRect = scrollEl.getBoundingClientRect();
      const headerRect = headerEl.getBoundingClientRect();
      const headerLeftLocal = headerRect.left - areaRect.left + scrollEl.scrollLeft;
      resizeOverlayRef.current?.show(
        headerRect.right,
        columnLabel(col),
        areaRect,
        headerLeftLocal,
        MIN_COLUMN_WIDTH,
        scrollEl.scrollTop,
        scrollEl.scrollLeft,
        headerLeftLocal + startWidth,
      );
    }
    const removeCursor = addGlobalCursor("col-resize");
    const onMove = (ev: PointerEvent) => {
      currentX = ev.clientX;
      resizeOverlayRef.current?.move(ev.clientX);
    };
    const cleanup = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", cleanup);
      removeCursor();
      handle.removeAttribute("data-active");
      resizeOverlayRef.current?.hide();
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      if (currentX === startX) return;
      const width = Math.max(MIN_COLUMN_WIDTH, startWidth + (currentX - startX));
      if (width !== widthOf(col)) colState.setWidth(columnKey, width);
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", cleanup);
    dragCleanupRef.current = cleanup;
  });

  const handleAutoFit = useEvent((columnKey: string) => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    const sel = cssEscape(columnKey);
    let needed = 0;
    const title = Array.from(
      scrollEl.querySelectorAll<HTMLElement>(`[data-bt-header][data-column-key="${sel}"] [data-bt-header-title]`),
    ).find(ownsElement);
    if (title) needed = title.scrollWidth + 48; // padding + sort/filter indicators + resize handle
    scrollEl.querySelectorAll<HTMLElement>(`[data-bt-cell][data-column-key="${sel}"]`).forEach((cell) => {
      if (!ownsElement(cell)) return;
      const content = cell.querySelector<HTMLElement>("[data-bt-cell-content]");
      if (!content) return;
      const offset = content.getBoundingClientRect().left - cell.getBoundingClientRect().left;
      needed = Math.max(needed, offset + content.scrollWidth + 9);
    });
    colState.setWidth(columnKey, Math.max(60, Math.min(Math.ceil(needed), 800)));
  });

  // ── Row drag & drop ───────────────────────────────────────────────────────
  // While sorted, rows can't be dragged: the sort decides their order, so a drop would silently
  // reorder `data` without moving anything on screen. (The column stays so the layout doesn't jump.)
  const isSorted = sortState.length > 0;
  const rowDragConfig = useMemo<BodyRowDrag | undefined>(
    () =>
      hasDrag && !isSorted
        ? {
            isDraggable: (record) => keyIndex.dataIndexOf.has(getRowKey(record, -1)),
            onStart: (index, e) => handleRowDragStart(index, e),
          }
        : undefined,
    [hasDrag, isSorted, keyIndex, getRowKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const displayRowsRef = useLatest(displayRows);

  const handleRowDragStart = useEvent((index: number, e: React.PointerEvent) => {
    const scrollEl = scrollRef.current;
    const record = displayRowsRef.current[index];
    if (!scrollEl || !record || !onRowReorder) return;
    const fromKey = getRowKey(record, index);
    const fromData = keyIndex.dataIndexOf.get(fromKey);
    if (fromData == null) return;
    e.preventDefault();
    dragCleanupRef.current?.();

    const rowEl = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-bt-row]");
    rowEl?.setAttribute("data-dragging", "");
    const ghost = rowGhostRef.current;
    if (ghost) {
      ghost.textContent = locale.rowDragLabel(index + 1);
      ghost.style.display = "flex";
      ghost.style.left = `${e.clientX + 12}px`;
      ghost.style.top = `${e.clientY - 14}px`;
    }
    const removeCursor = addGlobalCursor("grabbing");
    let pointerY = e.clientY;
    let targetData: number | null = null;
    let indicator: HTMLElement | null = null;

    const stopScroll = startAutoScroll(() => {
      const r = scrollEl.getBoundingClientRect();
      const top = r.top + HEADER_HEIGHT + pinnedTopHeight;
      const bottom = r.bottom - pinnedBottomHeight;
      if (pointerY < top + AUTOSCROLL_EDGE) return { x: 0, y: -AUTOSCROLL_SPEED };
      if (pointerY > bottom - AUTOSCROLL_EDGE) return { x: 0, y: AUTOSCROLL_SPEED };
      return { x: 0, y: 0 };
    });

    const onMove = (ev: PointerEvent) => {
      pointerY = ev.clientY;
      if (ghost) {
        ghost.style.left = `${ev.clientX + 12}px`;
        ghost.style.top = `${ev.clientY - 14}px`;
      }
      const body = gridRef.current?.querySelector<HTMLElement>(":scope > [data-bt-body]");
      if (!body) return;
      const virtualizer = virtualizerRef.current;
      const offset = ev.clientY - body.getBoundingClientRect().top;
      const item = virtualizer.getVirtualItemForOffset(Math.max(pinnedTopHeight, offset));
      let nextIndicator: HTMLElement | null = null;
      let nextTarget: number | null = null;
      if (item && item.index !== index) {
        const targetRecord = displayRowsRef.current[item.index];
        const targetIdx = targetRecord ? keyIndex.dataIndexOf.get(getRowKey(targetRecord, item.index)) : undefined;
        if (targetIdx != null) {
          nextTarget = targetIdx;
          nextIndicator = body.querySelector<HTMLElement>(`:scope > [data-bt-row][data-index="${item.index}"]`);
          nextIndicator?.setAttribute("data-drop", item.index > index ? "after" : "before");
        }
      }
      if (indicator && indicator !== nextIndicator) indicator.removeAttribute("data-drop");
      indicator = nextIndicator;
      targetData = nextTarget;
    };
    const cleanup = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", cleanup);
      stopScroll();
      removeCursor();
      rowEl?.removeAttribute("data-dragging");
      indicator?.removeAttribute("data-drop");
      if (ghost) ghost.style.display = "none";
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      const to = targetData;
      cleanup();
      if (to != null && to !== fromData) onRowReorder(fromData, to);
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", cleanup);
    dragCleanupRef.current = cleanup;
  });

  // ── Delegated body interactions ───────────────────────────────────────────
  const findRow = (target: EventTarget | null) => {
    const cell = (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-bt-cell]");
    const row = cell?.closest<HTMLElement>("[data-bt-row]");
    if (!cell || !row || row.hasAttribute("data-bt-static") || !ownsElement(cell)) return null;
    const section = row.dataset.btSection as "body" | "top" | "bottom";
    const index = Number(row.dataset.index);
    const source = section === "top" ? pinnedTopRows : section === "bottom" ? pinnedBottomRows : displayRows;
    const record = source[index];
    if (!record || isGroupHeader(record) || isShimmerRow(record)) return null;
    return { cell, row, record, index, section, rowKey: row.dataset.rowKey!, columnKey: cell.dataset.columnKey! };
  };

  // Track the detail row by key so the panel always shows the latest version of the record (e.g. after an edit).
  const [masterDetailSel, setMasterDetailSel] = useState<{ key: string; record: T } | null>(null);
  // The panel closes when its row leaves `data` (but survives a reload while `isLoading`).
  const masterDetailRecord = masterDetailSel
    ? ((keyIndex.recordOf.get(masterDetailSel.key) as T | undefined) ?? (isLoading ? masterDetailSel.record : null))
    : null;
  useIsomorphicLayoutEffect(() => {
    if (masterDetailSel && !masterDetailRecord) setMasterDetailSel(null);
  }, [masterDetailSel, masterDetailRecord]);
  const setMasterDetailRecord = (record: T | null, key?: string) =>
    setMasterDetailSel(record ? { key: key ?? getRowKey(record, -1), record } : null);
  const handleBodyClick = (e: React.MouseEvent) => {
    if (!onRowClick && !masterDetail) return;
    const hit = findRow(e.target);
    if (!hit || isInteractiveTarget(e.target, hit.cell)) return;
    const selection = window.getSelection();
    if (selection && selection.type === "Range" && selection.toString().length > 0) return;
    onRowClick?.(hit.record, hit.index, e);
    if (masterDetail) setMasterDetailRecord(hit.record, hit.rowKey);
  };

  const handleBodyDoubleClick = (e: React.MouseEvent) => {
    const hit = findRow(e.target);
    if (!hit || isInteractiveTarget(e.target, hit.cell)) return;
    if (isEditable(columnsByKey.get(hit.columnKey))) {
      window.getSelection()?.removeAllRanges();
      setEditingCell({ rowKey: hit.rowKey, columnKey: hit.columnKey });
    }
  };

  const handleBodyMouseOver = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest?.<HTMLElement>("[data-bt-cell-content]");
    if (!el) return;
    if (el.scrollWidth > el.clientWidth + 1) el.title = el.textContent ?? "";
    else el.removeAttribute("title");
  };

  // Cell context menu.
  const [cellMenu, setCellMenu] = useState<{
    anchor: PopoverAnchor;
    rowKey: string;
    columnKey: string;
    record: T;
    index: number;
  } | null>(null);
  const openCellMenu = (target: EventTarget | null, x: number, y: number) => {
    const hit = findRow(target);
    if (!hit) return false;
    const col = columnsByKey.get(hit.columnKey);
    const hasItems =
      !!col?.copy || !!rowPinning || !!col?.columnCellContextMenuItems?.length || isEditable(col);
    if (!hasItems) return false;
    setCellMenu({ anchor: { type: "point", x, y }, rowKey: hit.rowKey, columnKey: hit.columnKey, record: hit.record, index: hit.index });
    return true;
  };
  const longPressRef = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const cancelLongPress = () => {
    if (longPressRef.current) clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  };
  React.useEffect(() => cancelLongPress, []);

  // ── Layout ────────────────────────────────────────────────────────────────
  // TableBody reports size changes (scrolling/measuring don't re-render this component); read the live value here.
  const autoSizeCap = MAX_AUTO_ROWS * rowHeight;
  const [, setReportedSize] = useState(0);
  const virtualTotalSize = Math.min(rowVirtualizer.getTotalSize(), autoSizeCap);
  const isEmpty =
    displayRows.length === 0 && pinnedTopRows.length === 0 && pinnedBottomRows.length === 0 && !showShimmer;
  const clampedAutoHeight = isEmpty
    ? 4 * rowHeight + HEADER_HEIGHT
    : virtualTotalSize + HEADER_HEIGHT;
  const useContentHeight = parentAvailableHeight <= 0;

  const aiOnly = !!(aiMode && hideGlobalSearch && !showColumnSettings && !toolbarContent && !toolbarRight && !builderAvailable);
  const showToolbar = !hideGlobalSearch || showColumnSettings || aiMode || !!toolbarContent || !!toolbarRight || builderAvailable;

  const filteredRowCount = useMemo(
    () => (showStatusBar ? treeRows.reduce((n, r) => (isGroupHeader(r) ? n : n + 1), 0) : 0),
    [showStatusBar, treeRows],
  );

  const pickerEntries = useMemo<ColumnPickerEntry[]>(
    () =>
      colState.columns.map((c) => ({
        key: c.key,
        label: columnLabel(c),
        hidden: !!c.hidden,
        // Pinned columns can't be hidden, but a hidden one must still be showable.
        locked: !!c.pinned && !c.hidden,
      })),
    [colState.columns],
  );
  const hideColumn = useCallback((key: string) => colState.setHidden(key, true), [colState.setHidden]);

  // Every column (hidden ones too), so a rule keeps showing its column after that column is hidden.
  const builderColumns = useMemo(
    () => colState.columns.map((c) => ({ key: c.key, label: columnLabel(c) })),
    [colState.columns],
  );

  // Column-group header segments: contiguous runs of a group's visible leaves within one pin section.
  const groupHeaderCells = useMemo(() => {
    const cells: Array<{
      key: string;
      title: React.ReactNode;
      level: number;
      start: number;
      end: number;
      pinned: Pin;
      style?: CSSProperties;
      className?: string;
      isLast: boolean;
    }> = [];
    for (const group of colState.layout.groups) {
      const members = new Set(group.leafKeys);
      let runStart = -1;
      let runPin: Pin = false;
      const flush = (end: number) => {
        if (runStart === -1) return;
        cells.push({
          key: `${group.key}:${runStart}`,
          title: group.title,
          level: group.level,
          start: runStart,
          end,
          pinned: runPin,
          style: group.style,
          className: group.className,
          isLast: end === orderedColumns.length - 1,
        });
        runStart = -1;
      };
      orderedColumns.forEach((col, i) => {
        const pin = (col.pinned || false) as Pin;
        if (members.has(col.key)) {
          if (runStart !== -1 && pin !== runPin) flush(i - 1);
          if (runStart === -1) {
            runStart = i;
            runPin = pin;
          }
        } else {
          flush(i - 1);
        }
      });
      flush(orderedColumns.length - 1);
    }
    return cells;
  }, [colState.layout.groups, orderedColumns]);

  const leafHeaderPlacement = (key: string) => {
    const level = isSystemKey(key) ? 0 : (colState.layout.leafLevel.get(key) ?? 0);
    return {
      gridRow: headerDepth > 1 ? `${level + 1} / ${headerDepth + 1}` : 1,
      height: (headerDepth - level) * HEADER_ROW_HEIGHT,
      top: level * HEADER_ROW_HEIGHT,
    };
  };

  const headerBase = (pinned: Pin, offset?: number): CSSProperties => ({
    position: "sticky",
    zIndex: pinned ? Z_HEADER_PINNED : Z_HEADER,
    ...(pinned === "left" ? { left: offset ?? 0 } : pinned === "right" ? { right: offset ?? 0 } : null),
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxSizing: "border-box",
    overflow: "hidden",
    whiteSpace: "nowrap",
    fontWeight: 500,
    userSelect: "none",
    color: v("headerText"),
    backgroundColor: v("headerBg"),
    borderBottom: `1px solid ${v("border")}`,
  });

  const renderSystemHeader = (col: ColumnType<T>, visualIndex: number) => {
    const place = leafHeaderPlacement(col.key);
    const edge = col.key === pinEdges.left;
    return (
      <div
        key={col.key}
        role="columnheader"
        aria-colindex={visualIndex + 1}
        data-bt-header=""
        data-bt-pinned="left"
        data-column-key={col.key}
        className={[classNames.header, classNames.pinnedHeader].filter(Boolean).join(" ") || undefined}
        style={{
          ...headerBase("left", columnOffsets.get(col.key)),
          top: 0,
          gridColumn: visualIndex + 1,
          gridRow: place.gridRow,
          height: headerDepth * HEADER_ROW_HEIGHT,
          ...(edge ? { boxShadow: `inset -1px 0 0 ${v("border")}` } : null),
          ...styles.header,
          ...styles.pinnedHeader,
        }}
      >
        {col.key === SELECT_KEY && showSelectAll && !showShimmer && (
          <input
            data-bt-check=""
            type="checkbox"
            aria-label={locale.selectAllRows}
            checked={allSelected}
            disabled={selectScope.length === 0}
            ref={(input) => {
              if (input) input.indeterminate = someSelected;
            }}
            onChange={(e) => toggleSelectAll(e.target.checked)}
          />
        )}
        {col.key === DRAG_KEY && (
          <span style={{ display: "flex", color: v("textMuted"), opacity: 0.6 }}>
            {icons?.gripVertical ?? <GripVerticalIcon style={{ width: 12, height: 12 }} />}
          </span>
        )}
      </div>
    );
  };

  const renderLeafHeader = (column: ColumnType<T>, visualIndex: number) => {
    if (isSystemKey(column.key)) return renderSystemHeader(column, visualIndex);
    const place = leafHeaderPlacement(column.key);
    if (layoutLoading) {
      return (
        <div
          key={column.key}
          role="columnheader"
          aria-colindex={visualIndex + 1}
          data-bt-header=""
          style={{
            ...headerBase(column.pinned || false, columnOffsets.get(column.key)),
            top: place.top,
            gridColumn: visualIndex + 1,
            gridRow: place.gridRow,
            height: place.height,
            ...styles.header,
          }}
        />
      );
    }
    return (
      <DraggableHeader
        key={column.key}
        column={column as ColumnType<DataRecord>}
        visualIndex={visualIndex}
        onResizeStart={handleResizeStart}
        onColumnDragStart={handleColumnDragStart}
        styles={styles}
        classNames={classNames}
        gripIcon={gripIcon}
        hideGripIcon={hideGripIcon}
        icons={icons}
        locale={locale}
        stickyOffset={columnOffsets.get(column.key)}
        pinEdge={column.key === pinEdges.left ? "left" : column.key === pinEdges.right ? "right" : undefined}
        onTogglePin={colState.setPinned}
        onToggleHide={hideColumn}
        isLastColumn={visualIndex === orderedColumns.length - 1}
        sortDirection={sortState.find((s) => s.key === column.key)?.direction ?? null}
        sortPriority={
          multiSort && sortState.length > 1
            ? sortState.findIndex((s) => s.key === column.key) + 1 || undefined
            : undefined
        }
        onSort={handleSort}
        filterValue={columnFilters[column.key] ?? ""}
        onFilter={handleColumnFilter}
        onClearFilter={handleClearFilter}
        customContextMenuItems={headerMenuItems.get(column.key)}
        disabledFilters={disabledFilters}
        headerGridRow={place.gridRow}
        headerHeight={place.height}
        stickyTop={place.top}
        onAutoFitColumn={handleAutoFit}
      />
    );
  };

  const headerRows: React.ReactNode[][] = Array.from({ length: headerDepth }, () => []);
  for (const g of groupHeaderCells) {
    headerRows[g.level]?.push(
      <div
        key={g.key}
        role="columnheader"
        aria-colindex={g.start + 1}
        aria-colspan={g.end - g.start + 1}
        data-bt-header=""
        data-bt-group-header=""
        data-bt-pinned={g.pinned || undefined}
        data-bt-sep={!g.isLast ? "" : undefined}
        className={[g.className, classNames.header].filter(Boolean).join(" ") || undefined}
        style={{
          ...headerBase(g.pinned, g.pinned === "left"
            ? columnOffsets.get(orderedColumns[g.start].key)
            : g.pinned === "right"
              ? columnOffsets.get(orderedColumns[g.end].key)
              : undefined),
          top: g.level * HEADER_ROW_HEIGHT,
          gridColumn: `${g.start + 1} / ${g.end + 2}`,
          gridRow: g.level + 1,
          height: HEADER_ROW_HEIGHT,
          padding: "0 8px",
          ...g.style,
          ...styles.header,
        }}
      >
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{g.title}</span>
      </div>
    );
  }
  orderedColumns.forEach((column, visualIndex) => {
    const level = isSystemKey(column.key) ? 0 : (colState.layout.leafLevel.get(column.key) ?? 0);
    headerRows[Math.min(level, headerDepth - 1)].push(renderLeafHeader(column, visualIndex));
  });

  const cellMenuColumn = cellMenu ? columnsByKey.get(cellMenu.columnKey) : undefined;

  // aria-rowindex/rowcount describe the whole table: header rows, pinned rows and every page.
  const pageOffset = pgEnabled ? (currentPage - 1) * pageSize : 0;
  const bodyRowTotal = paginationMode === "server" && pgEnabled ? total : unpinnedRows.length;
  const rowIndexOffsets = useMemo(
    () => ({
      top: headerDepth,
      body: headerDepth + pinnedTopRows.length + pageOffset,
      bottom: headerDepth + pinnedTopRows.length + bodyRowTotal,
    }),
    [headerDepth, pinnedTopRows.length, pageOffset, bodyRowTotal],
  );
  const ariaRowCount = isLoading || showShimmer ? -1 : headerDepth + pinnedTopRows.length + bodyRowTotal + pinnedBottomRows.length;

  return (
    <PortalScopeContext.Provider value={portalScope}>
      <div
        ref={wrapperRef}
        data-bt-root={rootId}
        className={[className, classNames.wrapper].filter(Boolean).join(" ") || undefined}
        style={{
          ...themeVars,
          display: "flex",
          flexDirection: "column",
          width: "100%",
          position: "relative",
          fontSize: "inherit",
          fontWeight: 400,
          color: v("text"),
          background: v("background"),
          colorScheme: isDark ? "dark" : "light",
          ...(useContentHeight ? { maxHeight: "100%" } : { height: "100%" }),
          ...styles.wrapper,
        }}
      >
        {/* Not a text child: React 18's server renderer would HTML-escape the selectors' quotes. The CSS holds only static tokens and the useId value. */}
        <style dangerouslySetInnerHTML={{ __html: stylesheet }} />

        {showToolbar && (
          <Toolbar
            locale={locale}
            icons={icons}
            classNames={classNames}
            styles={styles}
            search={!hideGlobalSearch ? { value: search, onChange: setSearch } : undefined}
            columnPicker={
              showColumnSettings
                ? { label: columnSettingsLabel, entries: pickerEntries, onToggle: (k) => colState.setHidden(k, !colState.byKey.get(k)?.hidden) }
                : undefined
            }
            filterBuilder={
              builderAvailable
                ? {
                    open: showFilterBuilder,
                    activeCount: activeBuilder?.rules.length ?? 0,
                    onToggle: () => setShowFilterBuilder((o) => !o),
                  }
                : undefined
            }
            content={toolbarContent}
            right={toolbarRight}
            ai={
              aiMode
                ? { state: ai, only: aiOnly, placeholder: aiPlaceholder ?? locale.aiPlaceholder, buttonLabel: aiButtonLabel }
                : undefined
            }
          />
        )}

        {builderAvailable && showFilterBuilder && (
          <FilterBuilder
            locale={locale}
            icons={icons}
            classNames={classNames}
            styles={styles}
            columns={builderColumns}
            rules={builderRules}
            logic={builderLogic}
            onRulesChange={setBuilderRules}
            onLogicChange={setBuilderLogic}
            onAddRule={() =>
              setBuilderRules((rules) => [...rules, { id: builderId.current++, column: "", operator: "contains", value: "" }])
            }
            onClearAll={() => {
              setActiveBuilder(null);
              setBuilderRules([{ id: builderId.current++, column: "", operator: "contains", value: "" }]);
              if (Object.keys(columnFiltersRef.current).length > 0) {
                setColumnFilters({});
                onFilterChange?.({});
              }
            }}
            onApply={() => {
              const rules = builderRules.filter((r) => r.column && r.value);
              setActiveBuilder(rules.length ? { rules, logic: builderLogic } : null);
              setShowFilterBuilder(false);
            }}
            onClose={() => setShowFilterBuilder(false)}
          />
        )}

        {aiMode && <AIPanels ai={ai} locale={locale} icons={icons} />}

        <div
          style={{
            position: "relative",
            ...(useContentHeight
              ? { height: clampedAutoHeight, maxHeight: clampedAutoHeight, flexShrink: 1, flexGrow: 0 }
              : { flex: "1 1 0%" }),
            minHeight: 0,
          }}
        >
          <div
            ref={scrollRef}
            tabIndex={0}
            data-bt-scroll=""
            data-bt-focusable=""
            style={{ position: "absolute", inset: 0, overflow: "auto", contain: "layout paint" }}
          >
            <ResizeOverlay ref={resizeOverlayRef} />
            <div
              ref={gridRef}
              role="grid"
              aria-rowcount={ariaRowCount}
              aria-colcount={orderedColumns.length}
              aria-multiselectable={rowSelection && rowSelection.type !== "radio" ? true : undefined}
              aria-busy={isLoading || undefined}
              style={{
                // Rows share the header's column template and the viewport width through
                // variables, so resizing a column or the table doesn't re-render any row.
                ["--bt-cols" as string]: gridTemplateColumns,
                ...(scrollAreaWidth > 0 ? { ["--bt-viewport-width" as string]: `${scrollAreaWidth}px` } : null),
                display: "grid",
                gridTemplateColumns,
                gridTemplateRows: `repeat(${headerDepth}, ${HEADER_ROW_HEIGHT}px) ${isEmpty ? "1fr" : "auto"}`,
                minWidth: totalTableWidth,
                width: "100%",
                position: "relative",
                ...(isEmpty ? { height: "100%" } : null),
              }}
              onClick={handleBodyClick}
              onDoubleClick={handleBodyDoubleClick}
              onMouseOver={handleBodyMouseOver}
              onContextMenu={(e) => {
                if (openCellMenu(e.target, e.clientX, e.clientY)) e.preventDefault();
              }}
              onTouchStart={(e) => {
                cancelLongPress();
                const touch = e.touches[0];
                const target = e.target;
                longPressRef.current = {
                  x: touch.clientX,
                  y: touch.clientY,
                  timer: setTimeout(() => {
                    longPressRef.current = null;
                    openCellMenu(target, touch.clientX, touch.clientY);
                  }, 500),
                };
              }}
              onTouchMove={(e) => {
                const lp = longPressRef.current;
                if (!lp) return;
                const t = e.touches[0];
                if (Math.abs(t.clientX - lp.x) > 10 || Math.abs(t.clientY - lp.y) > 10) cancelLongPress();
              }}
              onTouchEnd={cancelLongPress}
              onTouchCancel={cancelLongPress}
            >
              {/* One role="row" per header level; `display: contents` keeps every cell a direct grid item. */}
              {headerRows.map((cells, level) => (
                <div key={level} role="row" aria-rowindex={level + 1} style={{ display: "contents" }}>
                  {cells}
                </div>
              ))}

              {isEmpty ? (
                <div style={{ gridColumn: "1 / -1", gridRow: headerDepth + 1, position: "relative", minHeight: 0 }}>
                  <div
                    style={{
                      position: "sticky",
                      left: 0,
                      width: scrollAreaWidth > 0 ? scrollAreaWidth : "100%",
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {emptyRenderer ?? (
                      <div
                        className={classNames.emptyState}
                        style={{ padding: "32px 0", color: v("textMuted"), ...styles.emptyState }}
                      >
                        {locale.noData}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <TableBody
                  data={displayRows as DataRecord[]}
                  orderedColumns={orderedColumns as ColumnType<DataRecord>[]}
                  enableColumnVirtualization={columnVirtualization}
                  onTotalSizeChange={setReportedSize}
                  totalSizeCap={autoSizeCap}
                  columnGridIndexMap={columnGridIndexMap}
                  columnOffsets={columnOffsets}
                  pinEdges={pinEdges}
                  rowVirtualizer={rowVirtualizer}
                  measureRows={measureRows}
                  bodyGridRow={headerDepth + 1}
                  headerHeight={HEADER_HEIGHT}
                  rowHeight={rowHeight}
                  enableDynamicRowHeight={enableDynamicRowHeight}
                  isLoading={showShimmer}
                  getRowKey={getRowKey}
                  selectedKeys={selectedKeys}
                  expandedKeys={expandedSet}
                  treeMeta={treeMeta}
                  pinnedTopData={pinnedTopRows as DataRecord[]}
                  pinnedBottomData={pinnedBottomRows as DataRecord[]}
                  onPinnedHeightChange={onPinnedHeightChange}
                  selection={showShimmer ? undefined : selectionConfig}
                  expansion={showShimmer ? undefined : expansionConfig}
                  tree={treeConfig}
                  grouping={groupingConfig}
                  editing={editingConfig}
                  rowDrag={rowDragConfig}
                  rowClassName={combinedRowClassName}
                  rowStyle={combinedRowStyle}
                  cellStyle={cellStyle}
                  cellClassName={cellClassName}
                  classNames={classNames}
                  styles={styles}
                  icons={icons}
                  locale={locale}
                  enableRowAnimation={enableRowAnimation}
                  clickable={!!(onRowClick || masterDetail)}
                  headerRowCount={headerDepth}
                  rowIndexOffsets={rowIndexOffsets}
                />
              )}
            </div>
          </div>
        </div>

        {masterDetail && masterDetailRecord && (
          <MasterDetailPanel
            locale={locale}
            icons={icons}
            classNames={classNames}
            styles={styles}
            onClose={() => setMasterDetailRecord(null)}
          >
            {masterDetail(masterDetailRecord, () => setMasterDetailRecord(null))}
          </MasterDetailPanel>
        )}

        {pgEnabled && (
          <Pagination
            locale={locale}
            icons={icons}
            classNames={classNames}
            styles={styles}
            current={currentPage}
            pageSize={pageSize}
            total={total}
            totalPages={totalPages}
            showTotal={pgObj?.showTotal}
            hidePageSelector={pgObj?.hidePageSelector}
            pageSizeOptions={pgObj?.pageSizeOptions}
            onPageChange={handlePageChange}
            onPageSizeChange={handlePageSizeChange}
          />
        )}

        {showStatusBar && (
          <StatusBar
            locale={locale}
            classNames={classNames}
            styles={styles}
            info={{
              totalRows: data.length,
              filteredRows: filteredRowCount,
              selectedRows: selectedKeys.size,
              currentPage,
              pageSize,
            }}
            filterCount={Object.keys(columnFilters).length + (activeBuilder?.rules.length ?? 0)}
            sortCount={sortState.length}
            render={statusBarContent}
          />
        )}
      </div>

      {mounted && (
        <ScopedPortal>
          <div
            ref={ghostRef}
            aria-hidden="true"
            className={[classNames.header, classNames.dragHeader].filter(Boolean).join(" ") || undefined}
            style={{
              display: "none",
              position: "fixed",
              zIndex: 10001,
              alignItems: "center",
              gap: 4,
              padding: "0 8px",
              boxSizing: "border-box",
              fontWeight: 500,
              whiteSpace: "nowrap",
              overflow: "hidden",
              color: v("text"),
              backgroundColor: v("menuBg"),
              border: `1px solid ${v("dragIndicator")}`,
              borderRadius: 6,
              boxShadow: v("menuShadow"),
              backdropFilter: "blur(16px)",
              WebkitBackdropFilter: "blur(16px)",
              pointerEvents: "none",
              ...styles.header,
              ...styles.dragHeader,
            }}
          >
            <span style={{ display: "flex", flexShrink: 0, opacity: 0.6 }}>
              {icons?.gripVertical ?? gripIcon ?? <GripVerticalIcon style={{ width: 12, height: 12 }} />}
            </span>
            <span data-bt-ghost-label="" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }} />
          </div>
          {hasDrag && (
            <div
              ref={rowGhostRef}
              aria-hidden="true"
              style={{
                display: "none",
                position: "fixed",
                zIndex: 10001,
                height: 28,
                alignItems: "center",
                padding: "0 12px",
                fontSize: "0.85em",
                fontWeight: 500,
                color: v("accent"),
                backgroundColor: v("menuBg"),
                border: `1px solid ${v("dragIndicator")}`,
                borderRadius: 6,
                boxShadow: v("menuShadow"),
                backdropFilter: "blur(16px)",
                WebkitBackdropFilter: "blur(16px)",
                pointerEvents: "none",
              }}
            />
          )}
        </ScopedPortal>
      )}

      {cellMenu && (
        <CellMenu
          anchor={cellMenu.anchor}
          onClose={() => setCellMenu(null)}
          locale={locale}
          icons={icons}
          itemStyle={styles.contextMenuItem}
          column={cellMenuColumn}
          record={cellMenu.record}
          rowIndex={cellMenu.index}
          rowPinning={!!rowPinning}
          pinnedTop={pinnedTopKeys.includes(cellMenu.rowKey)}
          pinnedBottom={pinnedBottomKeys.includes(cellMenu.rowKey)}
          editable={isEditable(cellMenuColumn)}
          onPin={(pin) => handleRowPin(cellMenu.rowKey, pin)}
          onEdit={() => setEditingCell({ rowKey: cellMenu.rowKey, columnKey: cellMenu.columnKey })}
          onCopy={onCopy}
        />
      )}
    </PortalScopeContext.Provider>
  );
}

function CellMenu<T extends DataRecord>({
  anchor,
  onClose,
  locale,
  icons,
  itemStyle,
  column,
  record,
  rowIndex,
  rowPinning,
  pinnedTop,
  pinnedBottom,
  editable,
  onPin,
  onEdit,
  onCopy,
}: {
  anchor: PopoverAnchor;
  onClose: () => void;
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  itemStyle?: CSSProperties;
  column?: ColumnType<T>;
  record: T;
  rowIndex: number;
  rowPinning: boolean;
  pinnedTop: boolean;
  pinnedBottom: boolean;
  editable: boolean;
  onPin: (pin: "top" | "bottom" | false) => void;
  onEdit: () => void;
  onCopy?: (text: string, columnKey: string, record: T, rowIndex: number) => void;
}) {
  const icon14: CSSProperties = { width: 14, height: 14 };
  const sections: React.ReactNode[] = [];
  if (rowPinning) {
    sections.push(
      <React.Fragment key="pin">
        <MenuItem
          style={itemStyle}
          icon={pinnedTop ? (icons?.pinOff ?? <PinOffIcon style={icon14} />) : (icons?.pin ?? <PinIcon style={icon14} />)}
          onClick={() => {
            onPin(pinnedTop ? false : "top");
            onClose();
          }}
        >
          {pinnedTop ? locale.unpinRowTop : locale.pinRowTop}
        </MenuItem>
        <MenuItem
          style={itemStyle}
          icon={
            pinnedBottom
              ? (icons?.pinOff ?? <PinOffIcon style={icon14} />)
              : (icons?.pin ?? <PinIcon style={{ ...icon14, transform: "rotate(180deg)" }} />)
          }
          onClick={() => {
            onPin(pinnedBottom ? false : "bottom");
            onClose();
          }}
        >
          {pinnedBottom ? locale.unpinRowBottom : locale.pinRowBottom}
        </MenuItem>
      </React.Fragment>,
    );
  }
  if (editable) {
    sections.push(
      <MenuItem
        key="edit"
        style={itemStyle}
        icon={icons?.edit ?? <PencilIcon style={icon14} />}
        onClick={() => {
          onEdit();
          onClose();
        }}
      >
        {locale.edit}
      </MenuItem>,
    );
  }
  if (column?.copy) {
    sections.push(
      <MenuItem
        key="copy"
        style={itemStyle}
        icon={icons?.copy ?? <CopyIcon style={icon14} />}
        onClick={async () => {
          const value = record[fieldOf(column)];
          const text = typeof column.copy === "function" ? column.copy(value, record, rowIndex) : valueToText(value);
          onClose();
          if (await copyText(text)) onCopy?.(text, column.key, record, rowIndex);
        }}
      >
        {locale.copy}
      </MenuItem>,
    );
  }
  if (column?.columnCellContextMenuItems?.length) {
    sections.push(
      <React.Fragment key="custom">
        {column.columnCellContextMenuItems.map((item) => (
          <MenuItem
            key={item.key}
            style={itemStyle}
            danger={item.danger}
            disabled={item.disabled}
            icon={typeof item.icon === "function" ? item.icon(column.key, record, rowIndex) : item.icon}
            onClick={() => {
              if (item.disabled) return;
              item.onClick?.(column.key, record, rowIndex);
              onClose();
            }}
          >
            {typeof item.label === "function" ? item.label(column.key, record, rowIndex) : item.label}
          </MenuItem>
        ))}
      </React.Fragment>,
    );
  }
  if (sections.length === 0) return null;
  return (
    <Popover anchor={anchor} onClose={onClose}>
      {sections.map((s, i) => (
        <React.Fragment key={i}>
          {i > 0 && <MenuDivider />}
          {s}
        </React.Fragment>
      ))}
    </Popover>
  );
}
