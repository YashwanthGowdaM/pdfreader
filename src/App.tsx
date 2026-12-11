import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { ActiveDocument, DocumentItem } from './types/document';
import { detectFormat, parseDocumentBuffer } from './utils/documentParser';
import {
  clearCachedDocuments,
  deleteCachedDocument,
  loadCachedDocuments,
  loadDocumentLastPage,
  loadSavedZoom,
  saveCachedDocument,
  saveDocumentLastPage,
  saveLastActiveDocId,
  saveZoomPreference,
} from './utils/documentCache';
import { DocumentLibrary } from './components/DocumentLibrary';
import { DocumentReader } from './components/DocumentReader';

type WorkspaceView = 'library' | 'reader';

export default function App() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [activeDoc, setActiveDoc] = useState<ActiveDocument | null>(null);
  const [activeInitialPage, setActiveInitialPage] = useState<number>(1);
  const [view, setView] = useState<WorkspaceView>('library');
  const [zoom, setZoom] = useState<number>(() => loadSavedZoom());
  const [isFitMode, setIsFitMode] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const headerFileInputRef = useRef<HTMLInputElement | null>(null);
  const activePdfRef = useRef<ActiveDocument | null>(null);
  const documentsRef = useRef<DocumentItem[]>([]);

  useEffect(() => {
    activePdfRef.current = activeDoc;
  }, [activeDoc]);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  const destroyPdfIfNeeded = (doc: ActiveDocument | null) => {
    if (doc && doc.content.kind === 'pdf') {
      doc.content.pdf.loadingTask.destroy().catch(() => {});
    }
  };

  useEffect(() => {
    return () => {
      destroyPdfIfNeeded(activePdfRef.current);
    };
  }, []);

  const handleZoomChange = useCallback((nextZoom: number) => {
    setZoom(nextZoom);
    saveZoomPreference(nextZoom);
  }, []);

  const upsertAndCacheDocument = useCallback(async (newItem: DocumentItem) => {
    const existing = documentsRef.current.find(
      (d) => d.name === newItem.name && d.sizeBytes === newItem.sizeBytes
    );
    const finalItem: DocumentItem = existing
      ? { ...newItem, id: existing.id }
      : newItem;

    setDocuments((prev) => [
      finalItem,
      ...prev.filter((d) => d.id !== finalItem.id),
    ]);
    await saveCachedDocument(finalItem);
    return finalItem;
  }, []);

  const openDocumentItem = useCallback(async (item: DocumentItem) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const parsed = await parseDocumentBuffer(item.name, item.buffer);
      const updatedItem = { ...item, numPages: parsed.numPages };
      setDocuments((prev) =>
        prev.map((d) => (d.id === item.id ? updatedItem : d))
      );
      if (item.numPages !== parsed.numPages) {
        saveCachedDocument(updatedItem).catch(() => {});
      }

      const savedPage = loadDocumentLastPage(item.id);
      setActiveInitialPage(savedPage);
      saveLastActiveDocId(item.id);

      destroyPdfIfNeeded(activePdfRef.current);
      setActiveDoc({
        item: updatedItem,
        content: parsed,
      });

      setView('reader');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to parse this document.';
      setErrorMessage(`Could not open "${item.name}": ${msg}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsLoading(true);
      setErrorMessage(null);

      let lastOpened: DocumentItem | null = null;

      for (const file of files) {
        const format = detectFormat(file.name);
        if (!format) {
          setErrorMessage(
            `Unsupported file format for "${file.name}". Supported: PDF, DOCX, TXT, MD, CSV, TSV, JSON, RTF, HTML, XML, LOG.`
          );
          continue;
        }

        try {
          const buffer = await file.arrayBuffer();
          const parsed = await parseDocumentBuffer(file.name, buffer);
          const now = new Date();
          const timeStr = now.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          const candidate: DocumentItem = {
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: file.name,
            format,
            sizeBytes: file.size,
            addedAt: timeStr,
            buffer,
            numPages: parsed.numPages,
          };

          const savedItem = await upsertAndCacheDocument(candidate);

          if (file === files[files.length - 1]) {
            const savedPage = loadDocumentLastPage(savedItem.id);
            setActiveInitialPage(savedPage);
            saveLastActiveDocId(savedItem.id);
            destroyPdfIfNeeded(activePdfRef.current);
            setActiveDoc({ item: savedItem, content: parsed });
            lastOpened = savedItem;
          } else if (parsed.kind === 'pdf') {
            parsed.pdf.loadingTask.destroy().catch(() => {});
          }
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Failed to read file.';
          setErrorMessage(`Could not open "${file.name}": ${msg}`);
        }
      }

      setIsLoading(false);
      if (lastOpened) {
        setView('reader');
      }
    },
    [upsertAndCacheDocument]
  );

  const openDesktopPayloads = useCallback(
    async (payloads: { name: string; sizeBytes: number; data: Uint8Array }[]) => {
      if (payloads.length === 0) return;
      setIsLoading(true);
      setErrorMessage(null);

      let lastOpened: DocumentItem | null = null;

      for (let i = 0; i < payloads.length; i++) {
        const payload = payloads[i];
        const format = detectFormat(payload.name);
        if (!format) {
          setErrorMessage(
            `Unsupported file format for "${payload.name}". Supported: PDF, DOCX, TXT, MD, CSV, TSV, JSON, RTF, HTML, XML, LOG.`
          );
          continue;
        }

        try {
          const buffer = payload.data.buffer.slice(
            payload.data.byteOffset,
            payload.data.byteOffset + payload.data.byteLength
          ) as ArrayBuffer;
          const parsed = await parseDocumentBuffer(payload.name, buffer);
          const now = new Date();
          const timeStr = now.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });

          const candidate: DocumentItem = {
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: payload.name,
            format,
            sizeBytes: payload.sizeBytes,
            addedAt: timeStr,
            buffer,
            numPages: parsed.numPages,
          };

          const savedItem = await upsertAndCacheDocument(candidate);

          if (i === payloads.length - 1) {
            const savedPage = loadDocumentLastPage(savedItem.id);
            setActiveInitialPage(savedPage);
            saveLastActiveDocId(savedItem.id);
            destroyPdfIfNeeded(activePdfRef.current);
            setActiveDoc({ item: savedItem, content: parsed });
            lastOpened = savedItem;
          } else if (parsed.kind === 'pdf') {
            parsed.pdf.loadingTask.destroy().catch(() => {});
          }
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Failed to read file.';
          setErrorMessage(`Could not open "${payload.name}": ${msg}`);
        }
      }

      setIsLoading(false);
      if (lastOpened) {
        setView('reader');
      }
    },
    [upsertAndCacheDocument]
  );

  // Restore cached documents on startup and wire desktop file-open listener
  useEffect(() => {
    let active = true;

    const initCacheAndDesktop = async () => {
      const cached = await loadCachedDocuments();
      if (!active) return;

      if (cached.length > 0) {
        setDocuments(cached);
      }

      const bridge = window.readMyFileDesktop;
      if (bridge) {
        try {
          const pending = await bridge.consumePendingFiles();
          if (active && pending.length > 0) {
            await openDesktopPayloads(pending);
          }
        } catch {
          // ignore
        }
      }
    };

    initCacheAndDesktop();

    const bridge = window.readMyFileDesktop;
    const unsubscribe = bridge
      ? bridge.onOpenFile((payload) => {
          openDesktopPayloads([payload]);
        })
      : undefined;

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [openDesktopPayloads]);

  const handleRemoveDocument = useCallback(
    (id: string) => {
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      deleteCachedDocument(id).catch(() => {});
      if (activeDoc?.item.id === id) {
        destroyPdfIfNeeded(activeDoc);
        setActiveDoc(null);
        setIsFitMode(false);
        setView('library');
      }
    },
    [activeDoc]
  );

  const handleClearAll = useCallback(() => {
    setDocuments([]);
    clearCachedDocuments().catch(() => {});
    if (activeDoc) {
      destroyPdfIfNeeded(activeDoc);
      setActiveDoc(null);
      setIsFitMode(false);
      setView('library');
    }
  }, [activeDoc]);

  const handleSwitchToReader = () => {
    if (activeDoc) {
      setView('reader');
      return;
    }
    if (documents.length > 0) {
      openDocumentItem(documents[0]);
    }
  };

  const handleReaderPageChange = useCallback(
    (page: number) => {
      if (activeDoc?.item.id) {
        saveDocumentLastPage(activeDoc.item.id, page);
      }
    },
    [activeDoc?.item.id]
  );

  const isFullScreenFit = view === 'reader' && Boolean(activeDoc) && isFitMode;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Top Navigation Bar (auto-hidden in Fit mode) */}
      {!isFullScreenFit && (
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-[60px] max-w-[1400px] items-center justify-between gap-8 px-4 sm:px-6">
            {/* Zone 1: Brand logo + wordmark */}
            <button
              type="button"
              onClick={() => {
                setIsFitMode(false);
                setView('library');
              }}
              className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-[-0.03em] text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <img
                src="./logo.png"
                alt=""
                className="h-7 w-7 rounded-md object-contain"
              />
              <span>ReadMyFile</span>
            </button>

            {/* Zone 2: Clean single-line nav links */}
            <nav className="flex items-center gap-6 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setIsFitMode(false);
                  setView('library');
                }}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  view === 'library'
                    ? 'border-blue-700 font-semibold text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Library
              </button>
              <button
                type="button"
                onClick={handleSwitchToReader}
                disabled={!activeDoc && documents.length === 0}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  view === 'reader'
                    ? 'border-blue-700 font-semibold text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                Reader
              </button>
            </nav>

            {/* Zone 3: Single primary action */}
            <div className="flex items-center shrink-0">
              <input
                ref={headerFileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.rtf,.html,.htm,.xml,.log"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={isLoading}
                onClick={() => headerFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Open File
              </button>
            </div>
          </div>
        </header>
      )}

      {view === 'reader' && activeDoc ? (
        <DocumentReader
          key={activeDoc.item.id}
          doc={activeDoc}
          zoom={zoom}
          initialPage={activeInitialPage}
          isFitMode={isFitMode}
          onSetFitMode={setIsFitMode}
          onZoomChange={handleZoomChange}
          onPageChange={handleReaderPageChange}
          onBackToLibrary={() => {
            setIsFitMode(false);
            setView('library');
          }}
        />
      ) : (
        <DocumentLibrary
          documents={documents}
          activeDocId={activeDoc?.item.id ?? null}
          zoom={zoom}
          isLoading={isLoading}
          errorMessage={errorMessage}
          onSelectDocument={openDocumentItem}
          onUploadFiles={handleUploadFiles}
          onRemoveDocument={handleRemoveDocument}
          onClearAll={handleClearAll}
          onDismissError={() => setErrorMessage(null)}
        />
      )}
    </div>
  );
}
