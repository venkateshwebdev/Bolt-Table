import React, { ReactNode } from "react";

/** Whether sorting/filtering/pagination is done by the table (`"client"`) or by your server (`"server"`). */
export type DataMode = "client" | "server";

/** `'asc'` | `'desc'` | `null` — the direction of a column sort. */
export type SortDirection = "asc" | "desc" | null;

/** Defines the shape of a single column in BoltTable. */
export interface ColumnType<T = unknown> {
  /** The text or React node shown in the column header. */
  title: string | ReactNode;

  /** The key in the row data object whose value this column displays. Required for leaf columns; omit for group columns with `children`. */
  dataIndex?: string;

  /** Fixed pixel width of this column. Defaults to `150px`; last column stretches to fill. */
  width?: number;

  /** Horizontal alignment of cell content (and the header, unless `headerAlign` is set). Defaults to `"left"`. */
  align?: "left" | "center" | "right";

  /** Horizontal alignment of the header title. Defaults to `align`. */
  headerAlign?: "left" | "center" | "right";

  /** Unique identifier for this column, used for ordering, pinning, hiding, and sorting. */
  key: string;

  /** Custom render function for cell content. Receives `(value, record, index)`. */
  render?: (text: unknown, record: T, index: number) => ReactNode;

  /** Custom render for the shimmer/loading skeleton state of this column. */
  shimmerRender?: () => ReactNode;

  /** Whether this column can be sorted (header click, Shift+click, context menu). Defaults to `true`. */
  sortable?: boolean;

  /**
   * Custom client-side comparator `(a, b) => number` receiving whole records.
   * `true` (or omitting it) uses the built-in comparator, which handles numbers,
   * dates, booleans and natural string order, with empty values last.
   */
  sorter?: boolean | ((a: T, b: T) => number);

  /** Whether this column shows a filter control. Defaults to `true`. */
  filterable?: boolean;

  /** Type of filter UI to show. `"text"` (default) shows a text input, `"dateRange"` shows from/to date pickers, `"numberRange"` shows min/max number inputs. */
  filterType?: "text" | "dateRange" | "numberRange";

  /**
   * Client-side filter predicate. Return `true` to keep the row.
   * Falls back to case-insensitive substring match when not provided.
   */
  filterFn?: (filterValue: string, record: T, dataIndex: string) => boolean;

  /** Whether this column starts hidden. The user can show it from the column picker. */
  defaultHidden?: boolean;

  /** Side this column starts pinned to. The user can change it from the header menu. */
  defaultPinned?: "left" | "right" | false;

  /**
   * Hidden state from your app. The user can still toggle it; whenever this
   * value changes, it takes precedence again over the user's choice.
   */
  hidden?: boolean;

  /**
   * Pinned state from your app. The user can still change it; whenever this
   * value changes, it takes precedence again over the user's choice.
   */
  pinned?: "left" | "right" | false;

  /** Additional CSS class name(s) applied to every cell in this column. */
  className?: string;

  /** Inline CSS styles applied to every cell in this column. */
  style?: React.CSSProperties;

  /**
   * Enables the "Copy" action in the cell context menu.
   * `true` copies the raw value; pass a function for custom copy text.
   */
  copy?: boolean | ((value: unknown, record: T, index: number) => string);

  /** Custom context menu items appended to this column's header right-click menu. */
  columnHeaderContextMenuItems?: ColumnContextMenuItem[];

  /** Custom context menu items appended to every cell's right-click menu in this column. */
  columnCellContextMenuItems?: CellContextMenuItem<T>[];

  /** When `true`, cells without a custom `render` become editable (double-click, or "Edit" in the cell context menu). Requires the table-level `onEdit` callback. */
  editable?: boolean;

  /** Type of editor to use for editable cells. Defaults to `"text"`. */
  editorType?: "text" | "number" | "select" | "date" | "toggle";

  /** Options for the `"select"` editor type. Array of `{ label, value }` or plain strings. */
  editorOptions?: Array<string | { label: string; value: unknown }>;

  /**
   * Lazy data loader for this column. When provided, cell values are loaded asynchronously.
   * Receives the row record and should return the cell value. Each row object is loaded once
   * (scrolling back doesn't refetch); pass a new row object to load it again. Failed loads retry
   * the next time the row is rendered.
   */
  lazyLoad?: (record: T) => Promise<unknown>;

