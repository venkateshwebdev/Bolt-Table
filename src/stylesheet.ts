import { darkTheme, lightTheme, themeToCss } from "./theme";

/**
 * Builds the per-instance stylesheet. Every selector is scoped to one table's
 * `data-bt-root` attribute (shared by the wrapper and its portalled menus) and
 * wrapped in `:where()` so it has zero specificity — any user `className`
 * (Tailwind, CSS modules, …) overrides it without `!important`.
 */
/**
 * Static values for the tokens derived with `color-mix()`, for browsers without it
 * (Safari < 16.2, Chrome < 111). Without these, opaque surfaces such as pinned
 * columns would turn transparent and show scrolled content through them.
 */
const SHARED_FALLBACK = {
  focusRing: "rgba(24, 144, 255, 0.6)",
  rowSelectedBg: "rgba(24, 144, 255, 0.08)",
  rowSelectedHoverBg: "rgba(24, 144, 255, 0.14)",
};
const LIGHT_FALLBACK = {
  ...SHARED_FALLBACK,
  headerBg: "#f8f8f8",
  pinnedColumnBg: "#f8f8f8",
  footerBg: "#f8f8f8",
  expandedRowBg: "#fafafa",
  groupHeaderBg: "#f6f9ff",
};
const DARK_FALLBACK = {
  ...SHARED_FALLBACK,
  headerBg: "#171717",
  pinnedColumnBg: "#171717",
  footerBg: "#171717",
  expandedRowBg: "#141414",
  groupHeaderBg: "#10151c",
};

