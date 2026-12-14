"use client";

import React, { CSSProperties, useCallback, useRef, useState } from "react";

import type { ClassNamesTypes, StylesTypes } from "./BoltTable";
import { MenuDivider, MenuItem, Popover, type PopoverAnchor } from "./components/Menu";
import { useLatest, useUnmountCleanup } from "./hooks";
import {
  type BoltTableIcons,
  ArrowDownAZIcon,
  ArrowUpAZIcon,
  EyeOffIcon,
  FilterIcon,
  FilterXIcon,
  GripVerticalIcon,
  PinIcon,
  PinOffIcon,
} from "./icons";
import { defaultLocale, type BoltTableLocale } from "./locale";
import { v } from "./theme";
import type { ColumnContextMenuItem, ColumnType, DataRecord, SortDirection } from "./types";
import { columnLabel, describeFilter, formatRange, isInteractiveTarget, parseRange } from "./utils";

export const Z_HEADER = 10;
export const Z_HEADER_PINNED = 11;
const DRAG_THRESHOLD = 4;
const LONG_PRESS_MS = 500;

interface DraggableHeaderProps {
  /** Column definition for this header cell. */
  column: ColumnType<DataRecord>;
  /** 0-based position in the full grid (the header is placed at `visualIndex + 1`). */
  visualIndex: number;
  /** Called when the user starts resizing this column. */
  onResizeStart?: (columnKey: string, event: React.PointerEvent) => void;
  /** Called once the pointer has moved past the drag threshold. */
  onColumnDragStart?: (columnKey: string, event: PointerEvent, headerElement: HTMLElement) => void;
  styles?: StylesTypes;
  classNames?: ClassNamesTypes;
  hideGripIcon?: boolean;
  gripIcon?: React.ReactNode;
  /** Pixel offset from the pinned edge for sticky positioning. */
  stickyOffset?: number;
  /** Draws a divider on the inner edge of the outermost pinned column. */
  pinEdge?: "left" | "right";
  onTogglePin?: (columnKey: string, pinned: "left" | "right" | false) => void;
  onToggleHide?: (columnKey: string) => void;
  isLastColumn?: boolean;
  sortDirection?: SortDirection;
  /** 1-based priority in a multi-column sort. */
  sortPriority?: number;
  onSort?: (columnKey: string, direction?: SortDirection, additive?: boolean) => void;
  filterValue?: string;
  onFilter?: (columnKey: string, value: string) => void;
  onClearFilter?: (columnKey: string) => void;
  customContextMenuItems?: ColumnContextMenuItem[];
  icons?: BoltTableIcons;
  locale?: BoltTableLocale;
  disabledFilters?: boolean;
  /** CSS grid row placement. */
  headerGridRow?: number | string;
  headerHeight?: number;
  stickyTop?: number;
  onAutoFitColumn?: (columnKey: string) => void;
  /** @deprecated Colors come from the theme; ignored. */
  accentColor?: string;
  /** @deprecated Menus inherit the table theme; ignored. */
  isDark?: boolean;
  /** @deprecated Ignored. */
  isFirstColumn?: boolean;
}

const ICON_12: CSSProperties = { width: 12, height: 12 };

