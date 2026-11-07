import {
  MAX_SALE_IMPORT_FILE_BYTES,
  MAX_SALE_IMPORT_ROWS,
  type SaleImportColumn,
  type SaleImportPreviewResponse,
  type SaleImportRequest,
  type SaleImportRow,
  validateSaleImportLine,
} from '@toko-podomoro/shared';
import type { ServiceContext } from './context';
import { findActiveCustomerByExactName } from './customer-service';
import { findActiveProductByExactName } from './product-service';
import {
  type ImportTable,
  readSaleImportFile,
  saleImportColumnIndexes,
  saleImportFileInvalid,
} from './sale-import-file';

// Impor Nota (MS8): reads a cashier's cart and customer from an Excel file. Rules: docs/design.md 6.1.5.

function decodeFile(input: SaleImportRequest): Buffer {
  const ext = input.fileName.toLowerCase().split('.').pop();
  if (ext !== 'xlsx') {
    throw saleImportFileInvalid('Format file tidak didukung. Gunakan file .xlsx.');
  }
  let buffer: Buffer;
  try {
    buffer = Buffer.from(input.contentBase64, 'base64');
  } catch {
    throw saleImportFileInvalid('File tidak dapat dibaca.');
  }
  if (buffer.length === 0 || buffer.length > MAX_SALE_IMPORT_FILE_BYTES) {
    throw saleImportFileInvalid('Ukuran file paling besar 5 MB.');
  }
  return buffer;
}

function checkRowCount(table: ImportTable): void {
  if (table.rows.length === 0) {
    throw saleImportFileInvalid('File tidak berisi baris barang.');
  }
  if (table.rows.length > MAX_SALE_IMPORT_ROWS) {
    throw saleImportFileInvalid(`File paling banyak ${MAX_SALE_IMPORT_ROWS} baris.`);
  }
}

function buildRow(
  ctx: ServiceContext,
  row: number,
  cells: string[],
  indexes: Record<SaleImportColumn, number>,
): SaleImportRow {
  const cell = (key: SaleImportColumn) => (cells[indexes[key]] ?? '').trim();
  const values = {
    customer: cell('customer'),
    namaBarang: cell('namaBarang'),
    qty: cell('qty'),
    satuan: cell('satuan'),
    hargaSatuan: cell('hargaSatuan'),
  };
  const errors: string[] = [];

  const product = values.namaBarang
    ? findActiveProductByExactName(ctx, values.namaBarang)
    : undefined;
  if (!values.namaBarang) errors.push('Nama barang wajib diisi.');
  else if (!product) errors.push('Barang tidak ditemukan.');

  const unit =
    product && values.satuan
      ? product.units.find((u) => u.active && u.name.toLowerCase() === values.satuan.toLowerCase())
      : undefined;
  if (product && !values.satuan) errors.push('Satuan wajib diisi.');
  else if (product && values.satuan && !unit) {
    errors.push(`Satuan "${values.satuan}" tidak ditemukan untuk barang ini.`);
  }

  const result = validateSaleImportLine(
    {
      unitId: unit?.id ?? null,
      unitFactor: unit?.factor ?? null,
      unitCostPrice: unit?.costPrice ?? null,
      unitSellPrice: unit?.sellPrice ?? null,
    },
    values.qty,
    values.hargaSatuan,
  );

  return {
    row,
    values,
    productId: product?.id ?? null,
    productName: product?.name ?? null,
    unitId: unit?.id ?? null,
    unitName: unit?.name ?? null,
    unitFactor: unit?.factor ?? null,
    unitCostPrice: unit?.costPrice ?? null,
    unitSellPrice: unit?.sellPrice ?? null,
    qtyBase: result.qtyBase,
    unitPrice: result.unitPrice,
    errors: [...errors, ...result.errors],
  };
}

export async function previewSaleImport(
  ctx: ServiceContext,
  input: SaleImportRequest,
): Promise<SaleImportPreviewResponse> {
  const buffer = decodeFile(input);
  const table = await readSaleImportFile(buffer);
  checkRowCount(table);
  const indexes = saleImportColumnIndexes(table.header);

  const rows = table.rows.map(({ row, cells }) => buildRow(ctx, row, cells, indexes));

  const customerNames = [...new Set(rows.map((r) => r.values.customer).filter((c) => c !== ''))];
  const customerName = customerNames[0] ?? null;
  let customerId: string | null = null;
  let customerFound = true;
  if (customerName) {
    const customer = findActiveCustomerByExactName(ctx.db, customerName);
    customerId = customer?.id ?? null;
    customerFound = customer !== undefined;
  }

  const valid = rows.filter((r) => r.errors.length === 0).length;
  return {
    rows,
    total: rows.length,
    valid,
    invalid: rows.length - valid,
    customerName,
    customerId,
    customerFound,
  };
}
