import { z } from 'zod';

// Impor Nota (MS8): one Excel file fills the Kasir cart with a customer and its cart lines.
// Rules: docs/design.md 6.1.5.

export const SALE_IMPORT_COLUMNS = [
  'customer',
  'namaBarang',
  'qty',
  'satuan',
  'hargaSatuan',
] as const;
export type SaleImportColumn = (typeof SALE_IMPORT_COLUMNS)[number];

export const MAX_SALE_IMPORT_ROWS = 500;
/** Uploaded file size limit (bytes, before base64). */
export const MAX_SALE_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

/** The uploaded file, base64-encoded. */
export const saleImportRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil((MAX_SALE_IMPORT_FILE_BYTES * 4) / 3) + 4),
});
export type SaleImportRequest = z.infer<typeof saleImportRequestSchema>;

/** One row of the file, matched against products and units, or carrying its errors. */
export const saleImportRowSchema = z.object({
  /** Row number in the file (the header is row 1). */
  row: z.number().int(),
  /** Cell text as read from the file, by column. */
  values: z.object({
    customer: z.string(),
    namaBarang: z.string(),
    qty: z.string(),
    satuan: z.string(),
    hargaSatuan: z.string(),
  }),
  productId: z.string().nullable(),
  productName: z.string().nullable(),
  unitId: z.string().nullable(),
  unitName: z.string().nullable(),
  /** Base units in one of the matched unit; null when no unit matched. */
  unitFactor: z.number().int().nullable(),
  /** Cost for one of the matched unit; null when no unit matched. */
  unitCostPrice: z.number().int().nullable(),
  /** Default sell price for one of the matched unit; null when no unit matched. */
  unitSellPrice: z.number().int().nullable(),
  /** Quantity in the product's stock unit; set only when the row has no errors. */
  qtyBase: z.number().int().nullable(),
  /** Price for one of the matched unit; set only when the row has no errors. */
  unitPrice: z.number().int().nullable(),
  /** Indonesian messages; empty when the row is valid. */
  errors: z.array(z.string()),
});
export type SaleImportRow = z.infer<typeof saleImportRowSchema>;

/** The parts of a matched row's unit the client needs to re-validate an edited qty / price. */
export interface SaleImportLineUnit {
  unitId: string | null;
  unitFactor: number | null;
  unitCostPrice: number | null;
  unitSellPrice: number | null;
}

export interface SaleImportLineResult {
  /** Quantity in the product's stock unit; null when the line has errors. */
  qtyBase: number | null;
  /** Price for one of the unit; null when the line has errors. */
  unitPrice: number | null;
  errors: string[];
}

/**
 * Validates one row's quantity and price text against its already-matched unit (name and
 * `satuan` matching needs the database, so it happens server-side: when `unitId` is null the
 * caller must add its own "not found" message; this never does). Used both to build the preview
 * and, in the Kasir dialog, to re-check a row after the cashier edits qty or harga.
 */
export function validateSaleImportLine(
  { unitId, unitFactor, unitCostPrice, unitSellPrice }: SaleImportLineUnit,
  qtyText: string,
  hargaText: string,
): SaleImportLineResult {
  const errors: string[] = [];

  const qtyNum = Number(qtyText.trim());
  const qtyValid = qtyText.trim() !== '' && Number.isInteger(qtyNum) && qtyNum > 0;
  if (!qtyValid) errors.push('Qty harus bilangan bulat lebih dari 0.');

  let unitPrice: number | null = null;
  if (unitId) {
    const hargaTrimmed = hargaText.trim();
    if (hargaTrimmed === '') {
      unitPrice = unitSellPrice;
    } else {
      const priceNum = Number(hargaTrimmed);
      if (!Number.isInteger(priceNum) || priceNum < 0) {
        errors.push('Harga satuan harus bilangan bulat, 0 atau lebih.');
      } else if (unitCostPrice !== null && priceNum < unitCostPrice) {
        errors.push('Harga satuan di bawah harga modal.');
      } else {
        unitPrice = priceNum;
      }
    }
  }

  const ok = errors.length === 0 && unitId !== null;
  return {
    qtyBase: ok && unitFactor !== null ? qtyNum * unitFactor : null,
    unitPrice: ok ? unitPrice : null,
    errors,
  };
}

export const saleImportPreviewResponseSchema = z.object({
  rows: z.array(saleImportRowSchema),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
  /** The file's Customer column (first non-empty value); null means UMUM. */
  customerName: z.string().nullable(),
  /** Matched customer id; null when `customerName` is null or no active customer matches it. */
  customerId: z.string().nullable(),
  /** False when `customerName` is set but no active customer matches it. */
  customerFound: z.boolean(),
});
export type SaleImportPreviewResponse = z.infer<typeof saleImportPreviewResponseSchema>;
