/** Every user-visible string in BoltTable. Pass a partial object via the `locale` prop to translate. */
export interface BoltTableLocale {
  noData: string;
  searchPlaceholder: string;
  clearSearch: string;
  columnSettings: string;
  columns: string;

  sortAscending: string;
  sortDescending: string;
  filterColumn: string;
  filterPlaceholder: string;
  /** Label shown in the header menu while a filter is active. */
  filteredBy: (summary: string) => string;
  clearFilter: string;
  rangeFrom: string;
  rangeTo: string;
  rangeMin: string;
  rangeMax: string;
  pinLeft: string;
  unpinLeft: string;
  pinRight: string;
  unpinRight: string;
  unpinColumn: string;
  hideColumn: string;
  resizeColumn: (title: string) => string;

  pinRowTop: string;
  unpinRowTop: string;
  pinRowBottom: string;
  unpinRowBottom: string;
  edit: string;
  copy: string;

  selectRow: string;
  selectAllRows: string;
  expandRow: string;
  collapseRow: string;
  dragRow: string;
  rowDragLabel: (rowNumber: number) => string;
  closeDetail: string;

  firstPage: string;
  previousPage: string;
  nextPage: string;
  lastPage: string;
  paginationRange: (start: number, end: number, total: number) => string;
  pageSizeOption: (size: number) => string;

  statusRows: (filtered: number, total: number) => string;
  statusSelected: (count: number) => string;
  statusFilters: (count: number) => string;
  statusSorted: (count: number) => string;

  filters: string;
  filterBuilder: string;
  filterLogic: string;
  matchAll: string;
  matchAny: string;
  column: string;
  selectColumn: string;
  operator: string;
  value: string;
  enterValue: string;
  addCondition: string;
  removeCondition: string;
  clearAll: string;
  applyFilters: string;
  /** Applies a range filter from the header menu. */
  applyFilter: string;
  close: string;
  operators: Record<
    "contains" | "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "startsWith" | "endsWith",
    string
  >;

  askAI: string;
  aiPlaceholder: string;
  aiSend: string;
  aiClose: string;
  aiInsights: string;
  aiInsightsTitle: string;
  aiAnalyzing: string;
  aiChart: string;
  aiGenerating: string;
  aiSavedFilters: string;
  aiSaveFilter: string;
  aiSaved: string;
  aiClear: string;
  aiRemove: string;
  aiAppliedSaved: (label: string) => string;
  /** Shown when the AI returns operations without a message. */
  aiApplied: string;
  aiFailed: string;
  aiNotConfigured: string;
  aiInsightsFailed: string;
  aiChartFailed: string;
  /** Accessible name of the pagination landmark. */
  pagination: string;
}

export const defaultLocale: BoltTableLocale = {
  noData: "No data",
  searchPlaceholder: "Search all columns...",
  clearSearch: "Clear search",
  columnSettings: "Column settings",
  columns: "Columns",

  sortAscending: "Sort A → Z",
  sortDescending: "Sort Z → A",
  filterColumn: "Filter Column",
  filterPlaceholder: "Filter...",
  filteredBy: (summary) => `Filtered: ${summary}`,
  clearFilter: "Clear Filter",
  rangeFrom: "From",
  rangeTo: "To",
  rangeMin: "Min",
  rangeMax: "Max",
  pinLeft: "Pin Left",
  unpinLeft: "Unpin Left",
  pinRight: "Pin Right",
  unpinRight: "Unpin Right",
  unpinColumn: "Unpin column",
  hideColumn: "Hide Column",
  resizeColumn: (title) => `Resize ${title} column (double-click to auto-fit)`,

  pinRowTop: "Pin Row to Top",
  unpinRowTop: "Unpin Row from Top",
  pinRowBottom: "Pin Row to Bottom",
  unpinRowBottom: "Unpin Row from Bottom",
  edit: "Edit",
  copy: "Copy",

  selectRow: "Select row",
  selectAllRows: "Select all rows",
  expandRow: "Expand row",
  collapseRow: "Collapse row",
  dragRow: "Drag to reorder row",
  rowDragLabel: (n) => `Row ${n}`,
  closeDetail: "Close detail",

  firstPage: "First page",
  previousPage: "Previous page",
  nextPage: "Next page",
  lastPage: "Last page",
  paginationRange: (start, end, total) => `${start}–${end} of ${total}`,
  pageSizeOption: (size) => `${size} / page`,

  statusRows: (filtered, total) =>
    filtered === total ? `${total} rows` : `${filtered} of ${total} rows`,
  statusSelected: (n) => `${n} selected`,
  statusFilters: (n) => `${n} filter${n === 1 ? "" : "s"} active`,
  statusSorted: (n) => `Sorted by ${n} column${n === 1 ? "" : "s"}`,

  filters: "Filters",
  filterBuilder: "Filter Builder",
  filterLogic: "Logic",
  matchAll: "Match ALL",
  matchAny: "Match ANY",
  column: "Column",
  selectColumn: "Select column...",
  operator: "Operator",
  value: "Value",
  enterValue: "Enter value...",
  addCondition: "Add condition",
  removeCondition: "Remove condition",
  clearAll: "Clear All",
  applyFilters: "Apply Filters",
  applyFilter: "Apply",
  close: "Close",
  operators: {
    contains: "Contains",
    eq: "Equals",
    neq: "Not equals",
    gt: "Greater than",
    gte: "Greater or equal",
    lt: "Less than",
    lte: "Less or equal",
    startsWith: "Starts with",
    endsWith: "Ends with",
  },

  askAI: "Ask AI",
  aiPlaceholder: "Ask AI anything about your data...",
  aiSend: "Send",
  aiClose: "Close AI",
  aiInsights: "Insights",
  aiInsightsTitle: "AI Insights",
  aiAnalyzing: "Analyzing...",
  aiChart: "Chart",
  aiGenerating: "Generating...",
  aiSavedFilters: "Saved AI filters",
  aiSaveFilter: "Save Filter",
  aiSaved: "Saved",
  aiClear: "Clear",
  aiRemove: "Remove",
  aiAppliedSaved: (label) => `Applied saved filter: ${label}`,
  aiApplied: "AI operations applied.",
  aiFailed: "AI query failed",
  aiNotConfigured: "AI mode requires the onAIQuery prop (or aiConfig).",
  aiInsightsFailed: "Failed to generate insights",
  aiChartFailed: "Chart generation failed",
  pagination: "Pagination",
};
