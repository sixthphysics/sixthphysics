'use client';

import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ZoomIn, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MathText } from '@/components/sixthphysics/math-text';

export interface SvgFigurePlateProps {
  svgMarkup: string;
  questionId: string;
  className?: string;
  /** Disable physics label typesetting (raw generator labels). Defaults to `true`. */
  typeset?: boolean;
  /** Disable tight content framing of the viewBox. Defaults to `true`. */
  autoFrame?: boolean;
}

import {
  extractSvgLabel,
  fmt,
  prepareSvgFigureParts,
} from "@/lib/sixthphysics-web/svg-figure-core";
export * from "@/lib/sixthphysics-web/svg-figure-core";

/* -------------------------------------------------------------------------- */
/*  Client-side legibility floor + clipping guard                              */
/* -------------------------------------------------------------------------- */

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** Minimum rendered CSS px for word/symbol labels and for bare tick numbers. */
const MIN_LABEL_PX = 12;
const MIN_TICK_PX = 11;
/** Never inflate a label more than this over its source size (avoids collisions). */
const MAX_LABEL_GROWTH = 1.7;

/**
 * Raises every label to a legible rendered size for the current plate width:
 * with s = rendered width / viewBox width, any label whose size·s falls below
 * 12 px (11 px for numeric ticks) is set to min(12/s, 1.7 × source size).
 */
export function enforceLabelFloor(svg: SVGSVGElement | null): void {
  if (!svg || typeof window === 'undefined') return;
  const vb = svg.viewBox?.baseVal;
  const width = svg.getBoundingClientRect().width;
  if (!vb || !vb.width || !width) return;
  const scale = width / vb.width;
  const all = Array.from(svg.querySelectorAll<SVGTextElement>('text'));
  const anchors = all.map((t) => ({
    x: parseFloat(t.getAttribute('x') ?? 'NaN'),
    y: parseFloat(t.getAttribute('y') ?? 'NaN'),
    anchor: t.getAttribute('text-anchor') ?? 'start',
  }));
  all.forEach((text, idx) => {
    // Dense stacks (energy-level captions): never grow past ~85% of the row pitch.
    const me = anchors[idx];
    let pitch = Infinity;
    if (Number.isFinite(me.x) && Number.isFinite(me.y)) {
      anchors.forEach((o, j) => {
        if (j === idx || o.anchor !== me.anchor || Math.abs(o.x - me.x) > 4) return;
        const dy = Math.abs(o.y - me.y);
        if (dy > 0.5) pitch = Math.min(pitch, dy);
      });
    }
    let base = parseFloat(text.dataset.spFsBase ?? '');
    if (!Number.isFinite(base)) {
      const attrSize = parseFloat(text.getAttribute('font-size') ?? '');
      base = Number.isFinite(attrSize) ? attrSize : parseFloat(window.getComputedStyle(text).fontSize);
      if (!Number.isFinite(base) || base <= 0) return;
      text.dataset.spFsBase = String(base);
    }
    const isTick = /^[\s\d.,+\-−×%°]+$/.test(text.textContent ?? '');
    const floor = isTick ? MIN_TICK_PX : MIN_LABEL_PX;
    const target =
      base * scale < floor
        ? Math.max(base, Math.min(floor / scale, base * MAX_LABEL_GROWTH, pitch * 0.85))
        : base;
    const next = fmt(target);
    if (text.getAttribute('font-size') !== next) text.setAttribute('font-size', next);
  });
}

/**
 * Enlarged labels can collide (e.g. `E_tot` / `E_p` curve tags). Nudges a colliding label
 * vertically away from the one it overlaps, by at most ~1.1 line heights.
 */
export function separateCollidingLabels(svg: SVGSVGElement | null): void {
  if (!svg || typeof window === 'undefined') return;
  const vb = svg.viewBox?.baseVal;
  const width = svg.getBoundingClientRect().width;
  if (!vb || !vb.width || !width) return;
  const scale = width / vb.width;
  const texts = Array.from(svg.querySelectorAll<SVGTextElement>('text')).filter((t) => {
    if (t.closest('[transform]') && !t.hasAttribute('data-sp-nudge')) return false;
    return (t.textContent ?? '').trim().length > 0;
  });
  texts.forEach((t) => {
    if (t.hasAttribute('data-sp-nudge')) {
      t.removeAttribute('transform');
      t.removeAttribute('data-sp-nudge');
    }
  });
  const placed: DOMRect[] = [];
  const rects = texts
    .map((t) => ({ t, r: t.getBoundingClientRect() }))
    .sort((a, b) => a.r.top - b.r.top);
  for (const { t, r } of rects) {
    let shift = 0;
    const maxShift = r.height * 1.1;
    for (const p of placed) {
      const top = r.top + shift;
      const overlapX = Math.min(r.right, p.right) - Math.max(r.left, p.left);
      const overlapY = Math.min(top + r.height, p.bottom) - Math.max(top, p.top);
      if (overlapX > 2 && overlapY > 1) shift += overlapY + 1;
    }
    shift = Math.min(shift, maxShift);
    if (shift > 0.5) {
      t.setAttribute('transform', `translate(0 ${fmt(shift / scale)})`);
      t.setAttribute('data-sp-nudge', '1');
      placed.push(new DOMRect(r.left, r.top + shift, r.width, r.height));
    } else {
      placed.push(r);
    }
  }
}

