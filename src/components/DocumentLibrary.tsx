import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocumentItem } from '../types/document';
import { formatFileSize } from '../utils/documentParser';

interface DocumentLibraryProps {
  documents: DocumentItem[];
  activeDocId: string | null;
  zoom: number;
  isLoading: boolean;
  errorMessage: string | null;
  onSelectDocument: (item: DocumentItem) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onRemoveDocument: (id: string) => void;
  onClearAll: () => void;
  onDismissError: () => void;
}

type FormatFilter = 'all' | 'pdf' | 'docx' | 'text';

export const DocumentLibrary: React.FC<DocumentLibraryProps> = ({
  documents,
  activeDocId,
  zoom,
  isLoading,
  errorMessage,
  onSelectDocument,
  onUploadFiles,
  onRemoveDocument,
  onClearAll,
  onDismissError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FormatFilter>('all');

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filter === 'pdf' && doc.format !== 'PDF') return false;
      if (filter === 'docx' && doc.format !== 'DOCX') return false;
      if (filter === 'text' && (doc.format === 'PDF' || doc.format === 'DOCX')) return false;
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) || doc.format.toLowerCase().includes(q)
      );
    });
  }, [documents, filter, searchQuery]);

  const totalPages = useMemo(
    () => documents.reduce((sum, d) => sum + (d.numPages ?? 0), 0),
    [documents]
  );

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  const renderFormatIcon = (format: DocumentItem['format']) => {
    if (format === 'CSV' || format === 'TSV') {
      return <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-400" />;
    }
    return <FileText className="h-4 w-4 shrink-0 text-slate-400" />;
  };

  return (
    <main className="mx-auto max-w-[1160px] px-4 py-8 sm:px-6 lg:py-10">
      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 text-xs font-semibold text-red-700 underline underline-offset-2 hover:text-red-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload & Dropzone Hero Card */}
      <section className="card-surface p-6 sm:p-8">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <h1 className="max-w-lg text-3xl font-extrabold tracking-[-0.03em] text-slate-900 sm:text-[36px] sm:leading-[1.12] [text-wrap:balance]">
              Read PDF, Word, and text documents cleanly.
            </h1>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-slate-600">
              Open files directly in your browser with smooth page scrolling, exact
              page-number jumping, zoom scaling, and selectable PDF text.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-slate-500">
              <span>PDF</span>
              <span aria-hidden="true">·</span>
              <span>DOCX</span>
              <span aria-hidden="true">·</span>
              <span>TXT</span>
              <span aria-hidden="true">·</span>
              <span>Markdown</span>
              <span aria-hidden="true">·</span>
              <span>CSV &amp; TSV</span>
              <span aria-hidden="true">·</span>
              <span>JSON &amp; RTF</span>
              <span aria-hidden="true">·</span>
              <span>HTML &amp; XML</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex h-full min-h-[190px] flex-col items-center justify-center rounded-md border border-dashed px-6 py-8 text-center transition-colors ${
                isDragging
                  ? 'border-blue-700 bg-blue-50/50'
                  : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
              }`}
            >
              <Upload className="h-6 w-6 text-slate-500" />
              <p className="mt-3 font-display text-base font-bold text-slate-900">
                {isLoading ? 'Processing document...' : 'Drop a document here'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Files stay local in your browser memory.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.rtf,.html,.htm,.xml,.log"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={isLoading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Choose File
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Summary Row */}
      <section className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="card-surface px-5 py-4">
          <div className="table-header-cell">Documents</div>
          <div className="font-heading-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {documents.length}
          </div>
        </div>
        <div className="card-surface px-5 py-4">
          <div className="table-header-cell">Indexed Pages</div>
          <div className="font-heading-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {totalPages}
          </div>
        </div>
        <div className="card-surface px-5 py-4">
          <div className="table-header-cell">Supported Formats</div>
          <div className="font-heading-num mt-1.5 text-2xl font-extrabold text-slate-900">
            11
          </div>
        </div>
        <div className="card-surface px-5 py-4">
          <div className="table-header-cell">Reader Zoom</div>
          <div className="font-heading-num mt-1.5 text-2xl font-extrabold text-slate-900">
            {Math.round(zoom * 100)}%
          </div>
        </div>
      </section>

      {/* Documents Table Card */}
      <section className="card-surface mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              Workspace Documents
            </h2>
            <p className="text-xs text-slate-500">
              Select any document below to open it in the paginated reader.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Filter */}
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pdf', label: 'PDF' },
                  { id: 'docx', label: 'Word' },
                  { id: 'text', label: 'Text & CSV' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by filename..."
                aria-label="Filter documents"
                className="h-8 w-48 rounded-md border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 focus:outline-none sm:w-56"
              />
            </div>

            {documents.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80">
                <th className="table-header-cell px-6 py-3">Document</th>
                <th className="table-header-cell px-4 py-3">Format</th>
                <th className="table-header-cell px-4 py-3 text-right">Pages</th>
                <th className="table-header-cell px-4 py-3 text-right">Size</th>
                <th className="table-header-cell px-4 py-3 text-right">Added</th>
                <th className="table-header-cell px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredDocuments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    {documents.length === 0 ? (
                      <>
                        <p className="font-display text-sm font-bold text-slate-800">
                          No documents opened yet
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Drop a PDF, Word, or text file above or click Choose File to begin reading.
                        </p>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="mt-4 inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Open Document
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="font-display text-sm font-bold text-slate-800">
                          No matching documents
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Clear your filter or search query to view your opened documents.
                        </p>
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                filteredDocuments.map((doc) => {
                  const isActive = doc.id === activeDocId;
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => onSelectDocument(doc)}
                      className={`cursor-pointer transition-colors ${
                        isActive ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          {renderFormatIcon(doc.format)}
                          <span className="font-medium text-slate-900">
                            {doc.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-500">
                        {doc.format}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-right text-xs font-semibold text-slate-700">
                        {doc.numPages ?? '—'}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-right text-xs text-slate-600">
                        {formatFileSize(doc.sizeBytes)}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-right text-xs text-slate-500">
                        {doc.addedAt}
                      </td>
                      <td
                        className="px-6 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectDocument(doc)}
                            className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveDocument(doc.id)}
                            aria-label={`Remove ${doc.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
