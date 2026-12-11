import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  PanelLeft,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ActiveDocument } from '../types/document';
import { formatFileSize, PAGE_SHEET_WIDTH } from '../utils/documentParser';
import { PdfPageView } from './PdfPageView';
import { HtmlSheetPageView } from './HtmlSheetPageView';

interface DocumentReaderProps {
  doc: ActiveDocument;
  zoom: number;
  initialPage?: number;
  isFitMode: boolean;
  onSetFitMode: (active: boolean) => void;
  onZoomChange: (nextZoom: number) => void;
  onPageChange?: (page: number) => void;
  onBackToLibrary: () => void;
}

const ZOOM_PRESETS = [0.5, 0.75, 0.9, 1.0, 1.25, 1.5, 1.75, 2.0];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.15;

export const DocumentReader: React.FC<DocumentReaderProps> = ({
  doc,
  zoom,
  initialPage = 1,
  isFitMode,
  onSetFitMode,
  onZoomChange,
  onPageChange,
  onBackToLibrary,
}) => {
  const { item, content } = doc;
  const totalPages = content.numPages;

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pagesStackRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const pageInputRef = useRef<HTMLInputElement | null>(null);
  const zoomBeforeFitRef = useRef<number>(1.0);
  const hideOverlayTimerRef = useRef<number | null>(null);
  const isHoveringOverlayRef = useRef<boolean>(false);

  const initialClampedPage = Math.max(1, Math.min(totalPages, initialPage));
  const [currentPage, setCurrentPage] = useState<number>(initialClampedPage);
  const [pageInput, setPageInput] = useState<string>(String(initialClampedPage));
  const [isEditingPage, setIsEditingPage] = useState<boolean>(false);
  const [showPageIndex, setShowPageIndex] = useState<boolean>(true);
  const [selectedText, setSelectedText] = useState<string>('');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [showFitOverlay, setShowFitOverlay] = useState<boolean>(false);

  useEffect(() => {
    const startPage = Math.max(1, Math.min(totalPages, initialPage));
    setSelectedText('');
    setJumpError(null);

    if (startPage > 1) {
      requestAnimationFrame(() => {
        const container = scrollContainerRef.current;
        const targetEl = pageRefs.current.get(startPage);
        if (container && targetEl) {
          const containerRect = container.getBoundingClientRect();
          const targetRect = targetEl.getBoundingClientRect();
          const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 24;
          container.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'auto' });
        }
      });
    } else if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [item.id, totalPages, initialPage]);

  useEffect(() => {
    onPageChange?.(currentPage);
  }, [currentPage, onPageChange]);

  const registerPageRef = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageNum, el);
    } else {
      pageRefs.current.delete(pageNum);
    }
  }, []);

  const jumpToPage = useCallback(
    (requestedPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, Math.round(requestedPage)));
      const container = scrollContainerRef.current;
      const targetEl = pageRefs.current.get(clamped);

      if (container && targetEl) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const targetScrollTop = container.scrollTop + (targetRect.top - containerRect.top) - 24;

        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: 'smooth',
        });
      }

      setCurrentPage(clamped);
      setPageInput(String(clamped));
      setJumpError(null);
    },
    [totalPages]
  );

  // Track visible page smoothly during scroll
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    let rafId = 0;

    const updateActivePage = () => {
      rafId = 0;
      const containerRect = container.getBoundingClientRect();
      const probeY = containerRect.top + containerRect.height * 0.32;

      let bestPage = 1;
      let bestDist = Number.POSITIVE_INFINITY;

      for (let p = 1; p <= totalPages; p++) {
        const el = pageRefs.current.get(p);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= probeY && rect.bottom >= probeY) {
          bestPage = p;
          break;
        }
        const center = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(center - probeY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = p;
        }
      }

      setCurrentPage(bestPage);
    };

    const handleScroll = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updateActivePage);
      }
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [totalPages]);

  useEffect(() => {
    if (!isEditingPage) {
      setPageInput(String(currentPage));
    }
  }, [currentPage, isEditingPage]);

  // Monitor text selection inside the document viewport
  useEffect(() => {
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectedText('');
        return;
      }
      const stack = pagesStackRef.current;
      if (!stack) return;
      const anchor = sel.anchorNode;
      const focus = sel.focusNode;
      if ((anchor && stack.contains(anchor)) || (focus && stack.contains(focus))) {
        const text = sel.toString().trim();
        setSelectedText(text);
      } else {
        setSelectedText('');
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  // Keyboard shortcuts for zoom
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        onZoomChange(Math.min(MAX_ZOOM, Number((zoom + ZOOM_STEP).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        onZoomChange(Math.max(MIN_ZOOM, Number((zoom - ZOOM_STEP).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        onZoomChange(1.0);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoom, onZoomChange]);

  const exitFitMode = useCallback(() => {
    if (hideOverlayTimerRef.current) {
      window.clearTimeout(hideOverlayTimerRef.current);
      hideOverlayTimerRef.current = null;
    }
    setShowFitOverlay(false);
    onZoomChange(zoomBeforeFitRef.current);
    onSetFitMode(false);
  }, [onSetFitMode, onZoomChange]);

  const scheduleOverlayHide = useCallback(() => {
    if (hideOverlayTimerRef.current) {
      window.clearTimeout(hideOverlayTimerRef.current);
    }
    hideOverlayTimerRef.current = window.setTimeout(() => {
      if (!isHoveringOverlayRef.current) {
        setShowFitOverlay(false);
      }
    }, 2000);
  }, []);

  const revealFitOverlay = useCallback(() => {
    if (!isFitMode) return;
    setShowFitOverlay(true);
    scheduleOverlayHide();
  }, [isFitMode, scheduleOverlayHide]);

  useEffect(() => {
    if (!isFitMode) {
      if (hideOverlayTimerRef.current) {
        window.clearTimeout(hideOverlayTimerRef.current);
        hideOverlayTimerRef.current = null;
      }
      setShowFitOverlay(false);
      return;
    }

    setShowFitOverlay(true);
    scheduleOverlayHide();

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        exitFitMode();
      }
    };

    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      if (hideOverlayTimerRef.current) {
        window.clearTimeout(hideOverlayTimerRef.current);
        hideOverlayTimerRef.current = null;
      }
    };
  }, [isFitMode, exitFitMode, scheduleOverlayHide]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput.trim(), 10);
    if (Number.isNaN(parsed) || parsed < 1 || parsed > totalPages) {
      setJumpError(`Enter 1–${totalPages}`);
      return;
    }
    setIsEditingPage(false);
    pageInputRef.current?.blur();
    jumpToPage(parsed);
  };

  const handleZoomOut = () => {
    onZoomChange(Math.max(MIN_ZOOM, Number((zoom - ZOOM_STEP).toFixed(2))));
    if (isFitMode) revealFitOverlay();
  };

  const handleZoomIn = () => {
    onZoomChange(Math.min(MAX_ZOOM, Number((zoom + ZOOM_STEP).toFixed(2))));
    if (isFitMode) revealFitOverlay();
  };

  const handleEnterFitMode = () => {
    zoomBeforeFitRef.current = zoom;
    const baseWidth =
      content.kind === 'pdf'
        ? (content.pageSizes[0]?.width ?? 612) * (96 / 72)
        : PAGE_SHEET_WIDTH;
    const available = Math.max(320, window.innerWidth - 36);
    const fitZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((available / baseWidth).toFixed(2))));
    onZoomChange(fitZoom);
    onSetFitMode(true);
  };

  const handleCopySelection = async () => {
    if (!selectedText) return;
    try {
      await navigator.clipboard.writeText(selectedText);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // Fallback copy for restricted clipboard permissions
      const textarea = document.createElement('textarea');
      textarea.value = selectedText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1800);
    }
  };

  const zoomPercent = Math.round(zoom * 100);
  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, idx) => idx + 1),
    [totalPages]
  );

  return (
    <div
      onMouseMove={revealFitOverlay}
      onMouseEnter={revealFitOverlay}
      onMouseLeave={() => {
        if (isFitMode && !isHoveringOverlayRef.current) {
          setShowFitOverlay(false);
        }
      }}
      className={
        isFitMode
          ? 'fixed inset-0 z-40 flex h-screen w-screen flex-col bg-[#F6F7F9]'
          : 'flex h-[calc(100vh-61px)] flex-col bg-[#F6F7F9]'
      }
    >
      {/* Floating Hover Controls in Fit Mode */}
      {isFitMode && (
        <div
          onMouseEnter={() => {
            isHoveringOverlayRef.current = true;
            if (hideOverlayTimerRef.current) {
              window.clearTimeout(hideOverlayTimerRef.current);
              hideOverlayTimerRef.current = null;
            }
            setShowFitOverlay(true);
          }}
          onMouseLeave={() => {
            isHoveringOverlayRef.current = false;
            scheduleOverlayHide();
          }}
          className={`fixed top-4 left-1/2 z-50 -translate-x-1/2 transition-all duration-200 ${
            showFitOverlay
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-2 opacity-0'
          }`}
        >
          <div className="card-surface flex items-center gap-2 px-3 py-2">
            <div className="flex items-center gap-1 border-r border-slate-200 pr-2">
              <button
                type="button"
                onClick={() => jumpToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                aria-label="Previous page"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-heading-num px-1.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => jumpToPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
                aria-label="Next page"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                title="Zoom out"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-heading-num min-w-[44px] text-center text-xs font-bold text-slate-900">
                {zoomPercent}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                title="Zoom in"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            {selectedText && (
              <button
                type="button"
                onClick={handleCopySelection}
                className="inline-flex h-7 items-center gap-1.5 rounded bg-blue-700 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                {copiedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={exitFitMode}
              className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              Exit Fit (Esc)
            </button>
          </div>
        </div>
      )}

      {/* Reader Control Bar (hidden in Fit mode) */}
      {!isFitMode && (
        <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Document Title + Unboxed Metadata */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Library
            </button>

            <button
              type="button"
              onClick={() => setShowPageIndex((v) => !v)}
              aria-pressed={showPageIndex}
              title="Toggle page index"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap ${
                showPageIndex
                  ? 'border-slate-300 bg-slate-100 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pages</span>
            </button>

            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base">
                {item.name}
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span>{item.format}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{totalPages} {totalPages === 1 ? 'page' : 'pages'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatFileSize(item.sizeBytes)}</span>
              </div>
            </div>
          </div>

          {/* Center: Page Jump Input & Prev/Next */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <form onSubmit={handlePageSubmit} className="flex items-center gap-1.5">
              <label htmlFor="page-jump-input" className="text-xs font-medium text-slate-500">
                Page
              </label>
              <input
                ref={pageInputRef}
                id="page-jump-input"
                type="text"
                inputMode="numeric"
                value={pageInput}
                onFocus={(e) => {
                  setIsEditingPage(true);
                  setJumpError(null);
                  e.target.select();
                }}
                onBlur={() => {
                  setIsEditingPage(false);
                  setPageInput(String(currentPage));
                  setJumpError(null);
                }}
                onChange={(e) => {
                  setPageInput(e.target.value);
                  setJumpError(null);
                }}
                aria-label="Jump to page number"
                className={`h-8 w-14 rounded-md border px-2 text-center font-heading-num text-sm font-bold text-slate-900 transition-colors focus:outline-none ${
                  jumpError
                    ? 'border-red-500 bg-red-50/40'
                    : 'border-slate-300 bg-white focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15'
                }`}
              />
              <span className="font-heading-num text-xs font-semibold text-slate-500 whitespace-nowrap">
                of {totalPages}
              </span>
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                className="h-8 rounded-md bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
              >
                Go
              </button>
            </form>

            <button
              type="button"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
              aria-label="Next page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {jumpError && (
              <span className="ml-1 text-xs font-medium text-red-600 whitespace-nowrap">
                {jumpError}
              </span>
            )}
          </div>

          {/* Right: Zoom Controls & Copy Selection */}
          <div className="flex items-center gap-2">
            {selectedText && (
              <button
                type="button"
                onClick={handleCopySelection}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
              >
                {copiedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="tabular-nums">Copy ({selectedText.length})</span>
                  </>
                )}
              </button>
            )}

            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out"
                title="Zoom out (Ctrl -)"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>

              <select
                aria-label="Zoom percentage"
                value={
                  ZOOM_PRESETS.some((p) => Math.abs(p - zoom) < 0.01)
                    ? String(ZOOM_PRESETS.find((p) => Math.abs(p - zoom) < 0.01))
                    : 'custom'
                }
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) onZoomChange(val);
                }}
                className="h-7 bg-transparent px-1.5 font-heading-num text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                {!ZOOM_PRESETS.some((p) => Math.abs(p - zoom) < 0.01) && (
                  <option value="custom">{zoomPercent}%</option>
                )}
                {ZOOM_PRESETS.map((preset) => (
                  <option key={preset} value={String(preset)}>
                    {Math.round(preset * 100)}%
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in"
                title="Zoom in (Ctrl +)"
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleEnterFitMode}
              title="Fill screen with document (Esc to exit)"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Fit
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Collapsible Page Index Rail (hidden in Fit mode) */}
        {!isFitMode && showPageIndex && (
          <aside className="hidden w-[220px] shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
            <div className="border-b border-slate-100 px-4 py-3">
              <div className="table-header-cell">Page Index</div>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              <div className="space-y-1">
                {pageNumbers.map((p) => {
                  const active = p === currentPage;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => jumpToPage(p)}
                      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'bg-blue-700 font-semibold text-white'
                          : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span>Page</span>
                      <span className="tabular-nums font-bold">
                        {String(p).padStart(2, '0')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
              {content.kind === 'pdf'
                ? 'Drag across PDF text to select and copy.'
                : 'Select any text on the sheet to copy.'}
            </div>
          </aside>
        )}

        {/* Smooth Scrolling Document Canvas */}
        <div
          ref={scrollContainerRef}
          className={`flex-1 overflow-y-auto overflow-x-auto scroll-smooth ${
            isFitMode ? 'px-2 py-4 sm:px-4' : 'px-4 py-6 sm:px-8'
          }`}
        >
          <div
            ref={pagesStackRef}
            className="mx-auto flex min-w-max flex-col items-center gap-6 pb-12"
          >
            {content.kind === 'pdf'
              ? pageNumbers.map((pageNum) => (
                  <PdfPageView
                    key={`${item.id}-${pageNum}`}
                    pdf={content.pdf}
                    pageNumber={pageNum}
                    zoom={zoom}
                    baseSize={
                      content.pageSizes[pageNum - 1] ?? { width: 612, height: 792 }
                    }
                    registerPageRef={registerPageRef}
                  />
                ))
              : content.pages.map((html, idx) => {
                  const pageNum = idx + 1;
                  return (
                    <HtmlSheetPageView
                      key={`${item.id}-${pageNum}`}
                      html={html}
                      pageNumber={pageNum}
                      totalPages={content.numPages}
                      zoom={zoom}
                      pageWidth={content.pageWidth}
                      pageHeight={content.pageHeight}
                      documentName={item.name}
                      registerPageRef={registerPageRef}
                    />
                  );
                })}
          </div>
        </div>
      </div>
    </div>
  );
};