  /** Nested child columns. When provided, this column acts as a header group and does not render data cells. Only leaf columns (without `children`) render cells. */
  children?: ColumnType<T>[];
}

/** A single item in the cell right-click context menu (column-level). */
export interface CellContextMenuItem<T = unknown> {
  /** Unique identifier for this menu item, used as the React `key`. */
  key: string;

  /**
   * The label shown in the menu. Can be a string, React node, or a function
   * `(columnKey, record, rowIndex) => ReactNode` that returns a custom node
   * derived from the row being clicked.
   */
  label:
    | React.ReactNode
    | ((columnKey: string, record: T, rowIndex: number) => React.ReactNode);

  /**
   * Optional icon shown to the left of the label. Can be a React node or a
   * function `(columnKey, record, rowIndex) => ReactNode` for row-aware icons.
   */
  icon?:
    | React.ReactNode
    | ((columnKey: string, record: T, rowIndex: number) => React.ReactNode);

  /** When `true`, the label renders in red to indicate a destructive action. */
  danger?: boolean;

  /** When `true`, the item is grayed out and click handler is not called. */
  disabled?: boolean;

  /**
   * Called when the user clicks this menu item. Receives the column key, row
   * record, and row index. Optional — omit if the item's label renders its
   * own interactive content (e.g. a custom React node that handles clicks).
   */
  onClick?: (columnKey: string, record: T, rowIndex: number) => void;
}

/** A single item in the column header right-click context menu. */
export interface ColumnContextMenuItem {
  /** Unique identifier for this menu item, used as the React `key`. */
  key: string;

  /**
   * The label shown in the menu. Can be a string, React node, or a function
   * `(columnKey) => ReactNode` that returns a custom node derived from the
   * column being clicked.
   */
  label: React.ReactNode | ((columnKey: string) => React.ReactNode);

  /**
   * Optional icon shown to the left of the label. Can be a React node or a
   * function `(columnKey) => ReactNode` for column-aware icons.
   */
  icon?: React.ReactNode | ((columnKey: string) => React.ReactNode);

  /** When `true`, the label renders in red to indicate a destructive action. */
  danger?: boolean;

  /** When `true`, the item is grayed out and click handler is not called. */
  disabled?: boolean;

  /**
   * Called when the user clicks this menu item. Receives the column `key`.
   * Optional — omit if the item's label renders its own interactive content.
   */
  onClick?: (columnKey: string) => void;
}

/** How the row selection was triggered: `'all'`, `'single'`, or `'multiple'`. */
export type RowSelectMethod = "all" | "single" | "multiple";

/** Configuration for expandable rows with a custom rendered panel below each row. */
export interface ExpandableConfig<T = unknown> {
  /** When `true`, all rows are expanded on initial render. */
  defaultExpandAllRows?: boolean;

  /** Controlled list of currently expanded row keys. Omit for uncontrolled mode. */
  expandedRowKeys?: React.Key[];

  /** Renders the expanded content panel for a row. */
  expandedRowRender: (
    record: T,
    index: number,
    indent: number,
    expanded: boolean,
  ) => ReactNode;

  /** Row keys expanded by default on first render (uncontrolled mode). */
  defaultExpandedRowKeys?: React.Key[];

  /** Called whenever the set of expanded rows changes. */
  onExpandedRowsChange?: (expandedKeys: React.Key[]) => void;

  /** Controls whether the expand icon is shown for a specific row. Defaults to showing it for every expandable row. */
  showExpandIcon?: (record: T) => boolean;

  /** Determines whether a specific row is expandable. Defaults to every row. */
  rowExpandable?: (record: T) => boolean;

  /** Custom expand toggle. Call `onExpand(record, event)` to toggle. */
  expandIcon?: (props: {
    expanded: boolean;
    onExpand: (record: T, event: React.MouseEvent) => void;
    record: T;
  }) => ReactNode;
}

/** Configuration for row selection (checkboxes or radio buttons). */
export interface RowSelectionConfig<T = unknown> {
  /** `'checkbox'` for multi-select (default) or `'radio'` for single-select. */
  type?: "checkbox" | "radio";

  /** When `true`, hides the "select all" checkbox in the header. */
  hideSelectAll?: boolean;

  /** The currently selected row keys (controlled). */
  selectedRowKeys: React.Key[];

  /** Called when the header "select all" checkbox is toggled. */
  onSelectAll?: (selected: boolean, selectedRows: T[], changeRows: T[]) => void;

