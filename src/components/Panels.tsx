"use client";

import React from "react";

import type { ClassNamesTypes, StylesTypes } from "../BoltTable";
import { type BoltTableIcons, BarChartIcon, CheckIcon, SaveIcon, SparklesIcon, XIcon } from "../icons";
import type { BoltTableLocale } from "../locale";
import { v } from "../theme";
import type { AIState } from "../useAI";

const tint = (percent: number) => `color-mix(in srgb, ${v("accent")} ${percent}%, transparent)`;

function CloseButton({ label, onClick, icons }: { label: string; onClick: () => void; icons?: BoltTableIcons }) {
  return (
    <button
      type="button"
      data-bt-btn="icon-sm"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ position: "absolute", top: 6, right: 6, zIndex: 1 }}
    >
      {icons?.close ?? <XIcon style={{ width: 12, height: 12 }} />}
    </button>
  );
}

/** AI insights, chart, result and error strips shown between the toolbar and the grid. */
export function AIPanels({
  ai,
  locale,
  icons,
}: {
  ai: AIState;
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
}) {
  const strip: React.CSSProperties = {
    borderBottom: `1px solid ${v("border")}`,
    flexShrink: 0,
    position: "relative",
  };
  return (
    <>
      {ai.insights && (
        <div
          role="region"
          aria-label={locale.aiInsightsTitle}
          style={{
            ...strip,
            padding: "10px 36px 10px 12px",
            lineHeight: 1.6,
            maxHeight: 200,
            overflowY: "auto",
            whiteSpace: "pre-wrap",
            background: `linear-gradient(90deg, ${tint(3)}, transparent)`,
          }}
        >
          <CloseButton label={locale.close} onClick={() => ai.setInsights(null)} icons={icons} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              marginBottom: 6,
              fontWeight: 600,
              fontSize: "0.85em",
              color: v("accent"),
            }}
          >
            <BarChartIcon style={{ width: 12, height: 12 }} />
            {locale.aiInsightsTitle}
          </div>
          {ai.insights}
        </div>
      )}

      {ai.chart && (
        <div style={{ ...strip, padding: 8 }}>
          <CloseButton label={locale.close} onClick={() => ai.setChart(null)} icons={icons} />
          {ai.chart}
        </div>
      )}

      {ai.result && (
        <div
          role="status"
          style={{
            ...strip,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 12px",
            background: `linear-gradient(90deg, ${tint(4)}, transparent)`,
          }}
        >
          <span style={{ color: v("accent"), display: "flex", flexShrink: 0 }}>
            {icons?.sparkles ?? <SparklesIcon style={{ width: 14, height: 14 }} />}
          </span>
          <span style={{ flex: "1 1 0%", minWidth: 0, opacity: 0.85 }}>{ai.result.message}</span>
          <button
            type="button"
            data-bt-btn="outline"
            data-active=""
            onClick={ai.saveCurrent}
            disabled={ai.justSaved}
            style={{ height: 24, fontSize: "0.85em", fontWeight: 500, opacity: 1 }}
          >
            {ai.justSaved ? <CheckIcon style={{ width: 10, height: 10 }} /> : <SaveIcon style={{ width: 10, height: 10 }} />}
            <span>{ai.justSaved ? locale.aiSaved : locale.aiSaveFilter}</span>
          </button>
          <button
            type="button"
            data-bt-btn="outline"
            onClick={ai.clear}
            style={{ height: 24, fontSize: "0.85em" }}
          >
            {icons?.close ?? <XIcon style={{ width: 10, height: 10 }} />}
            <span>{locale.aiClear}</span>
          </button>
        </div>
      )}

      {ai.error && !ai.result && (
        <div
          role="alert"
          style={{
            ...strip,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 12px",
            borderBottomColor: `color-mix(in srgb, ${v("danger")} 25%, transparent)`,
            background: `color-mix(in srgb, ${v("danger")} 6%, transparent)`,
            color: v("danger"),
          }}
        >
          <span style={{ flex: "1 1 0%", minWidth: 0 }}>{ai.error}</span>
          <button
            type="button"
            data-bt-btn="icon-sm"
            aria-label={locale.close}
            onClick={() => ai.setError(null)}
            style={{ color: v("danger") }}
          >
            {icons?.close ?? <XIcon style={{ width: 12, height: 12 }} />}
          </button>
        </div>
      )}
    </>
  );
}

export function MasterDetailPanel({
  locale,
  icons,
  classNames,
  styles,
  onClose,
  children,
}: {
  locale: BoltTableLocale;
  icons?: BoltTableIcons;
  classNames: ClassNamesTypes;
  styles: StylesTypes;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="region"
      className={classNames.masterDetailPanel}
      style={{
        borderTop: `2px solid ${v("accent")}`,
        padding: 12,
        flexShrink: 0,
        maxHeight: "40%",
        overflow: "auto",
        position: "relative",
        ...styles.masterDetailPanel,
      }}
    >
      <button
        type="button"
        data-bt-btn="outline"
        aria-label={locale.closeDetail}
        title={locale.closeDetail}
        onClick={onClose}
        style={{ position: "absolute", top: 8, right: 8, width: 24, height: 24, padding: 0, color: v("textMuted") }}
      >
        {icons?.close ?? <XIcon style={{ width: 12, height: 12 }} />}
      </button>
      {children}
    </div>
  );
}