/**
 * Measures the true content box with `getBBox()` and widens the statically-estimated
 * viewBox if any (possibly enlarged) label would otherwise be clipped.
 */
function guardViewBox(svg: SVGSVGElement | null) {
  if (!svg || typeof svg.getBBox !== 'function') return;
  const orig = svg.getAttribute('data-sp-orig-viewbox');
  const current = svg.viewBox?.baseVal;
  if (!orig || !current || current.width === 0) return;
  const [ox0, oy0, ow0, oh0] = orig.split(/\s+/).map(Number);
  const ox = ox0 - ow0 * 0.15;
  const oy = oy0 - oh0 * 0.15;
  const ow = ow0 * 1.3;
  const oh = oh0 * 1.3;
  const bgRects = Array.from(svg.querySelectorAll<SVGRectElement>('rect[data-sp-bg]'));
  const prevDisplay = bgRects.map((r) => r.style.display);
  bgRects.forEach((r) => (r.style.display = 'none'));
  let bbox: DOMRect | SVGRect | null = null;
  try {
    bbox = svg.getBBox();
  } catch {
    bbox = null;
  }
  bgRects.forEach((r, i) => (r.style.display = prevDisplay[i]));
  if (!bbox || bbox.width === 0 || bbox.height === 0) return;
  const pad = 8;
  const minX = Math.max(ox, Math.min(current.x, bbox.x - pad));
  const minY = Math.max(oy, Math.min(current.y, bbox.y - pad));
  const maxX = Math.min(ox + ow, Math.max(current.x + current.width, bbox.x + bbox.width + pad));
  const maxY = Math.min(oy + oh, Math.max(current.y + current.height, bbox.y + bbox.height + pad));
  const w = maxX - minX;
  const h = maxY - minY;
  if (
    Math.abs(minX - current.x) < 0.5 &&
    Math.abs(minY - current.y) < 0.5 &&
    Math.abs(w - current.width) < 0.5 &&
    Math.abs(h - current.height) < 0.5
  ) {
    return;
  }
  svg.setAttribute('viewBox', `${fmt(minX)} ${fmt(minY)} ${fmt(w)} ${fmt(h)}`);
  svg.setAttribute('width', fmt(w));
  svg.setAttribute('height', fmt(h));
  svg.style.aspectRatio = `${fmt(w)} / ${fmt(h)}`;
  svg.style.width = `min(100%, calc(var(--sp-fig-max-h, 290px) * ${(w / h).toFixed(4)}))`;
}

function useFigureLayout(ref: React.RefObject<HTMLDivElement | null>, markup: string) {
  useIsomorphicLayoutEffect(() => {
    const host = ref.current;
    if (!host || !markup) return;
    let frame = 0;
    const run = () => {
      const svg = host.querySelector('svg');
      enforceLabelFloor(svg);
      separateCollidingLabels(svg);
      guardViewBox(svg);
      // Widening shrinks the scale slightly; settle the floor once more.
      enforceLabelFloor(svg);
    };
    run();
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) run();
      });
    }
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      let lastWidth = host.getBoundingClientRect().width;
      observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        if (Math.abs(width - lastWidth) < 2) return;
        lastWidth = width;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(run);
      });
      observer.observe(host);
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [markup]);
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

/** Dot-grid mat; `--sp-dot` flips to a faint slate in dark mode via a class. */
const MAT_STYLE: React.CSSProperties = {
  backgroundImage: 'radial-gradient(circle at 1px 1px, var(--sp-dot) 1px, transparent 0)',
  backgroundSize: '14px 14px',
};

const MAT_CLASS =
  'border-[#E2E8F0] bg-[#F8FAFC] [--sp-dot:rgba(100,116,139,0.22)] dark:border-[#263147] dark:bg-[#121a2b] dark:[--sp-dot:rgba(148,163,184,0.12)]';

const PLATE_SVG_CLASS =
  '[&_svg]:rounded-xl [&_svg]:ring-1 [&_svg]:ring-[#E2E8F0] [&_svg]:shadow-[0_1px_2px_rgba(15,23,42,0.06),0_6px_18px_-10px_rgba(15,23,42,0.18)] dark:[&_svg]:ring-[#334155] dark:[&_svg]:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_10px_28px_-12px_rgba(0,0,0,0.7)]';

