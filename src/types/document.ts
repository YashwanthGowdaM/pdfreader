import type { PDFDocumentProxy } from 'pdfjs-dist';

export type DocumentFormat =
  | 'PDF'
  | 'DOCX'
  | 'TXT'
  | 'MD'
  | 'CSV'
  | 'TSV'
  | 'JSON'
  | 'RTF'
  | 'HTML'
  | 'XML'
  | 'LOG';

export interface PageSize {
  width: number;
  height: number;
}

export interface PdfParsedDocument {
  kind: 'pdf';
  pdf: PDFDocumentProxy;
  numPages: number;
  pageSizes: PageSize[];
}

export interface PaginatedHtmlDocument {
  kind: 'paginated-html';
  pages: string[];
  numPages: number;
  pageWidth: number;
  pageHeight: number;
  plainTextPages: string[];
}

export type ParsedDocumentContent = PdfParsedDocument | PaginatedHtmlDocument;

export interface DocumentItem {
  id: string;
  name: string;
  format: DocumentFormat;
  sizeBytes: number;
  addedAt: string;
  isSample?: boolean;
  buffer: ArrayBuffer;
  numPages?: number;
}

export interface ActiveDocument {
  item: DocumentItem;
  content: ParsedDocumentContent;
}
