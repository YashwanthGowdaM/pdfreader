import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import type {
  DocumentFormat,
  PageSize,
  ParsedDocumentContent,
} from '../types/document';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export const PAGE_SHEET_WIDTH = 816;
export const PAGE_SHEET_HEIGHT = 1056;
const CONTENT_WIDTH = 672; // 816 - (72 * 2)
const CONTENT_MAX_HEIGHT = 900; // 1056 - (68 + 88 footer margin)

const EXTENSION_MAP: Record<string, DocumentFormat> = {
  pdf: 'PDF',
  docx: 'DOCX',
  txt: 'TXT',
  md: 'MD',
  markdown: 'MD',
  csv: 'CSV',
  tsv: 'TSV',
  json: 'JSON',
  rtf: 'RTF',
  html: 'HTML',
  htm: 'HTML',
  xml: 'XML',
  log: 'LOG',
};

export const SUPPORTED_EXTENSIONS = Object.keys(EXTENSION_MAP);

export function detectFormat(filename: string): DocumentFormat | null {
  const parts = filename.toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  return EXTENSION_MAP[ext] ?? null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeDomTree(root: HTMLElement): void {
  const blockedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'BASE']);
  const walk = (node: Element) => {
    const children = Array.from(node.children);
    for (const child of children) {
      if (blockedTags.has(child.tagName)) {
        child.remove();
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith('on')) {
          child.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
          child.removeAttribute(attr.name);
        }
      }
      walk(child);
    }
  };
  walk(root);
}

function isNumericValue(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /^[+-]?[$€£¥]?\s?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?%?$/.test(trimmed);
}

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(current);
        current = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function delimitedToHtml(text: string, delimiter: string): string {
  const rows = parseDelimitedText(text, delimiter);
  if (rows.length === 0) return '<p>Empty table file.</p>';

  const headers = rows[0];
  const bodyRows = rows.slice(1);
  const colNumeric = headers.map((_, colIdx) => {
    const sample = bodyRows.slice(0, 20).map((r) => r[colIdx] ?? '').filter((v) => v.trim() !== '');
    return sample.length > 0 && sample.every(isNumericValue);
  });

  const thead = `<thead><tr>${headers
    .map((h, i) => `<th${colNumeric[i] ? ' class="num-cell"' : ''}>${escapeHtml(h.trim())}</th>`)
    .join('')}</tr></thead>`;

  const tbody = `<tbody>${bodyRows
    .map(
      (r) =>
        `<tr>${headers
          .map((_, i) => {
            const val = r[i] ?? '';
            return `<td${colNumeric[i] ? ' class="num-cell"' : ''}>${escapeHtml(val)}</td>`;
          })
          .join('')}</tr>`
    )
    .join('')}</tbody>`;

  return `<table>${thead}${tbody}</table>`;
}

function inlineMarkdownToHtml(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/_([^_]+)_/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
    const safeUrl = String(url).trim();
    if (/^https?:\/\//i.test(safeUrl) || safeUrl.startsWith('#')) {
      return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
    return label;
  });
  return out;
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Blank line
    if (line.trim() === '') {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      blocks.push('<hr />');
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${inlineMarkdownToHtml(headingMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(lines[i + 1])
    ) {
      const parsePipeRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parsePipeRow(line);
      const alignLine = parsePipeRow(lines[i + 1]);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(parsePipeRow(lines[i]));
        i++;
      }

      const isRightCol = headers.map((_, colIdx) => {
        if ((alignLine[colIdx] ?? '').endsWith(':')) return true;
        const colVals = bodyRows.map((r) => r[colIdx] ?? '').filter(Boolean);
        return colVals.length > 0 && colVals.every(isNumericValue);
      });

      const thead = `<thead><tr>${headers
        .map((h, idx) => `<th${isRightCol[idx] ? ' class="num-cell"' : ''}>${inlineMarkdownToHtml(h)}</th>`)
        .join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map(
          (r) =>
            `<tr>${headers
              .map((_, idx) => `<td${isRightCol[idx] ? ' class="num-cell"' : ''}>${inlineMarkdownToHtml(r[idx] ?? '')}</td>`)
              .join('')}</tr>`
        )
        .join('')}</tbody>`;
      blocks.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(`<blockquote><p>${inlineMarkdownToHtml(quoteLines.join(' '))}</p></blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdownToHtml(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i++;
      }
      blocks.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${inlineMarkdownToHtml(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      blocks.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('>')
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(`<p>${inlineMarkdownToHtml(paraLines.join(' '))}</p>`);
  }

  return blocks.join('\n');
}

function rtfToHtml(rtf: string): string {
  // Basic clean RTF text extractor preserving paragraphs
  let text = rtf
    .replace(/\\par[d]?/g, '\n\n')
    .replace(/\\line/g, '\n')
    .replace(/\\tab/g, '    ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_m, code) => {
      const n = parseInt(code, 10);
      return String.fromCharCode(n < 0 ? n + 65536 : n);
    });

  // Remove header/destination groups like {\fonttbl ...}, {\colortbl ...}, {\stylesheet ...}, {\info ...}
  text = text.replace(/\{\\\*?[^{}]*\}/g, '');
  text = text.replace(/\{\\(fonttbl|colortbl|stylesheet|info|pict|object)[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');
  text = text.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  text = text.replace(/[{}]/g, '');

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return '<p>No readable text found in this RTF document.</p>';
  }
  return paragraphs.map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`).join('\n');
}

function plainTextToHtml(text: string, monospace = false): string {
  const normalized = text.replace(/\r\n/g, '\n');
  if (monospace) {
    return `<pre>${escapeHtml(normalized)}</pre>`;
  }
  const lines = normalized.split('\n');
  if (lines.length === 0) return '<p></p>';

  const blocks: string[] = [];
  let para: string[] = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (para.length > 0) {
        blocks.push(`<p>${escapeHtml(para.join('\n')).replace(/\n/g, '<br />')}</p>`);
        para = [];
      }
    } else {
      para.push(line);
    }
  }
  if (para.length > 0) {
    blocks.push(`<p>${escapeHtml(para.join('\n')).replace(/\n/g, '<br />')}</p>`);
  }
  return blocks.length > 0 ? blocks.join('\n') : '<p>(Empty document)</p>';
}

