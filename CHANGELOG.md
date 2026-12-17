# Changelog

## Unreleased (0.3.1)

No configuration changes are required. Items marked **behavior** change what an existing table does.

### Performance
- Scrolling re-renders only the rows entering the viewport; the table itself (headers, toolbar, footer, status bar) no longer re-renders on every scroll step. On a 60-column × 20k-row table at 4× CPU slowdown, work per scroll frame dropped from ~32 ms to ~11 ms and missed frames from ~1 in 3 to none; jump-scrolling (scrollbar drag) is ~5× cheaper.
- Rows and cells are memoized: selecting a row, expanding it, editing a cell or scrolling horizontally re-renders only the cells that changed.
- Static cell styles live in the scoped stylesheet instead of being written inline on every cell; idle rows no longer paint gradient layers.
- Column widths and the viewport width reach rows through CSS variables, so resizing a column or the window doesn't re-render rows.
- **behavior** Column virtualization turns on automatically above 30 visible columns (not with `enableDynamicRowHeight`). Pass `enableColumnVirtualization={false}` to render every column.
- Sorting ranks each column's distinct values once (2× faster on columns with repeated values); fixed-height tables no longer rebuild the virtualizer's per-row cache on every sort/filter.
- Global search stays responsive while typing (filtering is deferred) and narrows incrementally as the query grows.
- Search, filtering, sorting and grouping only re-run when something they read changes — not when the `columns` array (e.g. defined inline) or `rowGrouping`/`treeData` config objects are recreated.
- Inline `styles`, `classNames` and `locale` objects with unchanged contents no longer re-render every row.
- `lazyLoad` cells load once per row object instead of on every remount (scrolling back no longer refetches).
- "Select all" bookkeeping only runs while the select-all checkbox is shown.

### Fixes
- Keyboard: header, cell and column-picker menus now receive focus when they open (arrow keys, Home/End and Tab work inside them). Focus used to stay on the header.
- **behavior** `pagination.current` / `pagination.pageSize` passed as fixed values no longer freeze the page buttons and page-size dropdown: the user's choice applies until the prop itself changes. Parents that update these props from `onPaginationChange` stay in full control.
- Tree data: search, column filters, the filter builder and sorting apply to every level. A node shows when it or a descendant matches; children of a matching node stay visible; paths to matches open while a filter is active and can still be collapsed.
- **behavior** Rows can't be dragged while the table is sorted (the drop would reorder `data` without anything moving on screen).
- Dynamic row heights: rows not yet measured are estimated at the average measured height, so the scrollbar is accurate and jumping to the end (End key, scrollbar drag) lands on the last row.
- Saved column layouts (`columnPersistence`) are no longer wiped when `columns` arrive after mount, keep entries for columns that appear later, ignore malformed values, and switching `storageKey` no longer carries the previous view's layout over.
- The filter builder no longer steals focus on every keystroke; Escape only closes it when focus is inside it.
- Dragging a pinned row's grip no longer reorders a different row (pinned rows have no grip).
- A table nested inside another table's expanded row no longer triggers the outer table's click, double-click, context-menu, drag and auto-fit handlers.
- `onRowReorder` indices and fallback row keys stay correct when `data` contains `null` entries.
- Tree data: callbacks (`onRowClick`, `onEdit`, `render`, selection, …) receive your original row objects instead of annotated copies.
- The tree toggle stays in the first data column with column virtualization.
- `onEndReached` fires when filtering or searching leaves too few rows to scroll.
- Grouping or aggregating more than ~100k rows no longer throws "Maximum call stack size exceeded".
- Row-level conditional formatting rules that name `columns` now test those columns' values.
- `defaultExpandAllRows` also expands rows loaded after mount.
- When the current page stops existing (fewer rows), the table settles on the last page and calls `onPaginationChange`.
- Sorts and filters on columns removed from `columns` are dropped (with `onSortChange(key, null)` / `onFilterChange`).
- Duplicate row keys can no longer collide with generated keys; duplicates get a `__dupN` suffix and a development warning.
- Editing: a select editor whose value matches no option no longer overwrites it with the first option when dismissed; columns without `dataIndex` can be edited; the date editor returns a `Date`/timestamp when the cell held one.
- Copy uses the same text the cell shows (objects as JSON, dates localized).
- The master-detail panel closes when its row is removed from `data`.
- `hidden` / `pinned` / `defaultHidden` / `defaultPinned` on a column group apply to its leaf columns.
- A hidden pinned column can be shown again from the column picker; the picker receives keyboard focus.
- Ctrl+click (macOS) and touch long-press on a header open its menu without also sorting; releasing a drag on a pinned header no longer sorts.
- Resizing the stretched last column starts from its rendered width.
- Server rendering: the scoped stylesheet is no longer HTML-escaped by React 18's server renderer, which broke styles before hydration and forced a client re-render.
- Accessibility: header cells are grouped in `role="row"` elements; `aria-rowindex` / `aria-rowcount` account for pages, pinned rows and server totals.
- Browsers without `color-mix()` (Safari < 16.2, Chrome < 111) get opaque fallback colors, so pinned columns and headers no longer turn transparent.
- `prefers-reduced-motion` also covers toolbar/AI-bar transitions and spinners; Enter during IME composition no longer submits filters or AI queries.

