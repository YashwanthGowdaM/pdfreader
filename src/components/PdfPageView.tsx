import React, { useEffect, useRef, useState } from 'react';
import {
  RenderingCancelledException,
  TextLayer,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import type { PageSize } from '../types/document';

const CSS_UNITS = 96 / 72;

interface PdfPageViewProps {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  baseSize: PageSize;
  registerPageRef: (pageNum: number, el: HTMLDivElement | null) => void;
}

export const PdfPageView: React.FC<PdfPageViewProps> = ({
  pdf,
  pageNumber,
  zoom,
  baseSize,
  registerPageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [actualSize, setActualSize] = useState<PageSize>(baseSize);
  const [isVisible, setIsVisible] = useState<boolean>(pageNumber <= 3);
  const [isRendered, setIsRendered] = useState<boolean>(false);

  const effectiveScale = zoom * CSS_UNITS;
  const widthPx = Math.floor(actualSize.width * effectiveScale);
  const heightPx = Math.floor(actualSize.height * effectiveScale);

  useEffect(() => {
    setActualSize(baseSize);
  }, [baseSize]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
          }
        }
      },
      { rootMargin: '900px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: TextLayer | null = null;

    const renderPage = async () => {
      const canvas = canvasRef.current;
      const textLayerEl = textLayerRef.current;
      if (!canvas || !textLayerEl) return;

      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        setActualSize((prev) =>
          Math.abs(prev.width - baseVp.width) > 0.5 || Math.abs(prev.height - baseVp.height) > 0.5
            ? { width: baseVp.width, height: baseVp.height }
            : prev
        );

        const viewport = page.getViewport({ scale: effectiveScale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);

        const targetW = Math.floor(viewport.width);
        const targetH = Math.floor(viewport.height);

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${targetW}px`;
        canvas.style.height = `${targetH}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
          transform,
        });

        await renderTask.promise;
        if (cancelled) return;

        textLayerEl.innerHTML = '';
        textLayerEl.style.setProperty('--total-scale-factor', String(viewport.scale));

        textLayer = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: textLayerEl,
          viewport,
        });

        await textLayer.render();
        if (cancelled) return;

        const endOfContent = document.createElement('div');
        endOfContent.className = 'endOfContent';
        textLayerEl.appendChild(endOfContent);

        setIsRendered(true);
      } catch (err) {
        if (err instanceof RenderingCancelledException || cancelled) {
          return;
        }
        // Ignore transient cancellation errors on rapid zoom
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
      if (textLayer) {
        try {
          textLayer.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdf, pageNumber, effectiveScale, isVisible]);

  const handleMouseDown = () => {
    textLayerRef.current?.classList.add('selecting');
  };

  const handleMouseUp = () => {
    textLayerRef.current?.classList.remove('selecting');
  };

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        registerPageRef(pageNumber, el);
      }}
      data-page-number={pageNumber}
      style={
        {
          width: `${widthPx}px`,
          height: `${heightPx}px`,
          '--total-scale-factor': effectiveScale,
        } as React.CSSProperties
      }
      className="pdf-page-container page-sheet-shadow mx-auto shrink-0 overflow-hidden rounded-[6px] border border-slate-200/90 bg-white select-none"
    >
      <canvas
        ref={canvasRef}
        className="block select-none"
        style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
      />
      <div
        ref={textLayerRef}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className="textLayer"
      />
      {!isRendered && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80">
          <span className="font-heading-num text-xs font-semibold text-slate-400">
            Rendering page {pageNumber}
          </span>
        </div>
      )}
    </div>
  );
};