  /** Called when a single row's checkbox or radio is toggled. */
  onSelect?: (
    record: T,
    selected: boolean,
    selectedRows: T[],
    nativeEvent: Event,
  ) => void;

  /** Called whenever the selection changes for any reason. Primary state-sync callback. */
  onChange?: (
    selectedRowKeys: React.Key[],
    selectedRows: T[],
    info: { type: RowSelectMethod },
  ) => void;

  /** Returns additional props (e.g. `disabled`) for the checkbox/radio of a specific row. */
  getCheckboxProps?: (record: T) => { disabled?: boolean };
}

/** Configuration for the pagination footer. Pass `false` to disable pagination. */
export interface PaginationType {
  /**
   * Current page (1-based). Defaults to `1`. The user can still change page; whenever this value
   * changes it takes precedence again (update it from `onPaginationChange` to fully control it).
   */
  current?: number;

  /** Rows per page. Defaults to `15`. Like `current`, the user's choice applies until this value changes. */
  pageSize?: number;

  /** Total number of rows across all pages. Required for server-side pagination. */
  total?: number;

  /** Custom renderer for the range text in the pagination footer. Its output replaces the default "X–Y of Z" text entirely. */
  showTotal?: (total: number, range: [number, number]) => ReactNode;

  /** When `true`, hides the page-size dropdown selector in the pagination footer. */
  hidePageSelector?: boolean;

  /** Custom page-size options shown in the dropdown. Defaults to `[10, 15, 20, 25, 50, 100]`. */
  pageSizeOptions?: number[];
}

/** Configuration for row pinning. Pinned rows remain visible during vertical scroll. */
export interface RowPinningConfig {
  /** Row keys to pin at the top of the table. */
  top?: React.Key[];

  /** Row keys to pin at the bottom of the table. */
  bottom?: React.Key[];
}

/** @deprecated Use `ExpandableConfig` instead. */
export interface RowExpansionConfig<T = unknown> {
  showExpandIcon?: (v: T) => boolean;
  expandedRowRenderer?: (v: T, index: number) => React.ReactNode;
  onExpandedRowsChange?: (keys: readonly React.Key[]) => void;
  defaultExpandedRowKeys?: number[] | string[];
  expandedRowKeys?: readonly React.Key[];
  defaultExpandAllRows?: boolean;
}

/** Base type for row records — all row objects must be indexable by string keys. */
export type DataRecord = Record<string, unknown>;

/** Configuration for displaying data as a tree/hierarchy with parent-child relationships. */
export interface TreeDataConfig<T = unknown> {
  /** Property name on each row that contains child rows. Defaults to `"children"`. */
  childrenKey?: string;
  /** Indentation width in pixels per nesting level. Defaults to `20`. */
  indentSize?: number;
  /** Row keys that are expanded by default. Omit to collapse all initially. */
  defaultExpandedKeys?: React.Key[];
  /** Controlled set of expanded tree node keys. */
  expandedKeys?: React.Key[];
  /** Called when tree expand state changes. */
  onExpandChange?: (expandedKeys: React.Key[]) => void;
  /** When true, all tree nodes are expanded by default. */
  defaultExpandAll?: boolean;
  /** Custom expand/collapse icon. Receives `(expanded, record, level)`. */
  expandIcon?: (expanded: boolean, record: T, level: number) => React.ReactNode;
}

/** Aggregation function type for row grouping. */
export type AggregateFunction = "sum" | "avg" | "count" | "min" | "max" | ((values: unknown[]) => unknown);

/** Configuration for grouping rows by a column value. */
export interface RowGroupingConfig<T = unknown> {
  /** The column key to group rows by. */
  groupBy: string;
  /** Whether groups are collapsed by default. Defaults to `false`. */
  defaultCollapsed?: boolean;
  /** Controlled set of collapsed group keys (group keys are `String(value)` of the `groupBy` column). */
  collapsedGroups?: Set<string>;
  /** Called when a group is toggled, with its new collapsed state. Works in controlled and uncontrolled mode. */
  onGroupToggle?: (groupKey: string, collapsed: boolean) => void;
  /** Per-column aggregation functions shown in group header rows. Map of columnKey → aggregate function. */
  aggregations?: Record<string, AggregateFunction>;
  /** Custom render for the group header row. Receives group key, rows in group, and aggregate values. */
  groupHeaderRender?: (
    groupKey: string,
    groupValue: unknown,
    rows: T[],
    aggregates: Record<string, unknown>,
    collapsed: boolean,
  ) => React.ReactNode;
}