const DraggableHeader = React.memo(function DraggableHeader({
  column,
  visualIndex,
  onResizeStart,
  onColumnDragStart,
  styles,
  classNames,
  hideGripIcon = false,
  gripIcon,
  stickyOffset,
  pinEdge,
  onTogglePin,
  onToggleHide,
  isLastColumn = false,
  sortDirection,
  sortPriority,
  onSort,
  filterValue = "",
  onFilter,
  onClearFilter,
  customContextMenuItems,
  icons,
  locale = defaultLocale,
  disabledFilters,
  headerGridRow = 1,
  headerHeight = 36,
  stickyTop = 0,
  onAutoFitColumn,
}: DraggableHeaderProps) {
  const sortable = column.sortable !== false && !!onSort;
  const filterable = !disabledFilters && column.filterable !== false && !!onFilter;
  const pinned = column.pinned || false;
  const draggable = !pinned && !!onColumnDragStart;
  const label = columnLabel(column);

  const [menu, setMenu] = useState<PopoverAnchor | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const closeMenu = useCallback(() => {
    setMenu(null);
    setFilterOpen(false);
  }, []);

  const cleanupRef = useUnmountCleanup();
  const longPressFiredRef = useRef(false);
  const props = useLatest({ sortable, draggable, onSort, onColumnDragStart, key: column.key });

  const openMenuAt = (x: number, y: number) => {
    setFilterOpen(false);
    setMenu({ type: "point", x, y });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const headerEl = e.currentTarget;
    if (isInteractiveTarget(e.target, headerEl)) return;
    if (e.pointerType === "mouse") e.preventDefault();
    cleanupRef.current?.();

    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    longPressFiredRef.current = false;
    const timer =
      e.pointerType === "mouse"
        ? null
        : setTimeout(() => {
            longPressFiredRef.current = true;
            cleanup();
            openMenuAt(startX, startY);
          }, LONG_PRESS_MS);

    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (dist < DRAG_THRESHOLD) return;
      if (timer) clearTimeout(timer);
      if (!props.current.draggable) return;
      dragging = true;
      cleanup();
      props.current.onColumnDragStart?.(props.current.key, ev, headerEl);
    };
    const onUp = (ev: PointerEvent) => {
      cleanup();
      if (dragging || longPressFiredRef.current) return;
      if (ev.type === "pointercancel") return;
      if (props.current.sortable) props.current.onSort?.(props.current.key, undefined, ev.shiftKey);
    };
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      cleanupRef.current = null;
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    cleanupRef.current = cleanup;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if ((e.key === "Enter" || e.key === " ") && sortable) {
      e.preventDefault();
      onSort?.(column.key, undefined, e.shiftKey);
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      openMenuAt(r.left, r.bottom);
    }
  };

  const zIndex = pinned ? Z_HEADER_PINNED : Z_HEADER;
  // Title edges must line up with cell content: right-aligned headers put the
  // indicators before the title, centered headers float them at the edge.
  const align = column.headerAlign ?? column.align ?? "left";
  const style: CSSProperties = {
    position: "sticky",
    top: stickyTop,
    zIndex,
    ...(pinned === "left" ? { left: stickyOffset ?? 0 } : pinned === "right" ? { right: stickyOffset ?? 0 } : null),
    gridColumn: visualIndex + 1,
    gridRow: headerGridRow,
    height: headerHeight,
    minWidth: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: align === "center" ? "center" : "flex-start",
    flexDirection: align === "right" ? "row-reverse" : "row",
    gap: 4,
    padding: "0 8px",
    boxSizing: "border-box",
    overflow: "hidden",
    whiteSpace: "nowrap",
    fontWeight: 500,
    userSelect: "none",
    touchAction: draggable ? "none" : undefined,
    cursor: sortable ? "pointer" : draggable ? "grab" : "default",
    color: v("headerText"),
    backgroundColor: v("headerBg"),
    borderBottom: `1px solid ${v("border")}`,
    ...(pinEdge === "left"
      ? { boxShadow: `inset -1px 0 0 ${v("border")}` }
      : pinEdge === "right"
        ? { boxShadow: `inset 1px 0 0 ${v("border")}` }
        : null),
    ...column.style,
    ...(pinned ? styles?.pinnedHeader : undefined),
    ...styles?.header,
  };

  const sortIconColor: CSSProperties = { color: v("sortIcon"), display: "inline-flex", alignItems: "center", gap: 1, flexShrink: 0 };
  const indicatorsStyle: CSSProperties =
    align === "center"
      ? { position: "absolute", right: pinned ? 30 : 10, top: 0, bottom: 0, display: "flex", alignItems: "center", gap: 4, pointerEvents: "none" }
      : { display: "flex", alignItems: "center", gap: 4, flexShrink: 0, flexDirection: align === "right" ? "row-reverse" : "row" };
  const showSeparator = !isLastColumn && !pinEdge;

  const filterLabels = {
    from: locale.rangeFrom,
    to: locale.rangeTo,
    min: locale.rangeMin,
    max: locale.rangeMax,
  };

  // ── Menu sections (joined with dividers so there are never doubled/trailing lines) ──
  const sections: React.ReactNode[] = [];
  const itemStyle = styles?.contextMenuItem;
  if (sortable) {
    sections.push(
      <React.Fragment key="sort">
        <MenuItem
          icon={icons?.sortAsc ?? <ArrowUpAZIcon style={ICON_12} />}
          active={sortDirection === "asc"}
          style={itemStyle}
          onClick={(e) => {
            onSort?.(column.key, "asc", e.shiftKey);
            closeMenu();
          }}
        >
          {locale.sortAscending}
        </MenuItem>
        <MenuItem
          icon={icons?.sortDesc ?? <ArrowDownAZIcon style={ICON_12} />}
          active={sortDirection === "desc"}
          style={itemStyle}
          onClick={(e) => {
            onSort?.(column.key, "desc", e.shiftKey);
            closeMenu();
          }}
        >
          {locale.sortDescending}
        </MenuItem>
      </React.Fragment>,
    );
  }
  if (filterable) {
    sections.push(
      <React.Fragment key="filter">
        {filterOpen ? (
          <FilterEditor
            column={column}
            value={filterValue}
            locale={locale}
            onChange={(val) => onFilter?.(column.key, val)}
            onSubmit={(val) => {
              onFilter?.(column.key, val);
              closeMenu();
            }}
          />
        ) : (
          <MenuItem
            icon={icons?.filter ?? <FilterIcon style={ICON_12} />}
            style={itemStyle}
            onClick={() => setFilterOpen(true)}
          >
            {filterValue ? locale.filteredBy(describeFilter(column, filterValue, filterLabels)) : locale.filterColumn}
          </MenuItem>
        )}
        {filterValue && (
          <MenuItem
            danger
            icon={icons?.filterClear ?? <FilterXIcon style={ICON_12} />}
            style={itemStyle}
            onClick={() => {
              onClearFilter?.(column.key);
              closeMenu();
            }}
          >
            {locale.clearFilter}
          </MenuItem>
        )}
      </React.Fragment>,
    );
  }
  if (onTogglePin) {
    const pinIcon = icons?.pin ?? <PinIcon style={ICON_12} />;
    const pinOffIcon = icons?.pinOff ?? <PinOffIcon style={ICON_12} />;
    sections.push(
      <React.Fragment key="pin">
        <MenuItem
          icon={pinned === "left" ? pinOffIcon : pinIcon}
          style={itemStyle}
          onClick={() => {
            onTogglePin(column.key, pinned === "left" ? false : "left");
            closeMenu();
          }}
        >
          {pinned === "left" ? locale.unpinLeft : locale.pinLeft}
        </MenuItem>
        <MenuItem
          icon={pinned === "right" ? pinOffIcon : pinIcon}
          style={itemStyle}
          onClick={() => {
            onTogglePin(column.key, pinned === "right" ? false : "right");
            closeMenu();
          }}
        >
          {pinned === "right" ? locale.unpinRight : locale.pinRight}
        </MenuItem>
      </React.Fragment>,
    );
  }
  if (!pinned && onToggleHide) {
    sections.push(
      <MenuItem
        key="hide"
        icon={icons?.eyeOff ?? <EyeOffIcon style={ICON_12} />}
        style={itemStyle}
        onClick={() => {
          onToggleHide(column.key);
          closeMenu();
        }}
      >
        {locale.hideColumn}
      </MenuItem>,
    );
  }
  if (customContextMenuItems && customContextMenuItems.length > 0) {
    sections.push(
      <React.Fragment key="custom">
        {customContextMenuItems.map((item) => (
          <MenuItem
            key={item.key}
            danger={item.danger}
            disabled={item.disabled}
            icon={typeof item.icon === "function" ? item.icon(column.key) : item.icon}
            style={itemStyle}
            onClick={() => {
              if (item.disabled) return;
              item.onClick?.(column.key);
              closeMenu();
            }}
          >
            {typeof item.label === "function" ? item.label(column.key) : item.label}
          </MenuItem>
        ))}
      </React.Fragment>,
    );
  }

  const grip = !hideGripIcon && draggable && (
    <span
      data-bt-grip=""
      aria-hidden="true"
      style={{
        position: "absolute",
        left: -2,
        top: "50%",
        transform: "translateY(-50%)",
        display: "flex",
        pointerEvents: "none",
        cursor: "grab",
      }}
    >
      {icons?.gripVertical ?? gripIcon ?? <GripVerticalIcon style={ICON_12} />}
    </span>
  );

  return (
    <>
      <div
        role="columnheader"
        aria-colindex={visualIndex + 1}
        aria-sort={sortDirection === "asc" ? "ascending" : sortDirection === "desc" ? "descending" : undefined}
        tabIndex={0}
        data-bt-header=""
        data-bt-focusable=""
        data-column-key={column.key}
        data-bt-pinned={pinned || undefined}
        data-bt-sep={showSeparator ? "" : undefined}
        className={[column.className, classNames?.header, pinned ? classNames?.pinnedHeader : undefined]
          .filter(Boolean)
          .join(" ") || undefined}
        style={style}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenuAt(e.clientX, e.clientY);
        }}
      >
        {grip}

        <span data-bt-header-title="" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
          {column.title}
        </span>

        <span style={indicatorsStyle}>
        {sortDirection === "asc" || sortDirection === "desc" ? (
          <span style={sortIconColor}>
            {sortDirection === "asc"
              ? (icons?.sortAsc ?? <ArrowUpAZIcon style={ICON_12} />)
              : (icons?.sortDesc ?? <ArrowDownAZIcon style={ICON_12} />)}
            {sortPriority != null && sortPriority > 0 && (
              <span style={{ fontSize: "0.7em", fontWeight: 700, lineHeight: 1, minWidth: 6, textAlign: "center" }}>
                {sortPriority}
              </span>
            )}
          </span>
        ) : (
          sortable && (
            <span data-bt-sort-hint="" style={{ display: "inline-flex", flexShrink: 0 }}>
              {icons?.sortAsc ?? <ArrowUpAZIcon style={ICON_12} />}
            </span>
          )
        )}

        {filterValue && (
          <span style={{ color: v("filterIcon"), display: "inline-flex", flexShrink: 0 }}>
            {icons?.filter ?? <FilterIcon style={{ width: 10, height: 10 }} />}
          </span>
        )}
        </span>

        {pinned && onTogglePin && (
          <button
            type="button"
            data-bt-btn="icon-sm"
            aria-label={locale.unpinColumn}
            title={locale.unpinColumn}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(column.key, false);
            }}
            style={
              align === "right"
                ? { color: v("accent"), marginRight: "auto", marginLeft: -4 }
                : { color: v("accent"), marginLeft: "auto", marginRight: -4 }
            }
          >
            {icons?.pinOff ?? <PinOffIcon style={ICON_12} />}
          </button>
        )}

        {!pinned && onResizeStart && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={locale.resizeColumn(label)}
            data-bt-resize=""
            data-bt-interactive=""
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              onResizeStart(column.key, e);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onAutoFitColumn?.(column.key);
            }}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              width: 8,
              cursor: "col-resize",
              touchAction: "none",
              zIndex: 1,
            }}
          >
            <div
              data-bt-resize-line=""
              style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: 2, backgroundColor: v("resizeLine") }}
            />
          </div>
        )}
      </div>

      {menu && sections.length > 0 && (
        <Popover anchor={menu} onClose={closeMenu} ariaLabel={label}>
          {sections.map((section, i) => (
            <React.Fragment key={i}>
              {i > 0 && <MenuDivider />}
              {section}
            </React.Fragment>
          ))}
        </Popover>
      )}
    </>
  );
});