/**
 * Splits arbitrary HTML blocks into deterministic 816x1056 pages so Word, Markdown,
 * CSV, and Text documents have crisp pages with zero clipping and smooth page jumping.
 */
function paginateHtmlToPages(rawHtml: string): { pages: string[]; plainTextPages: string[] } {
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(rawHtml || '<p></p>', 'text/html');
  sanitizeDomTree(parsedDoc.body);

  const measureBox = document.createElement('div');
  measureBox.className = 'doc-sheet-prose';
  measureBox.style.position = 'fixed';
  measureBox.style.left = '-99999px';
  measureBox.style.top = '0';
  measureBox.style.width = `${CONTENT_WIDTH}px`;
  measureBox.style.visibility = 'hidden';
  measureBox.style.pointerEvents = 'none';
  document.body.appendChild(measureBox);

  const pages: string[] = [];
  const plainTextPages: string[] = [];

  const flushPage = () => {
    if (measureBox.childNodes.length === 0) return;
    pages.push(measureBox.innerHTML);
    plainTextPages.push((measureBox.textContent ?? '').trim());
    measureBox.innerHTML = '';
  };

  const appendBlock = (el: HTMLElement) => {
    measureBox.appendChild(el);
    if (measureBox.scrollHeight <= CONTENT_MAX_HEIGHT) {
      return;
    }

    measureBox.removeChild(el);

    // Split oversized TABLE across pages row by row while repeating thead
    if (el.tagName === 'TABLE') {
      const thead = el.querySelector('thead');
      const rows = Array.from(el.querySelectorAll('tbody tr'));
      if (rows.length > 0) {
        let idx = 0;
        while (idx < rows.length) {
          const tbl = document.createElement('table');
          if (thead) tbl.appendChild(thead.cloneNode(true));
          const tbody = document.createElement('tbody');
          tbl.appendChild(tbody);
          measureBox.appendChild(tbl);

          let addedAny = false;
          while (idx < rows.length) {
            const rowClone = rows[idx].cloneNode(true) as HTMLTableRowElement;
            tbody.appendChild(rowClone);
            if (measureBox.scrollHeight > CONTENT_MAX_HEIGHT) {
              tbody.removeChild(rowClone);
              if (!addedAny && measureBox.children.length === 1) {
                // Single row taller than page: force keep so we advance
                tbody.appendChild(rowClone);
                idx++;
              }
              break;
            }
            addedAny = true;
            idx++;
          }

          if (!addedAny && measureBox.children.length > 1) {
            measureBox.removeChild(tbl);
            flushPage();
          } else if (idx < rows.length) {
            flushPage();
          }
        }
        return;
      }
    }

    // Split oversized UL / OL item by item
    if (el.tagName === 'UL' || el.tagName === 'OL') {
      const items = Array.from(el.children);
      if (items.length > 1) {
        let idx = 0;
        while (idx < items.length) {
          const list = document.createElement(el.tagName.toLowerCase());
          measureBox.appendChild(list);
          let addedAny = false;
          while (idx < items.length) {
            const liClone = items[idx].cloneNode(true);
            list.appendChild(liClone);
            if (measureBox.scrollHeight > CONTENT_MAX_HEIGHT) {
              list.removeChild(liClone);
              if (!addedAny && measureBox.children.length === 1) {
                list.appendChild(liClone);
                idx++;
              }
              break;
            }
            addedAny = true;
            idx++;
          }
          if (!addedAny && measureBox.children.length > 1) {
            measureBox.removeChild(list);
            flushPage();
          } else if (idx < items.length) {
            flushPage();
          }
        }
        return;
      }
    }

    // Split oversized PRE line by line
    if (el.tagName === 'PRE') {
      const lines = (el.textContent ?? '').split('\n');
      if (lines.length > 1) {
        let idx = 0;
        while (idx < lines.length) {
          const pre = document.createElement('pre');
          measureBox.appendChild(pre);
          const chunk: string[] = [];
          while (idx < lines.length) {
            chunk.push(lines[idx]);
            pre.textContent = chunk.join('\n');
            if (measureBox.scrollHeight > CONTENT_MAX_HEIGHT) {
              chunk.pop();
              if (chunk.length === 0 && measureBox.children.length === 1) {
                pre.textContent = lines[idx];
                idx++;
              } else {
                pre.textContent = chunk.join('\n');
              }
              break;
            }
            idx++;
          }
          if (chunk.length === 0 && measureBox.children.length > 1) {
            measureBox.removeChild(pre);
            flushPage();
          } else if (idx < lines.length) {
            flushPage();
          }
        }
        return;
      }
    }

    // Split oversized paragraph by words if single block exceeds whole page
    if (el.tagName === 'P' && measureBox.children.length === 0) {
      const words = (el.textContent ?? '').split(/\s+/);
      if (words.length > 20) {
        let idx = 0;
        while (idx < words.length) {
          const p = document.createElement('p');
          measureBox.appendChild(p);
          const chunk: string[] = [];
          while (idx < words.length) {
            chunk.push(words[idx]);
            p.textContent = chunk.join(' ');
            if (measureBox.scrollHeight > CONTENT_MAX_HEIGHT) {
              chunk.pop();
              p.textContent = chunk.join(' ');
              break;
            }
            idx++;
          }
          if (idx < words.length) {
            flushPage();
          }
        }
        return;
      }
    }

    // Normal overflow: flush current page and place block on next page
    if (measureBox.children.length > 0) {
      flushPage();
      measureBox.appendChild(el);
    } else {
      measureBox.appendChild(el);
      flushPage();
    }
  };

  try {
    const nodes = Array.from(parsedDoc.body.childNodes);
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent ?? '').trim();
        if (!text) continue;
        const p = document.createElement('p');
        p.textContent = text;
        appendBlock(p);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        appendBlock(node.cloneNode(true) as HTMLElement);
      }
    }
    flushPage();
  } finally {
    document.body.removeChild(measureBox);
  }

  if (pages.length === 0) {
    pages.push('<p>(Empty document)</p>');
    plainTextPages.push('(Empty document)');
  }

  return { pages, plainTextPages };
}

