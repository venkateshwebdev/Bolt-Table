"use client";

import React, { useEffect, useRef } from "react";

import type { ClassNamesTypes, StylesTypes } from "../BoltTable";
import { type BoltTableIcons, FilterIcon, PlusIcon, XIcon } from "../icons";
import type { BoltTableLocale } from "../locale";
import { v } from "../theme";
import { FILTER_OPERATORS } from "../utils";

export interface FilterBuilderRule {
  id: number;
  column: string;
  operator: string;
  value: string;
}

interface FilterBuilderProps {
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
  columns: Array<{ key: string; label: string }>;
  rules: FilterBuilderRule[];
  logic: "and" | "or";
  onRulesChange: (rules: FilterBuilderRule[]) => void;
  onLogicChange: (logic: "and" | "or") => void;
  onAddRule: () => void;
  onClearAll: () => void;
  onApply: () => void;
  onClose: () => void;
}

const FIELD_LABEL: React.CSSProperties = { fontSize: "0.85em", color: v("textMuted"), marginBottom: 4 };

export function FilterBuilder({
  locale,
  icons,
  classNames,
  styles,
  columns,
  rules,
  logic,
  onRulesChange,
  onLogicChange,
  onAddRule,
  onClearAll,
  onApply,
  onClose,
}: FilterBuilderProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus the first rule once on open (not on every re-render, which would steal focus while typing).
  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>("select, input")?.focus({ preventScroll: true });
  }, []);

  const update = (id: number, patch: Partial<FilterBuilderRule>) =>
    onRulesChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={locale.filterBuilder}
      data-bt-drawer=""
      className={classNames.filterDrawer}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        } else if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") onApply();
      }}
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        width: 340,
        maxWidth: "85%",
        zIndex: 50,
        display: "flex",
        flexDirection: "column",
        background: v("menuBg"),
        color: v("menuText"),
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        borderLeft: `1px solid ${v("border")}`,
        boxShadow: "-4px 0 20px rgba(0,0,0,0.15)",
        animation: "bt-drawer-in 0.2s ease",
        ...styles.filterDrawer,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 8px 8px 14px",
          borderBottom: `1px solid ${v("border")}`,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
          {icons?.filter ?? <FilterIcon style={{ width: 14, height: 14 }} />}
          {locale.filterBuilder}
        </div>
        <button type="button" data-bt-btn="icon" aria-label={locale.close} title={locale.close} onClick={onClose}>
          {icons?.close ?? <XIcon style={{ width: 14, height: 14 }} />}
        </button>
      </div>

      <div style={{ padding: "10px 14px", borderBottom: `1px solid ${v("border")}`, flexShrink: 0 }}>
        <div style={FIELD_LABEL}>{locale.filterLogic}</div>
        <div role="radiogroup" style={{ display: "flex", gap: 6 }}>
          {(["and", "or"] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={logic === l}
              data-bt-btn="outline"
              data-active={logic === l ? "" : undefined}
              onClick={() => onLogicChange(l)}
              style={{ flex: 1, fontWeight: 500 }}
            >
              {l === "and" ? locale.matchAll : locale.matchAny}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          flex: "1 1 0%",
          overflowY: "auto",
          padding: "10px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {rules.map((rule, i) => (
          <div
            key={rule.id}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              padding: 10,
              borderRadius: v("radius"),
              border: `1px solid ${v("border")}`,
              background: "rgba(128,128,128,0.04)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: "0.85em", color: v("textMuted"), fontWeight: 500 }}>#{i + 1}</span>
              <button
                type="button"
                data-bt-btn="icon-sm"
                aria-label={locale.removeCondition}
                title={locale.removeCondition}
                disabled={rules.length <= 1}
                onClick={() => onRulesChange(rules.filter((r) => r.id !== rule.id))}
                style={{ color: v("danger") }}
              >
                {icons?.close ?? <XIcon style={{ width: 12, height: 12 }} />}
              </button>
            </div>
            <label style={{ display: "block" }}>
              <div style={FIELD_LABEL}>{locale.column}</div>
              <select
                data-bt-input=""
                value={rule.column}
                onChange={(e) => update(rule.id, { column: e.target.value })}
                style={{ width: "100%" }}
              >
                <option value="">{locale.selectColumn}</option>
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "block" }}>
              <div style={FIELD_LABEL}>{locale.operator}</div>
              <select
                data-bt-input=""
                value={rule.operator}
                onChange={(e) => update(rule.id, { operator: e.target.value })}
                style={{ width: "100%" }}
              >
                {FILTER_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {locale.operators[op]}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "block" }}>
              <div style={FIELD_LABEL}>{locale.value}</div>
              <input
                data-bt-input=""
                type="text"
                value={rule.value}
                placeholder={locale.enterValue}
                onChange={(e) => update(rule.id, { value: e.target.value })}
                style={{ width: "100%" }}
              />
            </label>
          </div>
        ))}

        <button
          type="button"
          data-bt-btn=""
          onClick={onAddRule}
          style={{
            height: 34,
            border: `1px dashed ${v("border")}`,
            color: v("accent"),
            fontWeight: 500,
          }}
        >
          <PlusIcon style={{ width: 14, height: 14 }} />
          {locale.addCondition}
        </button>
      </div>

      <div
        style={{
          padding: "10px 14px",
          borderTop: `1px solid ${v("border")}`,
          display: "flex",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <button type="button" data-bt-btn="outline" onClick={onClearAll} style={{ flex: 1, fontWeight: 500 }}>
          {locale.clearAll}
        </button>
        <button type="button" data-bt-btn="primary" onClick={onApply} style={{ flex: 1 }}>
          {locale.applyFilters}
        </button>
      </div>
    </div>
  );
}