### AI
- AI sorts go through the table's sort (the header shows them; a header click replaces them; clearing the AI undoes them).
- A response that arrives after the AI bar was closed or cleared is ignored.
- A response that filters and sets a page lands on that page.
- AI styles can only use color/gradient functions: CSS escapes, quotes, `url()`, `image-set()` and other resource-loading values are rejected.
- `gt`/`lt` conditions no longer treat empty values as 0, and compare dates.
- The system prompt is rebuilt when columns are hidden, resized or pinned.
- "Save filter" saves the query that produced the shown result; corrupt saved filters are ignored.
- Anthropic: `temperature` is only sent with an explicitly configured model (the default model rejects sampling parameters).
- Chart errors are shown even while an AI result is displayed; AI error strings are localizable.

### Look
- **visible** The column drag grip sits in its own space before the title (faint, stronger on hover) instead of floating over the column's left edge, where it touched the previous column's divider and the title.
- **visible** Sort icons read A → Z (ascending) and Z → A (descending) and are larger; the header menu says "Sort A → Z" / "Sort Z → A".

### Behavior
- **behavior** Range filters (number/date) apply with Enter or the new "Apply" button instead of on every keystroke.
- **behavior** Global search skips hidden columns and includes columns that only have a `key`.

### Tooling
- New regression and SSR-hydration tests (`npm test`).

## 0.3.0

No configuration changes are required. Everything below either fixes a bug or adds an option.
Items marked **visible** change how an existing table looks or behaves.

