"use client";

import React, {
  CSSProperties,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useIsomorphicLayoutEffect, useLatest } from "../hooks";
import { POPOVER_RADIUS, v } from "../theme";

/**
 * Everything a portalled element needs to look like it still lives inside the
 * table: the instance id (for the scoped stylesheet), theme overrides,
 * color-scheme and the table's font.
 */
export interface PortalScope {
  rootId: string;
  style: CSSProperties;
  /** Returns the table wrapper, used to copy its computed font into portals. */
  getFontSource: () => HTMLElement | null;
}

export const PortalScopeContext = createContext<PortalScope | null>(null);

/** Renders children into `document.body` inside a themed root. */
export function ScopedPortal({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: CSSProperties;
}) {
  const scope = useContext(PortalScopeContext);
  const [font, setFont] = useState<CSSProperties>({});
  useIsomorphicLayoutEffect(() => {
    const src = scope?.getFontSource();
    if (!src) return;
    const cs = getComputedStyle(src);
    setFont({ fontFamily: cs.fontFamily, fontSize: cs.fontSize, lineHeight: cs.lineHeight });
  }, [scope]);
  if (typeof document === "undefined" || !scope) return null;
  return createPortal(
    <div
      data-bt-root={scope.rootId}
      style={{ ...font, ...scope.style, color: v("menuText"), ...style }}
    >
      {children}
    </div>,
    document.body,
  );
}

export type PopoverAnchor =
  | { type: "point"; x: number; y: number }
  | { type: "element"; element: HTMLElement; align?: "start" | "end" };

interface PopoverProps {
  anchor: PopoverAnchor;
  onClose: () => void;
  children: React.ReactNode;
  /** `menu` enables arrow-key navigation between `[data-bt-menu-item]` children. */
  role?: "menu" | "dialog" | "listbox";
  ariaLabel?: string;
  minWidth?: number;
  maxWidth?: number;
  /** Focus the first menu item / input when opened. Defaults to true. */
  autoFocus?: boolean;
  className?: string;
  style?: CSSProperties;
}

const VIEWPORT_MARGIN = 8;

const focusableSelector =
  '[data-bt-menu-item]:not(:disabled), input:not(:disabled), select:not(:disabled), button:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * A positioned floating panel. Measures itself before paint and flips/clamps
 * to stay inside the viewport; closes on outside pointer-down, Escape, scroll
 * (outside the panel) and window resize; restores focus on close.
 */
export function Popover({
  anchor,
  onClose,
  children,
  role = "menu",
  ariaLabel,
  minWidth = 170,
  maxWidth,
  autoFocus = true,
  className,
  style,
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useLatest(onClose);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  const place = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    // clientWidth/Height exclude the page scrollbar, unlike innerWidth/innerHeight.
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const w = panel.offsetWidth;
    const h = panel.scrollHeight;
    let left: number;
    let top: number;
    let below: number;
    let above: number;
    if (anchor.type === "point") {
      left = anchor.x + w > vw - VIEWPORT_MARGIN ? anchor.x - w : anchor.x;
      below = vh - VIEWPORT_MARGIN - anchor.y;
      above = anchor.y - VIEWPORT_MARGIN;
      top = h <= below || below >= above ? anchor.y : anchor.y - Math.min(h, above);
    } else {
      const r = anchor.element.getBoundingClientRect();
      left = anchor.align === "start" ? r.left : r.right - w;
      below = vh - VIEWPORT_MARGIN - r.bottom - 4;
      above = r.top - VIEWPORT_MARGIN - 4;
      top = h <= below || below >= above ? r.bottom + 4 : r.top - 4 - Math.min(h, above);
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - w - VIEWPORT_MARGIN));
    const maxHeight = Math.max(120, vh - VIEWPORT_MARGIN * 2);
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - Math.min(h, maxHeight) - VIEWPORT_MARGIN));
    setPos((prev) =>
      prev && prev.left === left && prev.top === top && prev.maxHeight === maxHeight
        ? prev
        : { left, top, maxHeight },
    );
  }, [anchor]);

  useIsomorphicLayoutEffect(place, [place]);

  // Re-place when the content changes size (e.g. an inline filter input opens).
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => place());
    ro.observe(panel);
    return () => ro.disconnect();
  }, [place]);

  // Focus management: remember the previously focused element and restore it on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  // Move focus inside once the panel is positioned: until then it's `visibility: hidden`, which can't take focus.
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!pos || !autoFocus || focusedRef.current) return;
    focusedRef.current = true;
    // Some matches (e.g. a <label> menu item) can't take focus; use the first one that does.
    for (const el of Array.from(panelRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])) {
      el.focus({ preventScroll: true });
      if (document.activeElement === el) break;
    }
  }, [pos, autoFocus]);

  // Dismissal.
  useEffect(() => {
    const inside = (t: EventTarget | null) =>
      t instanceof Node && !!panelRef.current?.contains(t);
    const anchorEl = anchor.type === "element" ? anchor.element : null;
    const onPointerDown = (e: PointerEvent) => {
      if (inside(e.target)) return;
      if (anchorEl && e.target instanceof Node && anchorEl.contains(e.target)) return;
      onCloseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    const onScroll = (e: Event) => {
      if (!inside(e.target)) onCloseRef.current();
    };
    const onResize = () => onCloseRef.current();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [anchor, onCloseRef]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (role !== "menu") return;
    const target = e.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA") return;
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>("[data-bt-menu-item]:not(:disabled)") ?? [],
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = idx < 0 ? 0 : (idx + 1) % items.length;
    else if (e.key === "ArrowUp") next = idx <= 0 ? items.length - 1 : idx - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else if (e.key === "Tab") {
      onCloseRef.current();
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };

  return (
    <ScopedPortal>
      <div
        ref={panelRef}
        data-bt-menu=""
        role={role}
        aria-label={ariaLabel}
        className={className}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          position: "fixed",
          left: pos?.left ?? 0,
          top: pos?.top ?? 0,
          maxHeight: pos?.maxHeight,
          visibility: pos ? "visible" : "hidden",
          zIndex: 10000,
          minWidth,
          maxWidth,
          overflowY: "auto",
          boxSizing: "border-box",
          padding: "4px 0",
          fontSize: "0.92em",
          borderRadius: POPOVER_RADIUS,
          border: `1px solid ${v("menuBorder")}`,
          backgroundColor: v("menuBg"),
          color: v("menuText"),
          boxShadow: v("menuShadow"),
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          ...style,
        }}
      >
        {children}
      </div>
    </ScopedPortal>
  );
}

const ICON_SLOT: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 14,
  height: 14,
  flexShrink: 0,
};

interface MenuItemProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  icon?: React.ReactNode;
  danger?: boolean;
  active?: boolean;
  /** Reserve the icon column even when `icon` is empty so labels align. */
  reserveIcon?: boolean;
}

export function MenuItem({
  icon,
  danger,
  active,
  reserveIcon = true,
  children,
  ...rest
}: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      data-bt-menu-item=""
      data-danger={danger ? "" : undefined}
      data-active={active ? "" : undefined}
      tabIndex={-1}
      {...rest}
    >
      {(icon || reserveIcon) && <span style={ICON_SLOT}>{icon}</span>}
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
    </button>
  );
}

export function MenuDivider() {
  return (
    <div
      role="separator"
      style={{ height: 1, margin: "4px 0", backgroundColor: v("border") }}
    />
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        padding: "6px 12px 4px",
        fontSize: "0.85em",
        fontWeight: 600,
        color: v("textMuted"),
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </div>
  );
}
