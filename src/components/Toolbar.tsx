"use client";

import React, { useMemo, useRef, useState } from "react";

import type { ClassNamesTypes, StylesTypes } from "../BoltTable";
import {
  type BoltTableIcons,
  ColumnsIcon,
  FilterIcon,
  LoaderIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
  BarChartIcon,
  ChartColumnIcon,
  XIcon,
} from "../icons";
import type { BoltTableLocale } from "../locale";
import { v } from "../theme";
import type { AIState } from "../useAI";
import { MenuLabel, Popover } from "./Menu";

const ICON_14: React.CSSProperties = { width: 14, height: 14 };

export interface ColumnPickerEntry {
  key: string;
  label: string;
  hidden: boolean;
  /** Pinned columns can't be hidden. */
  locked: boolean;
}

interface ToolbarProps {
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
  search?: { value: string; onChange: (value: string) => void };
  columnPicker?: {
    label?: React.ReactNode;
    entries: ColumnPickerEntry[];
    onToggle: (key: string) => void;
  };
  filterBuilder?: { open: boolean; activeCount: number; onToggle: () => void };
  content?: React.ReactNode;
  right?: React.ReactNode;
  ai?: {
    state: AIState;
    /** AI is the only toolbar item: the bar is always open and can't be closed. */
    only: boolean;
    placeholder: string;
    buttonLabel?: React.ReactNode;
  };
}

export function Toolbar({
  locale,
  icons,
  classNames,
  styles,
  search,
  columnPicker,
  filterBuilder,
  content,
  right,
  ai,
}: ToolbarProps) {
  const aiOpen = !!ai && (ai.only || ai.state.barOpen);

  return (
    <div
      className={classNames.toolbar}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 8,
        minHeight: 40,
        padding: "6px 8px",
        boxSizing: "border-box",
        borderBottom: `1px solid ${v("border")}`,
        flexShrink: 0,
        ...styles.toolbar,
      }}
    >
      <div
        aria-hidden={aiOpen || undefined}
        data-bt-animated=""
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flex: "1 1 0%",
          minWidth: 0,
          opacity: aiOpen ? 0 : 1,
          transform: aiOpen ? "scale(0.98)" : "none",
          transition: "opacity 0.2s ease, transform 0.2s ease",
          pointerEvents: aiOpen ? "none" : "auto",
          visibility: aiOpen ? "hidden" : "visible",
        }}
      >
        {search && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, flex: "1 1 0%", minWidth: 0 }}>
            <span style={{ display: "flex", color: v("textMuted"), flexShrink: 0 }}>
              {icons?.search ?? <SearchIcon style={ICON_14} />}
            </span>
            <input
              type="text"
              data-bt-input="bare"
              aria-label={locale.searchPlaceholder}
              placeholder={locale.searchPlaceholder}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && search.value) search.onChange("");
              }}
              className={classNames.searchInput}
              style={{ flex: "1 1 0%", ...styles.searchInput }}
            />
            {search.value && (
              <button
                type="button"
                data-bt-btn="icon-sm"
                aria-label={locale.clearSearch}
                title={locale.clearSearch}
                onClick={() => search.onChange("")}
              >
                {icons?.close ?? <XIcon style={{ width: 12, height: 12 }} />}
              </button>
            )}
          </div>
        )}
        {content}
        {columnPicker && <ColumnPicker {...columnPicker} locale={locale} icons={icons} />}
        {filterBuilder && (
          <button
            type="button"
            data-bt-btn="outline"
            data-active={filterBuilder.open || filterBuilder.activeCount > 0 ? "" : undefined}
            aria-expanded={filterBuilder.open}
            onClick={filterBuilder.onToggle}
            title={locale.filterBuilder}
          >
            {icons?.filter ?? <FilterIcon style={ICON_14} />}
            <span>{locale.filters}</span>
            {filterBuilder.activeCount > 0 && <Badge>{filterBuilder.activeCount}</Badge>}
          </button>
        )}
        {ai && !ai.only && ai.state.savedFilters.length > 0 && (
          <SavedFilters state={ai.state} locale={locale} icons={icons} />
        )}
        {ai && (
          <button
            type="button"
            data-bt-btn="outline"
            data-active=""
            onClick={() => ai.state.setBarOpen(true)}
            title={locale.askAI}
            style={{ fontWeight: 500 }}
          >
            {icons?.sparkles ?? <SparklesIcon style={ICON_14} />}
            <span>{ai.buttonLabel ?? locale.askAI}</span>
          </button>
        )}
        {ai?.state.canInsights && (
          <button
            type="button"
            data-bt-btn="outline"
            onClick={ai.state.runInsights}
            disabled={ai.state.insightsLoading}
            title={locale.aiInsightsTitle}
            style={{ cursor: ai.state.insightsLoading ? "wait" : undefined }}
          >
            <BarChartIcon style={ICON_14} />
            <span>{ai.state.insightsLoading ? locale.aiAnalyzing : locale.aiInsights}</span>
          </button>
        )}
        {ai?.state.canChart && (
          <button
            type="button"
            data-bt-btn="outline"
            onClick={ai.state.runChart}
            disabled={ai.state.chartLoading}
            title={locale.aiChart}
            style={{ cursor: ai.state.chartLoading ? "wait" : undefined }}
          >
            <ChartColumnIcon style={ICON_14} />
            <span>{ai.state.chartLoading ? locale.aiGenerating : locale.aiChart}</span>
          </button>
        )}
        {right}
      </div>

      {ai && <AIBar {...ai} open={aiOpen} locale={locale} icons={icons} classNames={classNames} styles={styles} />}
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span
      style={{
        minWidth: 16,
        height: 16,
        padding: "0 4px",
        boxSizing: "border-box",
        borderRadius: 8,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "0.8em",
        fontWeight: 600,
        background: v("accent"),
        color: v("accentContrast"),
      }}
    >
      {children}
    </span>
  );
}

