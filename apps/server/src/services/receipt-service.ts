import fs from 'node:fs';
import path from 'node:path';
import {
  type CustomerPayment,
  formatInteger,
  formatRupiah,
  formatUnitQty,
  type ReceiptSavedResponse,
  type Sale,
  type Settings,
} from '@toko-podomoro/shared';
import PDFDocument from 'pdfkit';
import { appErrors } from '../errors';
import { findPaymentById, updatePayment } from '../repositories/customer-payments-repository';
import { findSaleById, updateSale } from '../repositories/sales-repository';
import type { ServiceContext } from './context';
import { loadPayment } from './payment-service';
import { getSale } from './sale-service';
import { getSettings } from './settings-service';

// Receipt rules: docs/design.md 6.2. Monospace text, so columns line up on thermal paper.

/** Characters per line by paper width. */
const LINE_CHARS = { '70': 37, '80': 42 } as const;
const MM_TO_PT = 72 / 25.4;
const MARGIN_PT = 8;
/** Courier glyphs are 0.6 em wide. */
const COURIER_EM_WIDTH = 0.6;
/** One nota page holds at most 30 items and is at most 29 cm tall (docs/design.md 6.2). */
export const MAX_ITEMS_PER_PAGE = 30;
const MAX_PAGE_HEIGHT_PT = 29 * 10 * MM_TO_PT;
const LINE_HEIGHT_FACTOR = 1.25;

/** Fixed-width text lines that fit on one page, by paper width. */
function maxLinesPerPage(widthMm: 70 | 80): number {
  const lineHeight = fontSizeFor(widthMm) * LINE_HEIGHT_FACTOR;
  return Math.floor((MAX_PAGE_HEIGHT_PT - 2 * MARGIN_PT) / lineHeight);
}

function fontSizeFor(widthMm: 70 | 80): number {
  const chars = widthMm === 80 ? LINE_CHARS['80'] : LINE_CHARS['70'];
  return (widthMm * MM_TO_PT - 2 * MARGIN_PT) / (chars * COURIER_EM_WIDTH);
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= width) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    // Words longer than a line are cut.
    let rest = word;
    while (rest.length > width) {
      lines.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    current = rest;
  }
  if (current) lines.push(current);
  return lines;
}

const center = (text: string, width: number) =>
  wrap(text, width).map((line) =>
    line.padStart(Math.floor((width + line.length) / 2)).padEnd(width),
  );

/** `left` and `right` on one line, right-aligned; `right` moves to its own line if needed. */
function columns(left: string, right: string, width: number): string[] {
  if (left.length + 1 + right.length <= width) {
    return [left + right.padStart(width - left.length)];
  }
  return [...wrap(left, width), right.padStart(width)];
}