/** A single declarative conditional formatting rule applied to cells or rows. */
export interface ConditionalFormatRule<T = unknown> {
  /** Which column keys this rule applies to. Omit or pass empty to apply to all columns. */
  columns?: string[];
  /** Return `true` when the rule should activate. Receives `(value, record, columnKey)`. */
  condition: (value: unknown, record: T, columnKey: string) => boolean;
  /** Inline styles applied to matching cells (or rows when `applyToRow` is true). */
  style?: React.CSSProperties;
  /** CSS class name applied to matching cells (or rows when `applyToRow` is true). */
  className?: string;
  /** When true, the style/className applies to the entire row instead of individual cells. */
  applyToRow?: boolean;
}

/** Configuration for persisting column state to localStorage. */
export interface ColumnPersistenceConfig {
  /** Unique key used as the localStorage key prefix. Required. */
  storageKey: string;

  /** Persist column order. Defaults to `true`. */
  persistOrder?: boolean;

  /** Persist column widths. Defaults to `true`. */
  persistWidths?: boolean;

  /** Persist column visibility (hidden state). Defaults to `true`. */
  persistVisibility?: boolean;

  /** Persist column pinned state. Defaults to `true`. */
  persistPinned?: boolean;
}

// ---------------------------------------------------------------------------
// AI Mode Types
// ---------------------------------------------------------------------------

/** Supported comparison operators for AI-generated conditions. */
export type AIOperator =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  | "notContains"
  | "startsWith"
  | "endsWith"
  | "in"
  | "notIn";

/** A single condition produced by the AI. */
export interface AICondition {
  column: string;
  op: AIOperator;
  value: unknown;
}

/** Filter rows matching conditions. */
export interface AIFilterOperation {
  type: "filter";
  conditions: AICondition[];
  logic?: "and" | "or";
}

/** Apply inline styles to rows matching conditions. */
export interface AIStyleOperation {
  type: "rowStyle";
  conditions: AICondition[];
  logic?: "and" | "or";
  style: Record<string, string>;
}

/** Apply inline styles to specific cells matching conditions. */
export interface AICellStyleOperation {
  type: "cellStyle";
  column: string;
  conditions: AICondition[];
  logic?: "and" | "or";
  style: Record<string, string>;
}

/** Sort data by a column. */
export interface AISortOperation {
  type: "sort";
  column: string;
  direction: "asc" | "desc";
}

/** Hide or show specific columns. */
export interface AIColumnVisibilityOperation {
  type: "hideColumns" | "showColumns";
  columns: string[];
}

/** Resize a column to a specific width. */
export interface AIResizeColumnOperation {
  type: "resizeColumn";
  column: string;
  width: number;
}

/** Reorder columns by moving a column to a new position. */
export interface AIReorderColumnsOperation {
  type: "reorderColumns";
  order: string[];
}

/** Pin or unpin a column. */
export interface AIPinColumnOperation {
  type: "pinColumn";
  column: string;
  pinned: "left" | "right" | false;
}

/** Set the current page number. */
export interface AISetPageOperation {
  type: "setPage";
  page: number;
}

/** Union of all possible AI operations. */
export type AIOperation =
  | AIFilterOperation
  | AIStyleOperation
  | AICellStyleOperation
  | AISortOperation
  | AIColumnVisibilityOperation
  | AIResizeColumnOperation
  | AIReorderColumnsOperation
  | AIPinColumnOperation
  | AISetPageOperation;

/** The structured response returned by the AI. */
export interface AIResponse {
  operations: AIOperation[];
  message: string;
}

/**
 * AI provider configuration for calling the provider directly from the browser.
 *
 * @deprecated The API key is shipped to every visitor's browser. Use
 * `onAIQuery` and call the provider from your server instead.
 */
export interface BoltTableAIConfig {
  provider: "openai" | "anthropic" | "custom";
  apiKey: string;
  model?: string;
  baseUrl?: string;
  maxTokens?: number;
  temperature?: number;
}

/** Top-level configuration for bolt-table.config.ts files. */
export interface BoltTableConfig {
  ai?: BoltTableAIConfig;
}

/** Helper for type-safe bolt-table.config.ts files. */
export function defineConfig(config: BoltTableConfig): BoltTableConfig {
  return config;
}