function FigureCaptionRow({
  captions,
  footnote,
}: {
  captions: string[];
  footnote: string | null;
}) {
  if (!captions.length && !footnote) return null;
  return (
    <figcaption className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] leading-5 text-[#334155] dark:text-[#CBD5E1]">
      {captions.map((caption, idx) => (
        <span
          key={`${caption}-${idx}`}
          className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[#0F172A] dark:border-[#334155] dark:bg-[#1A2336] dark:text-[#E2E8F0]"
        >
          <MathText text={caption} />
        </span>
      ))}
      {footnote && (
        <span className="ml-auto text-xs italic text-[#64748B] dark:text-[#94A3B8]">{footnote}</span>
      )}
    </figcaption>
  );
}

export function SvgFigurePlate({
  svgMarkup,
  questionId,
  className,
  typeset = true,
  autoFrame = true,
}: SvgFigurePlateProps) {
  const [expanded, setExpanded] = useState(false);
  const reactInstanceId = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const inlineHostRef = useRef<HTMLDivElement>(null);
  const modalHostRef = useRef<HTMLDivElement>(null);

  const inlineFigure = useMemo(
    () =>
      prepareSvgFigureParts(svgMarkup, `${questionId}-${reactInstanceId}`, {
        typeset,
        autoFrame,
      }),
    [svgMarkup, questionId, reactInstanceId, typeset, autoFrame]
  );

  const modalFigure = useMemo(
    () =>
      expanded
        ? prepareSvgFigureParts(svgMarkup, `${questionId}-${reactInstanceId}-zoom`, {
            typeset,
            autoFrame,
          })
        : null,
    [expanded, svgMarkup, questionId, reactInstanceId, typeset, autoFrame]
  );

  const figureLabel = useMemo(() => extractSvgLabel(svgMarkup), [svgMarkup]);

  useFigureLayout(inlineHostRef, inlineFigure.markup);
  useFigureLayout(modalHostRef, modalFigure?.markup ?? '');

  useEffect(() => {
    if (!expanded) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpanded(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [expanded]);

  if (!inlineFigure.markup) {
    return null;
  }

  const modalNode =
    expanded && modalFigure && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-[2px] sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={figureLabel ?? 'Expanded physics diagram'}
            onClick={() => setExpanded(false)}
          >
            <div
              className="relative flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] shadow-2xl dark:border-[#263147] dark:bg-[#121a2b] dark:text-[#E2E8F0]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-2.5 sm:px-5 dark:border-[#263147] dark:bg-[#171F30]">
                <p className="truncate text-sm font-semibold">{figureLabel ?? 'Diagram'}</p>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Close expanded diagram"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-b-2 border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#334155] transition-[transform,background-color] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] active:translate-y-px active:border-b dark:border-[#334155] dark:bg-[#1A2336] dark:text-[#E2E8F0] dark:hover:bg-[#222C42]"
                >
                  <span>Close</span>
                  <kbd className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[11px] text-[#475569] dark:bg-[#0F1420] dark:text-[#94A3B8]">
                    Esc
                  </kbd>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className={cn('overflow-auto p-4 sm:p-8', MAT_CLASS)} style={MAT_STYLE}>
                <div
                  ref={modalHostRef}
                  className={cn('w-full [--sp-fig-max-h:74vh]', PLATE_SVG_CLASS)}
                  style={{ colorScheme: 'light' }}
                  dangerouslySetInnerHTML={{ __html: modalFigure.markup }}
                />
                <FigureCaptionRow captions={modalFigure.captions} footnote={modalFigure.footnote} />
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <figure
        className={cn(
          'group relative my-3 overflow-hidden rounded-2xl border px-3 py-3 text-[#0F172A] sm:px-5 sm:py-4',
          MAT_CLASS,
          className
        )}
        style={MAT_STYLE}
        data-sp-figure=""
      >
        <div
          ref={inlineHostRef}
          onClick={() => setExpanded(true)}
          title="Click to expand diagram"
          className={cn(
            'w-full cursor-zoom-in [--sp-fig-max-h:260px] sm:[--sp-fig-max-h:290px]',
            PLATE_SVG_CLASS
          )}
          style={{ colorScheme: 'light' }}
          dangerouslySetInnerHTML={{ __html: inlineFigure.markup }}
        />
        <FigureCaptionRow captions={inlineFigure.captions} footnote={inlineFigure.footnote} />
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="Expand diagram"
          title="Expand diagram"
          className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-lg border border-b-[3px] border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold text-[#334155] shadow-sm transition-[transform,border-width,background-color] hover:bg-[#F1F5F9] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4F46E5] active:translate-y-[2px] active:border-b sm:right-3 sm:top-3 dark:border-[#334155] dark:bg-[#1A2336] dark:text-[#E2E8F0] dark:hover:bg-[#222C42]"
        >
          <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Expand</span>
        </button>
      </figure>
      {modalNode}
    </>
  );
}
