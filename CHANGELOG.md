# Changelog

## Unreleased (0.2.0)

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