/** Two-digit local date and time, e.g. `22/10/2026 14:05`. */
function localDateTime(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export interface ReceiptOptions {
  /** Held-sale draft: prints "DRAFT" and is not recorded. */
  draft?: boolean;
}

/** The receipt as fixed-width text lines (all pages joined). Pure, so it is tested directly. */
export function receiptLines(sale: Sale, settings: Settings, options: ReceiptOptions): string[] {
  return receiptPages(sale, settings, options).flat();
}

function itemLines(item: Sale['items'][number], w: number): string[] {
  const displayName = item.note ? `${item.productName} (${item.note})` : item.productName;
  const qty = `${formatUnitQty(item.qtyBase, item.unitFactor)} ${item.unitName}`;
  return [
    ...wrap(displayName, w),
    ...columns(`  ${qty} x ${formatInteger(item.unitPrice)}`, formatInteger(item.subtotal), w),
  ];
}

/**
 * The receipt split into pages: at most 30 items and 29 cm per page, never one long strip.
 * Page 1 carries the full header; later pages repeat the store name, the status banners and the
 * nota number. Totals, payments, kasbon and footer print once, on the last page. Every page of a
 * multi-page nota ends with "Hal i/n". A page closes early when long item names would push it
 * past 29 cm.
 */
export function receiptPages(
  sale: Sale,
  settings: Settings,
  { draft }: ReceiptOptions,
): string[][] {
  const w = LINE_CHARS[settings.receiptWidth];
  const maxLines = maxLinesPerPage(settings.receiptWidth === '80' ? 80 : 70);
  const rule = '-'.repeat(w);
  const banners: string[] = [];
  if (sale.status === 'voided') banners.push(...center('*** DIBATALKAN ***', w));
  if (draft) banners.push(...center('*** DRAFT ***', w));

  const firstHeader: string[] = [...center(settings.storeName, w)];
  if (settings.storeAddress) firstHeader.push(...center(settings.storeAddress, w));
  if (settings.storePhone) firstHeader.push(...center(settings.storePhone, w));
  firstHeader.push(...banners, rule);
  firstHeader.push(...columns('No', sale.number ?? '-', w));
  firstHeader.push(...columns('Tanggal', localDateTime(sale.completedAt ?? sale.createdAt), w));
  firstHeader.push(...columns('Kasir', sale.cashierName, w));
  if (sale.customerName) firstHeader.push(...columns('Pelanggan', sale.customerName, w));
  firstHeader.push(rule);

  const nextHeader: string[] = [...center(settings.storeName, w), ...banners, rule];
  nextHeader.push(...columns('No', sale.number ?? '-', w));
  if (sale.customerName) nextHeader.push(...columns('Pelanggan', sale.customerName, w));
  nextHeader.push(rule);

  const footer: string[] = [rule, `Total Item: ${sale.itemCount}`];
  if (sale.roundingAmount !== 0) {
    footer.push(...columns('Pembulatan', formatInteger(sale.roundingAmount), w));
  }
  footer.push(...columns('TOTAL', formatRupiah(sale.total), w));
  for (const payment of sale.payments) {
    const methodLabel =
      payment.method === 'cash' ? 'Tunai' : payment.method === 'qris' ? 'QRIS' : 'Transfer';
    footer.push(...columns(methodLabel, formatInteger(payment.amount), w));
  }
  if (sale.debtAmount === 0) {
    // Total < 0: every item on the sale was a return, so the store pays the customer back.
    footer.push(
      ...columns(sale.total < 0 ? 'Pengembalian' : 'Kembali', formatInteger(sale.changeAmount), w),
    );
  }
  // Kasbon info always prints (MS6), even 0 for a paid-in-full or UMUM sale, so the customer's
  // running balance is always on the receipt.
  const kasbonAfter = sale.customerBalanceAfter ?? 0;
  const kasbonBefore = kasbonAfter - sale.debtAmount;
  footer.push(...columns('Kasbon', formatInteger(sale.debtAmount), w));
  footer.push(...columns('Kasbon Sebelumnya', formatRupiah(kasbonBefore), w));
  footer.push(...columns('Total Kasbon', formatRupiah(kasbonAfter), w));
  footer.push(rule);
  if (settings.receiptFooter) footer.push(...center(settings.receiptFooter, w));

  // One line is kept free on every page for the "Hal i/n" marker.
  const room = maxLines - 1;
  const pages: { lines: string[]; items: string[][] }[] = [{ lines: [...firstHeader], items: [] }];
  const current = () => pages[pages.length - 1] as (typeof pages)[number];
  const newPage = () => pages.push({ lines: [...nextHeader], items: [] });
  for (const item of sale.items) {
    const block = itemLines(item, w);
    const page = current();
    if (page.items.length >= MAX_ITEMS_PER_PAGE || page.lines.length + block.length > room) {
      newPage();
    }
    current().items.push(block);
    current().lines.push(...block);
  }
  if (current().lines.length + footer.length > room) {
    // The totals do not fit under the last items: move the last item over so the final page is
    // never only a footer.
    const last = current();
    const moved = last.items.length > 1 ? last.items.pop() : undefined;
    if (moved) last.lines.splice(last.lines.length - moved.length, moved.length);
    newPage();
    if (moved) {
      current().items.push(moved);
      current().lines.push(...moved);
    }
  }
  current().lines.push(...footer);

  const total = pages.length;
  return pages.map((page, i) => {
    const lines = total > 1 ? [...page.lines, ...center(`Hal ${i + 1}/${total}`, w)] : page.lines;
    return lines.map((line) => line.trimEnd());
  });
}

/**
 * Payment receipt as fixed-width text lines. MS6: the header reads "PEMBAYARAN KASBON" instead
 * of a nota number (a kasbon payment always settles the customer's whole kasbon, so there is no
 * per-note breakdown to print), and the method can combine cash, QRIS, and transfer, the same
 * as a sale payment.
 */
export function paymentReceiptLines(payment: CustomerPayment, settings: Settings): string[] {
  const w = LINE_CHARS[settings.receiptWidth];
  const rule = '-'.repeat(w);
  const lines: string[] = [];
  lines.push(...center(settings.storeName, w));
  if (settings.storeAddress) lines.push(...center(settings.storeAddress, w));
  if (settings.storePhone) lines.push(...center(settings.storePhone, w));
  lines.push(...center('PEMBAYARAN KASBON', w));
  if (payment.status === 'voided') lines.push(...center('*** DIBATALKAN ***', w));
  lines.push(rule);
  lines.push(...columns('Tanggal', localDateTime(payment.createdAt), w));
  lines.push(...columns('Kasir', payment.userName, w));
  lines.push(...columns('Pelanggan', payment.customerName, w));
  lines.push(rule);
  for (const p of payment.payments) {
    const methodLabel = p.method === 'cash' ? 'Tunai' : p.method === 'qris' ? 'QRIS' : 'Transfer';
    lines.push(...columns(methodLabel, formatInteger(p.amount), w));
  }
  if (payment.changeAmount > 0) {
    lines.push(...columns('Kembali', formatInteger(payment.changeAmount), w));
  }
  lines.push(rule);
  const before = payment.balanceAfter + payment.amount;
  lines.push(...columns('Kasbon Sebelumnya', formatRupiah(before), w));
  lines.push(...columns('Jumlah Bayar', formatRupiah(payment.amount), w));
  lines.push(...columns('Sisa Kasbon', formatRupiah(payment.balanceAfter), w));
  lines.push(rule);
  if (settings.receiptFooter) lines.push(...center(settings.receiptFooter, w));
  return lines.map((line) => line.trimEnd());
}

/** Renders pages of text lines into a PDF; each page is exactly as tall as its content. */
export function renderReceiptPdf(pages: string[][], widthMm: 70 | 80): Promise<Buffer> {
  const pageWidth = widthMm * MM_TO_PT;
  const fontSize = fontSizeFor(widthMm);
  const lineHeight = fontSize * LINE_HEIGHT_FACTOR;
  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: MARGIN_PT,
    info: { Title: 'Nota TOKO PODOMORO', Producer: 'TOKO PODOMORO' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  for (const lines of pages.length > 0 ? pages : [[]]) {
    const pageHeight = 2 * MARGIN_PT + Math.max(1, lines.length) * lineHeight;
    doc.addPage({ size: [pageWidth, pageHeight], margin: MARGIN_PT });
    doc.font('Courier').fontSize(fontSize);
    lines.forEach((line, i) => {
      doc.text(line, MARGIN_PT, MARGIN_PT + i * lineHeight, { lineBreak: false });
    });
  }
  doc.end();
  return done;
}

/** A printable document: a completed/voided sale or a customer payment. */
interface ReceiptDoc {
  number: string;
  receiptCount: number;
  receiptFile: string | null;
  customerName: string | null;
  createdAt: string;
  pages: (settings: Settings) => string[][];
  record: (patch: { receiptCount: number; receiptFile?: string }) => void;
}

export type ReceiptKind = 'sale' | 'payment';

function receiptDoc(ctx: ServiceContext, kind: ReceiptKind, id: string): ReceiptDoc {
  if (kind === 'payment') {
    const payment = loadPayment(ctx.db, id);
    const row = findPaymentById(ctx.db, id);
    return {
      number: payment.number,
      receiptCount: payment.receiptCount,
      receiptFile: row?.receiptFile ?? null,
      customerName: payment.customerName,
      createdAt: payment.createdAt,
      pages: (settings) => [paymentReceiptLines(payment, settings)],
      record: (patch) => updatePayment(ctx.db, id, patch),
    };
  }
  const row = findSaleById(ctx.db, id);
  if (!row || row.status === 'held' || !row.number) {
    throw appErrors.saleNotFound();
  }
  const sale = getSale(ctx, id);
  return {
    number: row.number,
    receiptCount: row.receiptCount,
    receiptFile: row.receiptFile,
    customerName: sale.customerName,
    createdAt: sale.completedAt ?? sale.createdAt,
    pages: (settings) => receiptPages(sale, settings, {}),
    record: (patch) => updateSale(ctx.db, id, patch),
  };
}

function receiptFileDate(iso: string): string {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

function sanitizeReceiptName(value: string | null): string {
  const cleaned = (value ?? '').replace(/[^A-Za-z0-9]/g, '');
  return cleaned || 'UMUM';
}

/** Builds the next receipt and its file name (JENIS-DDMMYY-NomorNota-NamaCustomer). */
async function nextReceipt(ctx: ServiceContext, kind: ReceiptKind, id: string) {
  const doc = receiptDoc(ctx, kind, id);
  const settings = getSettings(ctx.db);
  const pdf = await renderReceiptPdf(doc.pages(settings), settings.receiptWidth === '80' ? 80 : 70);
  // The type keeps a sale and a kasbon payment of the same day and number apart.
  const parts = doc.number.split('-');
  const typePart = parts[0] ?? '';
  const numberPart = parts.at(-1) ?? doc.number;
  const fileName = `${typePart}-${receiptFileDate(doc.createdAt)}-${numberPart}-${sanitizeReceiptName(doc.customerName)}.pdf`;
  return { doc, settings, pdf, fileName };
}

/**
 * Saves the receipt PDF to the receipt folder. Reprinting writes the same name again: MS3 keeps
 * no copy marking, so a reprint is the same document.
 */
export async function saveReceipt(
  ctx: ServiceContext,
  kind: ReceiptKind,
  id: string,
): Promise<ReceiptSavedResponse> {
  const { doc, settings, pdf, fileName } = await nextReceipt(ctx, kind, id);
  const folder = settings.receiptFolder;
  const file = path.join(folder, fileName);
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(file, pdf);
  } catch {
    throw appErrors.receiptSaveFailed(folder);
  }
  doc.record({ receiptCount: doc.receiptCount + 1, receiptFile: file });
  return { fileName, folder };
}

/** Receipt PDF for a browser download; counted like a saved one. */
export async function downloadReceipt(
  ctx: ServiceContext,
  kind: ReceiptKind,
  id: string,
): Promise<{ fileName: string; pdf: Buffer }> {
  const { doc, pdf, fileName } = await nextReceipt(ctx, kind, id);
  doc.record({ receiptCount: doc.receiptCount + 1 });
  return { fileName, pdf };
}

/** "Buka": opens the last saved receipt in the default PDF viewer. */
export function openReceipt(ctx: ServiceContext, kind: ReceiptKind, id: string): void {
  const doc = receiptDoc(ctx, kind, id);
  if (!doc.receiptFile || !fs.existsSync(doc.receiptFile)) {
    throw appErrors.receiptNotSaved();
  }
  ctx.openPath(doc.receiptFile);
}

/** Downloads a held sale as a DRAFT receipt PDF (not recorded, no stock/omzet effect). */
export async function downloadHeldDraft(
  ctx: ServiceContext,
  id: string,
): Promise<{ fileName: string; pdf: Buffer }> {
  const sale = getSale(ctx, id);
  if (sale.status !== 'held') {
    throw appErrors.saleNotFound();
  }
  const settings = getSettings(ctx.db);
  const pdf = await renderReceiptPdf(
    receiptPages(sale, settings, { draft: true }),
    settings.receiptWidth === '80' ? 80 : 70,
  );
  // DRAFT-DDMMYY-NomorNota-NamaCustomer; a held sale may have no nota number yet, so fall back to the id.
  const numberPart = sale.number?.split('-').at(-1) ?? sale.id.slice(0, 8);
  const fileName = `DRAFT-${receiptFileDate(sale.createdAt)}-${numberPart}-${sanitizeReceiptName(sale.customerName)}.pdf`;
  return { fileName, pdf };
}

/** "Buka folder": opens the receipt folder, creating it first if needed. */
export function openReceiptFolder(ctx: ServiceContext): void {
  const folder = getSettings(ctx.db).receiptFolder;
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch {
    throw appErrors.receiptSaveFailed(folder);
  }
  ctx.openPath(folder);
}