export function buildStylesheet(rootId: string, isDark: boolean): string {
  const S = `[data-bt-root="${rootId.replace(/["\\]/g, "\\$&")}"]`;
  // Zero-specificity wrapper. Pseudo-elements aren't allowed inside :where(), so they stay outside it.
  const w = (selector: string) =>
    selector
      .split(",")
      .map((part) => {
        const sel = part.trim().replace(/&/g, S);
        const m = /(::[\w-]+(?::[\w-]+)*)$/.exec(sel);
        return m ? `:where(${sel.slice(0, m.index)})${m[1]}` : `:where(${sel})`;
      })
      .join(", ");
  const state = "linear-gradient(var(--bt-row-state), var(--bt-row-state))";
  const rowBg = "linear-gradient(var(--bt-row-bg), var(--bt-row-bg))";

  // Rows paint a plain background color; the hover/selected tint is layered on top
  // only for rows that need it, so idle rows don't paint gradient layers while scrolling.
  return `
${w("&")}{${themeToCss(isDark ? darkTheme : lightTheme)}}
@keyframes bt-pulse{0%,100%{opacity:1}50%{opacity:.5}}
@keyframes bt-spin{to{transform:rotate(360deg)}}
@keyframes bt-drawer-in{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes bt-pop-in{from{opacity:0;transform:scale(.98)}to{opacity:1;transform:none}}

${w("& [data-bt-row]")}{--bt-row-state:transparent;--bt-row-bg:transparent;background-color:var(--bt-row-bg)}
${w("& [data-bt-row]:not([data-bt-static]):hover")}{--bt-row-state:var(--bt-row-hover-bg);background-image:${state}}
${w('& [data-bt-row][aria-selected="true"]')}{--bt-row-state:var(--bt-row-selected-bg);background-image:${state}}
${w('& [data-bt-row][aria-selected="true"]:not([data-bt-static]):hover')}{--bt-row-state:var(--bt-row-selected-hover-bg)}
${w("& [data-bt-pinned-row]")}{background-color:var(--bt-pinned-row-bg)}
${w("& [data-bt-pinned-row][data-bt-row-bg]")}{background-image:${rowBg}}
${w("& [data-bt-pinned-row][data-bt-row-bg]:not([data-bt-static]):hover, & [data-bt-pinned-row][data-bt-row-bg][aria-selected=\"true\"]")}{background-image:${state},${rowBg}}
${w("& [data-bt-cell]")}{grid-row:1;display:flex;align-items:center;justify-content:flex-start;text-align:left;min-width:0;overflow:hidden;box-sizing:border-box;padding:0 8px;border-bottom:1px solid var(--bt-border)}
${w("& [data-bt-cell][data-bt-system]")}{justify-content:center;padding:0}
${w("& [data-bt-row][data-bt-dynamic] > [data-bt-cell]:not([data-bt-system])")}{padding:6px 8px}
${w("& [data-bt-cell][data-bt-pinned]")}{position:sticky;z-index:1;background-color:var(--bt-pinned-column-bg)}
${w("& [data-bt-row][data-bt-row-bg] > [data-bt-cell][data-bt-pinned]")}{background-image:${rowBg}}
${w('& [data-bt-row]:not([data-bt-static]):hover > [data-bt-cell][data-bt-pinned], & [data-bt-row][aria-selected="true"] > [data-bt-cell][data-bt-pinned]')}{background-image:${state}}
${w('& [data-bt-row][data-bt-row-bg]:not([data-bt-static]):hover > [data-bt-cell][data-bt-pinned], & [data-bt-row][data-bt-row-bg][aria-selected="true"] > [data-bt-cell][data-bt-pinned]')}{background-image:${state},${rowBg}}
${w('& [data-bt-cell][data-bt-pin-edge="left"]')}{box-shadow:inset -1px 0 0 var(--bt-border)}
${w('& [data-bt-cell][data-bt-pin-edge="right"]')}{box-shadow:inset 1px 0 0 var(--bt-border)}
${w("& [data-bt-cell-content]")}{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${w("& [data-bt-row][data-bt-dynamic] > [data-bt-cell] > [data-bt-cell-content]")}{white-space:normal;overflow-wrap:anywhere}
${w("& [data-bt-cell-editor]")}{flex:1 1 auto;min-width:0;align-self:stretch;display:flex;align-items:center}
${w("& [data-bt-row-grip]")}{display:flex;align-items:center;justify-content:center;width:100%;height:100%;cursor:grab;touch-action:none;color:var(--bt-text-muted)}
${w("& [data-bt-row][data-dragging]")}{opacity:.45}
${w("& [data-bt-row][data-drop]::after")}{content:"";position:absolute;left:0;right:0;height:2px;background:var(--bt-drag-indicator);z-index:4;pointer-events:none}
${w('& [data-bt-row][data-drop="before"]::after')}{top:-1px}
${w('& [data-bt-row][data-drop="after"]::after')}{bottom:-1px}
${w("& [data-bt-row][data-bt-clickable] > [data-bt-cell]")}{cursor:pointer}
${w("& [data-bt-shimmer]")}{background:var(--bt-shimmer);border-radius:4px;animation:bt-pulse 2s cubic-bezier(.4,0,.6,1) infinite}

${w("& [data-bt-header][data-bt-sep]::after")}{content:"";position:absolute;top:25%;bottom:25%;right:0;width:1px;background:var(--bt-border);pointer-events:none}
${w("& [data-bt-grip]")}{opacity:.3;transition:opacity .15s}
${w("& [data-bt-header]:hover [data-bt-grip], & [data-bt-header]:focus-visible [data-bt-grip]")}{opacity:.7}
${w("& [data-bt-sort-hint]")}{opacity:0;transition:opacity .15s}
${w("& [data-bt-header]:hover [data-bt-sort-hint]")}{opacity:.35}
${w("& [data-bt-resize-line]")}{opacity:0;transition:opacity .15s}
${w("& [data-bt-resize]:hover [data-bt-resize-line], & [data-bt-resize][data-active] [data-bt-resize-line]")}{opacity:1}
${w("& [data-bt-header][data-dragging]")}{opacity:.35}
${S} [data-bt-header][data-drag-over="before"]{box-shadow:inset 2px 0 0 var(--bt-drag-indicator)!important}
${S} [data-bt-header][data-drag-over="after"]{box-shadow:inset -2px 0 0 var(--bt-drag-indicator)!important}

${w("& [data-bt-btn]")}{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:28px;padding:0 8px;box-sizing:border-box;border:1px solid transparent;border-radius:var(--bt-radius);background:transparent;color:inherit;font:inherit;line-height:1;white-space:nowrap;cursor:pointer;flex-shrink:0;transition:background-color .15s,border-color .15s,color .15s,opacity .15s}
${w('& [data-bt-btn="outline"]')}{border-color:var(--bt-border)}
${w('& [data-bt-btn="icon"]')}{width:28px;padding:0;color:var(--bt-text-muted)}
${w('& [data-bt-btn="icon-sm"]')}{width:20px;height:20px;padding:0;color:var(--bt-text-muted)}
${w('& [data-bt-btn="page"]')}{min-width:24px;height:24px;padding:0 4px}
${w('& [data-bt-btn="page"][aria-current="page"]')}{color:var(--bt-pagination-active);font-weight:600}
${w('& [data-bt-btn="primary"]')}{background:var(--bt-accent);color:var(--bt-accent-contrast);font-weight:600}
${w("& [data-bt-btn][data-active]")}{background:color-mix(in srgb,var(--bt-accent) 10%,transparent);border-color:color-mix(in srgb,var(--bt-accent) 35%,transparent);color:var(--bt-accent)}
${w('& [data-bt-btn]:not(:disabled):not([data-bt-btn="primary"]):hover')}{background-color:var(--bt-menu-hover-bg)}
${w('& [data-bt-btn="primary"]:not(:disabled):hover')}{background:color-mix(in srgb,var(--bt-accent) 88%,#000)}
${w("& [data-bt-btn]:disabled")}{opacity:.35;cursor:not-allowed}
${w("& [data-bt-btn]:focus-visible, & [data-bt-focusable]:focus-visible, & [data-bt-menu-item]:focus-visible")}{outline:2px solid var(--bt-focus-ring);outline-offset:-2px}
${w("& [data-bt-btn]:focus:not(:focus-visible), & [data-bt-focusable]:focus:not(:focus-visible)")}{outline:none}

${w("& [data-bt-input]")}{height:28px;min-width:0;box-sizing:border-box;padding:0 8px;border:1px solid var(--bt-border);border-radius:var(--bt-radius);background:var(--bt-input-bg);color:inherit;font:inherit;outline:none;transition:border-color .15s,box-shadow .15s}
${w("& [data-bt-input]:focus")}{border-color:var(--bt-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--bt-accent) 20%,transparent)}
${w('& [data-bt-input="bare"]')}{border-color:transparent;background:transparent;padding:0 4px}
${w('& [data-bt-input="bare"]:focus')}{border-color:transparent;box-shadow:none}

${w("& [data-bt-menu]")}{animation:bt-pop-in .1s ease-out}
${w("& [data-bt-menu-item]")}{display:flex;align-items:center;gap:8px;width:100%;min-height:28px;padding:4px 12px;box-sizing:border-box;border:none;background:transparent;color:inherit;font:inherit;text-align:left;white-space:nowrap;cursor:pointer}
${w("& [data-bt-menu-item]:not(:disabled):hover, & [data-bt-menu-item]:focus-visible")}{background:var(--bt-menu-hover-bg)}
${w("& [data-bt-menu-item]:focus:not(:focus-visible)")}{outline:none}
${w("& [data-bt-menu-item]:disabled")}{opacity:.5;cursor:not-allowed}
${w("& [data-bt-menu-item][data-danger]")}{color:var(--bt-danger)}
${w("& [data-bt-menu-item][data-active]")}{color:var(--bt-accent);font-weight:600}

${w("& [data-bt-check]")}{appearance:none;-webkit-appearance:none;width:15px;height:15px;margin:0;flex-shrink:0;position:relative;vertical-align:middle;box-sizing:border-box;border:1.5px solid var(--bt-checkbox-border);border-radius:3px;background:transparent;cursor:pointer;transition:background-color .12s,border-color .12s}
${w("& [data-bt-check]:checked, & [data-bt-check]:indeterminate")}{background:var(--bt-checkbox-checked-bg);border-color:var(--bt-checkbox-checked-bg)}
${w("& [data-bt-check]:checked::after")}{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid var(--bt-checkbox-checkmark);border-width:0 2px 2px 0;transform:rotate(45deg)}
${w("& [data-bt-check]:indeterminate::after")}{content:"";position:absolute;left:2px;right:2px;top:5px;height:2px;border-radius:1px;background:var(--bt-checkbox-checkmark)}
${w('& [data-bt-check][type="radio"]')}{border-radius:50%}
${w('& [data-bt-check][type="radio"]:checked')}{background:transparent;border-color:var(--bt-checkbox-checked-bg)}
${w('& [data-bt-check][type="radio"]:checked::after')}{left:3px;top:3px;width:6px;height:6px;border:none;border-radius:50%;background:var(--bt-checkbox-checked-bg);transform:none}
${w("& [data-bt-check]:focus-visible")}{outline:2px solid var(--bt-focus-ring);outline-offset:1px}
${w("& [data-bt-check]:disabled")}{opacity:.4;cursor:not-allowed}

${w("& [data-bt-scroll]")}{scrollbar-width:thin;scrollbar-color:var(--bt-scrollbar-thumb) transparent}
${w("& [data-bt-scroll]::-webkit-scrollbar")}{width:8px;height:8px}
${w("& [data-bt-scroll]::-webkit-scrollbar-track, & [data-bt-scroll]::-webkit-scrollbar-corner")}{background:transparent}
${w("& [data-bt-scroll]::-webkit-scrollbar-thumb")}{background:var(--bt-scrollbar-thumb);border-radius:4px;border:2px solid transparent;background-clip:content-box}
${w("& [data-bt-scroll]::-webkit-scrollbar-thumb:hover")}{background-color:color-mix(in srgb,var(--bt-scrollbar-thumb),var(--bt-text) 20%)}

@supports not (color: color-mix(in srgb, red, blue)){
${w("&")}{${themeToCss(isDark ? DARK_FALLBACK : LIGHT_FALLBACK)}}
}

@media (prefers-reduced-motion: reduce){
${w("& [data-bt-shimmer], & [data-bt-menu], & [data-bt-drawer], & [data-bt-row], & [data-bt-chevron], & [data-bt-animated], & [data-bt-btn], & [data-bt-btn] svg, & [data-bt-input], & [data-bt-check]")}{animation:none!important;transition:none!important}
}
`;
}