function ColumnPicker({
  label,
  entries,
  onToggle,
  locale,
  icons,
}: NonNullable<ToolbarProps["columnPicker"]> & { locale: BoltTableLocale; icons?: BoltTableIcons }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const anchor = useMemo(
    () => (open && buttonRef.current ? { type: "element" as const, element: buttonRef.current, align: "end" as const } : null),
    [open],
  );
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-bt-btn="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={locale.columnSettings}
      >
        {icons?.columns ?? <ColumnsIcon style={ICON_14} />}
        <span>{label ?? locale.columns}</span>
      </button>
      {anchor && (
        <Popover
          role="dialog"
          ariaLabel={locale.columnSettings}
          anchor={anchor}
          onClose={() => setOpen(false)}
          minWidth={200}
          maxWidth={320}
          style={{ maxHeight: 360 }}
        >
          {entries.map((entry) => (
            <label
              key={entry.key}
              data-bt-menu-item=""
              style={{
                cursor: entry.locked ? "not-allowed" : "pointer",
                opacity: entry.locked ? 0.5 : 1,
              }}
            >
              <input
                type="checkbox"
                data-bt-check=""
                checked={!entry.hidden}
                disabled={entry.locked}
                onChange={() => onToggle(entry.key)}
              />
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{entry.label}</span>
            </label>
          ))}
        </Popover>
      )}
    </>
  );
}

function SavedFilters({
  state,
  locale,
  icons,
}: {
  state: AIState;
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const anchor = useMemo(
    () => (open && buttonRef.current ? { type: "element" as const, element: buttonRef.current, align: "end" as const } : null),
    [open],
  );
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-bt-btn="outline"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={locale.aiSavedFilters}
      >
        {icons?.filter ?? <FilterIcon style={ICON_14} />}
        <span>{state.savedFilters.length}</span>
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          onClose={() => setOpen(false)}
          minWidth={240}
          maxWidth={360}
          ariaLabel={locale.aiSavedFilters}
        >
          <MenuLabel>{locale.aiSavedFilters}</MenuLabel>
          {state.savedFilters.map((f, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", paddingRight: 6 }}>
              <button
                type="button"
                role="menuitem"
                data-bt-menu-item=""
                tabIndex={-1}
                onClick={() => {
                  state.applySaved(f);
                  setOpen(false);
                }}
                style={{ flex: "1 1 auto", minWidth: 0 }}
              >
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{f.label}</span>
              </button>
              <button
                type="button"
                data-bt-btn="icon-sm"
                aria-label={locale.aiRemove}
                title={locale.aiRemove}
                onClick={() => state.removeSaved(i)}
              >
                {icons?.close ?? <XIcon style={{ width: 10, height: 10 }} />}
              </button>
            </div>
          ))}
        </Popover>
      )}
    </>
  );
}

function AIBar({
  state,
  only,
  placeholder,
  open,
  locale,
  icons,
  classNames,
  styles,
}: NonNullable<ToolbarProps["ai"]> & {
  open: boolean;
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(open);
  React.useEffect(() => {
    if (open && !wasOpen.current) inputRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  const canSend = !!state.query.trim() && !state.loading;
  return (
    <div
      className={classNames.aiBar}
      aria-hidden={!open || undefined}
      data-bt-animated=""
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "0 8px",
        opacity: open ? 1 : 0,
        transform: open ? "none" : "translateX(24px)",
        transition: "opacity 0.25s cubic-bezier(0.4,0,0.2,1), transform 0.25s cubic-bezier(0.4,0,0.2,1)",
        pointerEvents: open ? "auto" : "none",
        visibility: open ? "visible" : "hidden",
        background: v("background"),
        ...styles.aiBar,
      }}
    >
      <span style={{ display: "flex", color: v("accent"), flexShrink: 0 }}>
        {icons?.sparkles ?? <SparklesIcon style={{ width: 16, height: 16 }} />}
      </span>
      <input
        ref={inputRef}
        type="text"
        data-bt-input="bare"
        aria-label={placeholder}
        placeholder={placeholder}
        value={state.query}
        disabled={state.loading}
        onChange={(e) => state.setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") state.submit();
          if (e.key === "Escape" && !only) state.closeBar();
        }}
        style={{ flex: "1 1 0%" }}
      />
      {only && state.savedFilters.length > 0 && <SavedFilters state={state} locale={locale} icons={icons} />}
      <button
        type="button"
        data-bt-btn={canSend || state.loading ? "primary" : "outline"}
        onClick={state.submit}
        disabled={!canSend}
        aria-label={locale.aiSend}
        title={locale.aiSend}
        style={{ width: 32, padding: 0 }}
      >
        {state.loading
          ? (icons?.loader ?? <LoaderIcon style={{ ...ICON_14, animation: "bt-spin 1s linear infinite" }} />)
          : (icons?.send ?? <SendIcon style={ICON_14} />)}
      </button>
      {!only && (
        <button
          type="button"
          data-bt-btn="icon"
          onClick={state.closeBar}
          aria-label={locale.aiClose}
          title={locale.aiClose}
        >
          {icons?.close ?? <XIcon style={ICON_14} />}
        </button>
      )}
    </div>
  );
}