function FilterEditor({
  column,
  value,
  locale,
  onChange,
  onSubmit,
}: {
  column: ColumnType<DataRecord>;
  value: string;
  locale: BoltTableLocale;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
}) {
  const range = parseRange(value) ?? ["", ""];
  const [from, setFrom] = useState(range[0]);
  const [to, setTo] = useState(range[1]);

  if (column.filterType === "dateRange" || column.filterType === "numberRange") {
    const type = column.filterType === "dateRange" ? "date" : "number";
    const labels =
      column.filterType === "dateRange" ? [locale.rangeFrom, locale.rangeTo] : [locale.rangeMin, locale.rangeMax];
    const update = (nextFrom: string, nextTo: string) => {
      setFrom(nextFrom);
      setTo(nextTo);
      onChange(formatRange(nextFrom, nextTo));
    };
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          alignItems: "center",
          gap: "6px 8px",
          padding: "6px 12px",
        }}
        onKeyDown={(e) => e.key === "Enter" && onSubmit(formatRange(from, to))}
      >
        <label style={{ color: v("textMuted") }}>{labels[0]}</label>
        <input
          data-bt-input=""
          type={type}
          autoFocus
          value={from}
          placeholder={labels[0]}
          onChange={(e) => update(e.target.value, to)}
          style={{ width: "100%" }}
        />
        <label style={{ color: v("textMuted") }}>{labels[1]}</label>
        <input
          data-bt-input=""
          type={type}
          value={to}
          placeholder={labels[1]}
          onChange={(e) => update(from, e.target.value)}
          style={{ width: "100%" }}
        />
      </div>
    );
  }

  return (
    <div style={{ padding: "6px 12px" }}>
      <input
        data-bt-input=""
        type="text"
        autoFocus
        defaultValue={value}
        placeholder={locale.filterPlaceholder}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSubmit((e.target as HTMLInputElement).value.trim());
        }}
        style={{ width: "100%" }}
      />
    </div>
  );
}

DraggableHeader.displayName = "DraggableHeader";

export default DraggableHeader;
