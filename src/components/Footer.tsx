"use client";

import React from "react";

import type { ClassNamesTypes, StylesTypes } from "../BoltTable";
import {
  type BoltTableIcons,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "../icons";
import type { BoltTableLocale } from "../locale";
import { v } from "../theme";
import { cx } from "../utils";

type PageItem = number | "ellipsis-left" | "ellipsis-right";

/**
 * Always returns at most 7 slots (so controls never shift width while paging),
 * and only collapses a gap into "…" when it hides two or more pages.
 */
export function getPageItems(current: number, total: number): PageItem[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  let left = Math.max(2, current - 1);
  let right = Math.min(total - 1, current + 1);
  if (current <= 4) {
    left = 2;
    right = 5;
  } else if (current >= total - 3) {
    left = total - 4;
    right = total - 1;
  }
  const items: PageItem[] = [1];
  if (left > 2) items.push("ellipsis-left");
  for (let i = left; i <= right; i++) items.push(i);
  if (right < total - 1) items.push("ellipsis-right");
  items.push(total);
  return items;
}

interface PaginationProps {
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
  current: number;
  pageSize: number;
  total: number;
  totalPages: number;
  showTotal?: (total: number, range: [number, number]) => React.ReactNode;
  hidePageSelector?: boolean;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const ICON_12: React.CSSProperties = { width: 12, height: 12 };

export function Pagination({
  locale,
  icons,
  classNames,
  styles,
  current,
  pageSize,
  total,
  totalPages,
  showTotal,
  hidePageSelector,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const rangeStart = total > 0 ? (current - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(current * pageSize, total);
  const options = Array.from(new Set([...(pageSizeOptions ?? [10, 15, 20, 25, 50, 100]), pageSize])).sort(
    (a, b) => a - b,
  );

  const navButton = (page: number, disabled: boolean, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      data-bt-btn="page"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={() => onPageChange(page)}
      className={classNames.paginationButton}
      style={{ ...styles.paginationButton, padding: 0 }}
    >
      {icon}
    </button>
  );

  return (
    <nav
      aria-label={locale.pagination}
      className={classNames.pagination}
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
        alignItems: "center",
        gap: 12,
        minHeight: 36,
        padding: "4px 12px",
        boxSizing: "border-box",
        borderTop: `1px solid ${v("border")}`,
        backgroundColor: v("footerBg"),
        flexShrink: 0,
        ...styles.pagination,
      }}
    >
      <span
        className={classNames.paginationInfo}
        style={{
          color: v("textMuted"),
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          ...styles.paginationInfo,
        }}
      >
        {showTotal ? showTotal(total, [rangeStart, rangeEnd]) : locale.paginationRange(rangeStart, rangeEnd, total)}
      </span>

      <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
        {navButton(1, current <= 1, locale.firstPage, icons?.chevronsLeft ?? <ChevronsLeftIcon style={ICON_12} />)}
        {navButton(current - 1, current <= 1, locale.previousPage, icons?.chevronLeft ?? <ChevronLeftIcon style={ICON_12} />)}
        {getPageItems(current, totalPages).map((item) =>
          typeof item === "number" ? (
            <button
              key={item}
              type="button"
              data-bt-btn="page"
              aria-current={item === current ? "page" : undefined}
              className={cx(classNames.paginationButton, item === current && classNames.paginationActiveButton)}
              style={{
                fontVariantNumeric: "tabular-nums",
                ...styles.paginationButton,
                ...(item === current ? styles.paginationActiveButton : undefined),
              }}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          ) : (
            <span
              key={item}
              aria-hidden="true"
              style={{ minWidth: 24, textAlign: "center", color: v("textMuted"), userSelect: "none" }}
            >
              …
            </span>
          ),
        )}
        {navButton(current + 1, current >= totalPages, locale.nextPage, icons?.chevronRight ?? <ChevronRightIcon style={ICON_12} />)}
        {navButton(totalPages, current >= totalPages, locale.lastPage, icons?.chevronsRight ?? <ChevronsRightIcon style={ICON_12} />)}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", minWidth: 0 }}>
        {!hidePageSelector && (
          <select
            data-bt-input=""
            aria-label={locale.pageSizeOption(pageSize)}
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className={classNames.paginationSelect}
            style={{ height: 24, padding: "0 4px", cursor: "pointer", ...styles.paginationSelect }}
          >
            {options.map((size) => (
              <option key={size} value={size}>
                {locale.pageSizeOption(size)}
              </option>
            ))}
          </select>
        )}
      </div>
    </nav>
  );
}

interface StatusBarProps {
  locale: BoltTableLocale;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
  info: { totalRows: number; filteredRows: number; selectedRows: number; currentPage: number; pageSize: number };
  filterCount: number;
  sortCount: number;
  render?: (info: StatusBarProps["info"]) => React.ReactNode;
}

export function StatusBar({ locale, classNames, styles, info, filterCount, sortCount, render }: StatusBarProps) {
  return (
    <div
      role="status"
      className={classNames.statusBar}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minHeight: 24,
        padding: "4px 12px",
        boxSizing: "border-box",
        borderTop: `1px solid ${v("border")}`,
        fontSize: "0.85em",
        color: v("textMuted"),
        flexShrink: 0,
        ...styles.statusBar,
      }}
    >
      {render ? (
        render(info)
      ) : (
        <>
          <span>{locale.statusRows(info.filteredRows, info.totalRows)}</span>
          {info.selectedRows > 0 && (
            <span style={{ color: v("accent"), fontWeight: 500 }}>{locale.statusSelected(info.selectedRows)}</span>
          )}
          {filterCount > 0 && <span>{locale.statusFilters(filterCount)}</span>}
          {sortCount > 0 && <span>{locale.statusSorted(sortCount)}</span>}
        </>
      )}
    </div>
  );
}