export async function parseDocumentBuffer(
  filename: string,
  buffer: ArrayBuffer
): Promise<ParsedDocumentContent> {
  const format = detectFormat(filename) ?? 'TXT';

  if (format === 'PDF') {
    const copy = new Uint8Array(buffer.slice(0));
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    const pdf = await loadingTask.promise;
    const numPages = pdf.numPages;

    const pageSizes: PageSize[] = new Array(numPages);
    const firstPage = await pdf.getPage(1);
    const firstVp = firstPage.getViewport({ scale: 1 });
    const fallbackSize: PageSize = { width: firstVp.width, height: firstVp.height };
    pageSizes[0] = fallbackSize;

    const eagerLimit = Math.min(numPages, 80);
    await Promise.all(
      Array.from({ length: eagerLimit - 1 }, async (_, idx) => {
        const pageNum = idx + 2;
        const p = await pdf.getPage(pageNum);
        const vp = p.getViewport({ scale: 1 });
        pageSizes[pageNum - 1] = { width: vp.width, height: vp.height };
      })
    );

    for (let i = eagerLimit; i < numPages; i++) {
      pageSizes[i] = fallbackSize;
    }

    return {
      kind: 'pdf',
      pdf,
      numPages,
      pageSizes,
    };
  }

  let html = '';

  if (format === 'DOCX') {
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) });
    html = result.value || '<p>(Empty Word document)</p>';
  } else {
    const text = new TextDecoder('utf-8').decode(buffer);
    if (format === 'MD') {
      html = markdownToHtml(text);
    } else if (format === 'CSV') {
      html = delimitedToHtml(text, ',');
    } else if (format === 'TSV') {
      html = delimitedToHtml(text, '\t');
    } else if (format === 'JSON') {
      try {
        const formatted = JSON.stringify(JSON.parse(text), null, 2);
        html = plainTextToHtml(formatted, true);
      } catch {
        html = plainTextToHtml(text, true);
      }
    } else if (format === 'XML' || format === 'LOG') {
      html = plainTextToHtml(text, true);
    } else if (format === 'HTML') {
      html = text;
    } else if (format === 'RTF') {
      html = rtfToHtml(text);
    } else {
      html = plainTextToHtml(text, false);
    }
  }

  const { pages, plainTextPages } = paginateHtmlToPages(html);

  return {
    kind: 'paginated-html',
    pages,
    numPages: pages.length,
    pageWidth: PAGE_SHEET_WIDTH,
    pageHeight: PAGE_SHEET_HEIGHT,
    plainTextPages,
  };
}
