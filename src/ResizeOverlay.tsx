"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";

import { v } from "./theme";

export interface ResizeOverlayHandle {
  show: (
    viewportX: number,
    columnName: string,
    areaRect: DOMRect,
    headerLeftLocal: number,
    minSize: number,
    scrollTop: number,
    scrollLeft: number,
    initialLineX: number,
  ) => void;

  move: (viewportX: number) => void;

  hide: () => void;
}

interface ResizeOverlayProps {
  /** Line/label color. Defaults to the theme's `resizeLine` token. */
  accentColor?: string;
}

const LINE_WIDTH = 2;
const LABEL_GAP = 6;
const FLIP_MARGIN = 20;

/**
 * Imperative resize guide (line + column label). Positioned in scroll-content
 * coordinates so it never triggers React renders while the pointer moves.
 */
const ResizeOverlay = forwardRef<ResizeOverlayHandle, ResizeOverlayProps>(({ accentColor }, ref) => {
  const lineRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const state = useRef({ headerLeftLocal: 0, minSize: 40, areaLeft: 0, areaWidth: 0, labelWidth: 80, scrollLeft: 0 });

  const placeAt = (localX: number) => {
    const line = lineRef.current;
    const label = labelRef.current;
    if (!line || !label) return;
    const { headerLeftLocal, minSize, areaWidth, labelWidth, scrollLeft } = state.current;
    const x = Math.max(localX, headerLeftLocal + minSize);
    line.style.left = `${x - LINE_WIDTH / 2}px`;
    const flip = x - scrollLeft + LABEL_GAP + labelWidth + FLIP_MARGIN > areaWidth;
    label.style.left = `${flip ? x - LABEL_GAP - labelWidth : x + LABEL_GAP}px`;
  };

  useImperativeHandle(
    ref,
    () => ({
      show(_viewportX, columnName, areaRect, headerLeftLocal, minSize, scrollTop, scrollLeft, initialLineX) {
        const line = lineRef.current;
        const label = labelRef.current;
        if (!line || !label) return;
        line.style.top = `${scrollTop}px`;
        line.style.height = `${areaRect.height}px`;
        line.style.display = "block";
        label.textContent = columnName;
        label.style.top = `${scrollTop + 8}px`;
        label.style.display = "block";
        state.current = {
          headerLeftLocal,
          minSize,
          areaLeft: areaRect.left,
          areaWidth: areaRect.width,
          labelWidth: label.offsetWidth || 80,
          scrollLeft,
        };
        placeAt(initialLineX);
      },
      move(viewportX) {
        const { areaLeft, scrollLeft } = state.current;
        placeAt(viewportX - areaLeft + scrollLeft);
      },
      hide() {
        if (lineRef.current) lineRef.current.style.display = "none";
        if (labelRef.current) labelRef.current.style.display = "none";
      },
    }),
    [],
  );

  const color = accentColor ?? v("resizeLine");

  return (
    <>
      <div
        ref={lineRef}
        aria-hidden="true"
        style={{
          display: "none",
          position: "absolute",
          top: 0,
          left: 0,
          width: LINE_WIDTH,
          zIndex: 30,
          pointerEvents: "none",
          backgroundColor: color,
          boxShadow: `0 0 4px color-mix(in srgb, ${color} 50%, transparent)`,
        }}
      />
      <div
        ref={labelRef}
        aria-hidden="true"
        style={{
          display: "none",
          position: "absolute",
          top: 8,
          left: 0,
          zIndex: 31,
          pointerEvents: "none",
          backgroundColor: color,
          color: v("accentContrast"),
          fontSize: 11,
          fontWeight: 600,
          lineHeight: 1,
          padding: "4px 8px",
          borderRadius: 5,
          whiteSpace: "nowrap",
          boxShadow: "0 2px 10px rgba(0,0,0,0.2)",
          userSelect: "none",
        }}
      />
    </>
  );
});

ResizeOverlay.displayName = "ResizeOverlay";

export default ResizeOverlay;
