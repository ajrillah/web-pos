import { SALE_IMPORT_COLUMNS, type SaleImportColumn } from '@toko-podomoro/shared';
import ExcelJS from 'exceljs';
import { AppError } from '../errors';

// Reads Impor Nota (MS8) .xlsx files into cell text and builds the .xlsx template.

export const saleImportFileInvalid = (message: string) =>
  new AppError(400, 'SALE_IMPORT_FILE_INVALID', message);

export interface FileRow {
  row: number;
  cells: string[];
}

export interface ImportTable {
  header: string[];
  rows: FileRow[];
}

/** Cell value as text: numbers in plain digits (no thousands separators), formulas by result. */
function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString();
  if ('richText' in value) return value.richText.map((part) => part.text).join('');
  if ('formula' in value || 'sharedFormula' in value) {
    return cellText((value as { result?: ExcelJS.CellValue }).result ?? null);
  }
  if ('text' in value) return String(value.text);
  return '';
}

async function readXlsx(buffer: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw saleImportFileInvalid('File Excel tidak dapat dibaca. Simpan ulang sebagai .xlsx.');
  }
  const sheet =
    workbook.worksheets.find((ws) => ws.name.trim().toLowerCase() === 'penjualan') ??
    workbook.worksheets[0];
  if (!sheet) return [];
  const lines: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cells[col - 1] = cellText(cell.value);
    });
    lines[rowNumber - 1] = Array.from(cells, (c) => c ?? '');
  });
  return Array.from(lines, (l) => l ?? []);
}

/** Header (row 1) and the non-empty rows below it. */
export async function readSaleImportFile(buffer: Buffer): Promise<ImportTable> {
  const lines = await readXlsx(buffer);
  const [header = [], ...rest] = lines;
  const rows = rest
    .map((cells, i) => ({ row: i + 2, cells: cells.map((c) => c.trim()) }))
    .filter((r) => r.cells.some((c) => c !== ''));
  return { header: header.map((h) => h.trim().toLowerCase()), rows };
}

/** Header label shown in the template and matched (ignoring case and spacing) when reading. */
export const SALE_IMPORT_COLUMN_LABELS: Record<SaleImportColumn, string> = {
  customer: 'Customer',
  namaBarang: 'Nama Barang',
  qty: 'Qty',
  satuan: 'Satuan',
  hargaSatuan: 'Harga Satuan',
};

const normalizeHeader = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Column position of each key in `header`; throws listing any label it could not find. */
export function saleImportColumnIndexes(header: string[]): Record<SaleImportColumn, number> {
  const result = {} as Record<SaleImportColumn, number>;
  const missing: string[] = [];
  for (const key of SALE_IMPORT_COLUMNS) {
    const label = SALE_IMPORT_COLUMN_LABELS[key];
    const index = header.findIndex((h) => normalizeHeader(h) === normalizeHeader(label));
    if (index === -1) missing.push(label);
    else result[key] = index;
  }
  if (missing.length > 0) {
    throw saleImportFileInvalid(`Kolom tidak ditemukan: ${missing.join(', ')}.`);
  }
  return result;
}

// --- Template ---

interface ColumnNote {
  note: string;
  width: number;
}

const COLUMN_NOTES: Record<SaleImportColumn, ColumnNote> = {
  customer: {
    note: 'Nama pelanggan yang sudah ada di Pelanggan. Kosongkan untuk UMUM.',
    width: 22,
  },
  namaBarang: {
    note: 'Nama barang, harus sama persis dengan nama di Barang (huruf besar/kecil diabaikan).',
    width: 28,
  },
  qty: { note: 'Jumlah barang (bilangan bulat, lebih dari 0).', width: 10 },
  satuan: { note: 'Satuan jual barang, mis. pcs, dus, kg.', width: 14 },
  hargaSatuan: {
    note: 'Harga per satuan (Rupiah). Kosongkan untuk pakai harga jual saat ini.',
    width: 16,
  },
};

const EXAMPLES: (string | number)[][] = [
  ['BIMA', 'Indomie Goreng', 10, 'pcs', 3500],
  ['BIMA', 'Sampoerna Mild', 2, 'bungkus', ''],
  ['', 'Gula Pasir', 2, 'kg', ''],
];

/** Template: sheet "Penjualan" (header with notes, ready to fill) and "Petunjuk" (notes, examples). */
export async function buildSaleImportTemplate(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TOKO PODOMORO';

  const sheet = workbook.addWorksheet('Penjualan', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = SALE_IMPORT_COLUMNS.map((key) => ({
    header: SALE_IMPORT_COLUMN_LABELS[key],
    key,
    width: COLUMN_NOTES[key].width,
  }));
  const header = sheet.getRow(1);
  header.font = { bold: true };
  SALE_IMPORT_COLUMNS.forEach((key, i) => {
    header.getCell(i + 1).note = COLUMN_NOTES[key].note;
  });

  const help = workbook.addWorksheet('Petunjuk');
  help.columns = [{ width: 16 }, { width: 90 }];
  help.addRow(['Impor Nota TOKO PODOMORO']).font = { bold: true, size: 14 };
  help.addRow([
    'Isi sheet "Penjualan" mulai baris 2, satu barang per baris. Semua baris di satu file adalah satu nota untuk satu pelanggan.',
  ]);
  help.addRow([]);
  help.addRow(['Kolom', 'Keterangan']).font = { bold: true };
  for (const key of SALE_IMPORT_COLUMNS) {
    help.addRow([SALE_IMPORT_COLUMN_LABELS[key], COLUMN_NOTES[key].note]);
  }
  help.addRow([]);
  help.addRow(['Contoh baris (salin ke sheet "Penjualan" bila perlu)']).font = { bold: true };
  help.addRow(SALE_IMPORT_COLUMNS.map((key) => SALE_IMPORT_COLUMN_LABELS[key])).font = {
    bold: true,
  };
  for (const example of EXAMPLES) help.addRow(example);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