### Rendering
- The body is now rendered row by row (each row shares the header's column template; pinned cells are `position: sticky`). This fixes group-header rows covering only the first column, pinned rows misaligning with column virtualization, expanded panels overlapping content with dynamic heights, dynamic heights measuring only the first column, and `gridcell`s without `row`s for screen readers.
- **visible** Header titles now line up with cell content (the drag grip sits in the padding and appears on hover); right/center-aligned headers line up with their cells.
- **visible** Pinned columns, the sticky header and pinned rows are opaque, so scrolled content no longer shows through them. A divider marks the edge of pinned columns.
- **visible** Header separators are inset dividers instead of full-height lines.
- Long header titles truncate with an ellipsis instead of pushing the sort/filter icons out of view.
- Multi-level column groups of any depth; group headers split correctly around pinned or reordered columns.
- New `align` / `headerAlign` column options.
- **visible** Boolean, `Date` and object cell values render as text instead of blank cells or a crash.
- Menus measure themselves and stay inside the viewport; they close on Escape, outside click, scroll and resize, and support arrow-key navigation.
- The resize guide no longer jumps when you start dragging.

### Behavior
- **visible** Clicking a header sorts it (Shift+click adds a multi-sort column); Enter/Space sort from the keyboard. Dragging starts only after the pointer moves 4px.
- **visible** Double-click an editable cell to edit it (previously only via the context menu).
- Sorting, default text filtering, conditional formatting and aggregations read `dataIndex` (they used the column `key`).
- **visible** The pagination total and page count follow filters and search.
- `pagination.showTotal` output is rendered as-is (it was wrapped in "Showing … of N items").
- Pagination no longer turns on automatically when `onEndReached` is set (infinite scroll).
- `onEndReached` also fires when the loaded rows don't fill the viewport.
- The expand column appears whenever `expandable` is set (it required `rowExpandable`); `showExpandIcon` and `expandIcon` work.
- Numeric row keys work with `expandedRowKeys`, `defaultExpandedRowKeys`, `defaultExpandAllRows` and tree `expandedKeys`.
- Row grouping with `defaultCollapsed`: toggling one group no longer expands every other group. `onGroupToggle` works in uncontrolled mode and `groupHeaderRender` is used.
- Tree data: collapsing a node under `defaultExpandAll` no longer collapses everything; `expandIcon` is used.
- **visible** "Select all" selects the rows that are currently visible after filtering, skips disabled rows, and keeps selections that are filtered out.
- `selectedRows` passed to `onChange`/`onSelect` include rows from every page.
- `onRowReorder(from, to)` indices refer to your `data` array, so they stay correct when sorted, filtered or paginated.
- Header and cell changes (title, `render`, style, theme, accent) always re-render; `columns` prop changes are no longer ignored.
- `defaultHidden` and `defaultPinned` are implemented. When a `hidden`/`pinned`/`width` prop changes, it takes precedence over the user's earlier choice.
- Adding columns keeps the user's drag order (and persisted order) instead of resetting it.
- Select editors return the option's original value type; date editors accept `Date`/ISO values.
- Range filters: clearing both inputs removes the filter; the menu shows a readable summary.
- AI filters use the same row keys as the table.
- Copy falls back to a legacy method on insecure origins and only calls `onCopy` on success.
- Callbacks (`onSortChange`, `onFilterChange`, `onExpandedRowsChange`) fire once (they fired twice under StrictMode).
- Column resize no longer leaks a `mousemove` listener; resize and drag work with touch and pen (pointer events).
- Column persistence no longer writes to localStorage on every render.
- Hydration-safe: system dark-mode detection and saved AI filters no longer cause SSR mismatches.

### Theming
- New `themeOverrides` prop and `BoltTableTheme` tokens; every color is a CSS variable. `accentColor` accepts any CSS color (hex shorthand, `rgb()`, `hsl()`, `oklch()`, `var()`).
- Styles are scoped per table instance: two tables with different accents no longer overwrite each other.
- `styles.pinnedBg`, `styles.pinnedRowBg`, `styles.rowHover` and `styles.rowSelected` keep working (they map onto theme tokens). `classNames.row` / `styles.row` now apply to rows.
- Menus and other popovers inherit the table's theme and font.

### New options
- `sortMode`, `filterMode`, `paginationMode` (`"client" | "server"`). When omitted, the previous inference is kept and a development warning suggests making it explicit.
- `locale` for every built-in string.

### AI
- `aiConfig` (calling the provider from the browser) still works but logs a development warning: the API key is visible to every visitor. Use `onAIQuery` and call the provider from your server.
- AI-generated styles are restricted to safe CSS properties (no URLs); malformed AI operations are dropped.
- **visible** The "Chart" button appears only when `onAIChart` is provided (the built-in fallback wasn't AI-generated).
- **visible** Removed the template "suggestions" dropdown and the session-only search history.
- Default Anthropic model updated; sampling parameters are only sent when configured.

### Deprecated (still working, removal planned for 1.0)
- `gripIcon` → `icons.gripVertical`
- `autoHeight` (already ignored)
- `aiConfig` → `onAIQuery`

### Tooling
- `"use client"` is preserved in the build output.
- Exported `BoltTableProps`, `BoltTableTheme`, `BoltTableThemeOverrides`, `BoltTableLocale`, `DataMode`, `lightTheme`, `darkTheme`, `defaultLocale`.
- `BoltTable<T>` accepts TypeScript `interface` row types (it required an index signature).
- Added unit and component tests (`npm test`), type checking (`npm run typecheck`) and `npm run check` before publish.
- Fixed the `@types/react` 18 / `@types/react-dom` 19 mismatch that made `npm install` fail.
