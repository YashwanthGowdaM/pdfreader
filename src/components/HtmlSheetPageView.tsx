import React from 'react';

interface HtmlSheetPageViewProps {
  html: string;
  pageNumber: number;
  totalPages: number;
  zoom: number;
  pageWidth: number;
  pageHeight: number;
  documentName: string;
  registerPageRef: (pageNum: number, el: HTMLDivElement | null) => void;
}

export const HtmlSheetPageView: React.FC<HtmlSheetPageViewProps> = ({
  html,
  pageNumber,
  totalPages,
  zoom,
  pageWidth,
  pageHeight,
  documentName,
  registerPageRef,
}) => {
  const scaledW = Math.floor(pageWidth * zoom);
  const scaledH = Math.floor(pageHeight * zoom);

  return (
    <div
      ref={(el) => registerPageRef(pageNumber, el)}
      data-page-number={pageNumber}
      style={{
        width: `${scaledW}px`,
        height: `${scaledH}px`,
      }}
      className="page-sheet-shadow relative mx-auto shrink-0 overflow-hidden rounded-[6px] border border-slate-200/90 bg-white"
    >
      <div
        style={{
          width: `${pageWidth}px`,
          height: `${pageHeight}px`,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
        }}
        className="flex flex-col justify-between bg-white px-[72px] pt-[56px] pb-[44px]"
      >
        <div
          className="doc-sheet-prose flex-1 overflow-hidden"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3 text-[11px] text-slate-400">
          <span className="max-w-[460px] truncate">{documentName}</span>
          <span className="tabular-nums font-medium text-slate-500">
            Page {pageNumber} of {totalPages}
          </span>
        </div>
      </div>
    </div>
  );
};
