import type { Product } from '@toko-podomoro/shared';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createHarness,
  createProductAs,
  type Harness,
  setupOwner,
  withSession,
} from '../testing/harness';

let h: Harness;
let ownerToken: string;
let indomie: Product;
let gula: Product;

async function buildFile(rows: (string | number)[][]): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Penjualan');
  sheet.addRow(['Customer', 'Nama Barang', 'Qty', 'Satuan', 'Harga Satuan']);
  for (const row of rows) sheet.addRow(row);
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer).toString('base64');
}

const preview = (contentBase64: string, fileName = 'nota.xlsx') =>
  h.app.inject({
    method: 'POST',
    url: '/api/sales/import-preview',
    headers: withSession(ownerToken),
    payload: { fileName, contentBase64 },
  });

beforeEach(async () => {
  h = await createHarness();
  ({ token: ownerToken } = await setupOwner(h));
  indomie = await createProductAs(h, ownerToken, {
    code: 'IDM',
    name: 'Indomie Goreng',
    category: 'Sembako',
    type: 'unit',
    baseUnit: 'pcs',
    costPrice: 2900,
    units: [
      { name: 'pcs', isi: 1, sellPrice: 3500, isBase: true },
      { name: 'dus', isi: 40, sellPrice: 130000, isBase: false },
    ],
    initialStock: 100,
  });
  gula = await createProductAs(h, ownerToken, {
    code: 'GULA',
    name: 'Gula Pasir',
    category: 'Sembako',
    type: 'bulk',
    baseUnit: 'gram',
    costPrice: 15000,
    units: [{ name: 'kg', isi: 1000, sellPrice: 17500, isBase: true }],
    initialStock: 10000,
  });
  await h.app.inject({
    method: 'POST',
    url: '/api/customers',
    headers: withSession(ownerToken),
    payload: { name: 'Bima' },
  });
});

afterEach(async () => {
  await h.close();
});

describe('POST /api/sales/import-template', () => {
  it('requires a session', async () => {
    const res = await h.app.inject({ method: 'POST', url: '/api/sales/import-template' });
    expect(res.statusCode).toBe(401);
  });

  it('returns an xlsx template with the expected header', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/sales/import-template',
      headers: withSession(ownerToken),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('Template-Impor-Nota.xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    const sheet = workbook.worksheets.find((ws) => ws.name === 'Penjualan');
    expect(sheet?.getRow(1).values).toEqual([
      undefined,
      'Customer',
      'Nama Barang',
      'Qty',
      'Satuan',
      'Harga Satuan',
    ]);
  });
});

describe('POST /api/sales/import-preview', () => {
  it('requires a session', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/sales/import-preview',
      payload: { fileName: 'nota.xlsx', contentBase64: 'x' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('matches products and units, filling the default sell price and resolving the customer', async () => {
    const content = await buildFile([
      ['Bima', 'Indomie Goreng', 10, 'pcs', ''],
      ['Bima', 'Gula Pasir', 2, 'kg', 17500],
    ]);
    const res = await preview(content);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(2);
    expect(body.valid).toBe(2);
    expect(body.invalid).toBe(0);
    expect(body.customerName).toBe('Bima');
    expect(body.customerFound).toBe(true);
    expect(body.customerId).toBeTruthy();
    expect(body.rows[0]).toMatchObject({
      productId: indomie.id,
      unitName: 'pcs',
      qtyBase: 10,
      unitPrice: 3500,
      errors: [],
    });
    expect(body.rows[1]).toMatchObject({
      productId: gula.id,
      unitName: 'kg',
      qtyBase: 2000,
      unitPrice: 17500,
      errors: [],
    });
  });

  it('treats a blank customer as UMUM', async () => {
    const content = await buildFile([['', 'Indomie Goreng', 1, 'pcs', '']]);
    const res = await preview(content);
    const body = res.json();
    expect(body.customerName).toBeNull();
    expect(body.customerId).toBeNull();
    expect(body.customerFound).toBe(true);
  });

  it('flags a customer not found in the database', async () => {
    const content = await buildFile([['Tidak Ada', 'Indomie Goreng', 1, 'pcs', '']]);
    const res = await preview(content);
    const body = res.json();
    expect(body.customerName).toBe('Tidak Ada');
    expect(body.customerFound).toBe(false);
  });

  it('flags an unmatched product, an unmatched unit, and a non-positive qty', async () => {
    const content = await buildFile([
      ['Bima', 'Barang Gaib', 1, 'pcs', ''],
      ['Bima', 'Indomie Goreng', 1, 'slop', ''],
      ['Bima', 'Indomie Goreng', 0, 'pcs', ''],
    ]);
    const res = await preview(content);
    const body = res.json();
    expect(body.valid).toBe(0);
    expect(body.invalid).toBe(3);
    expect(body.rows[0].errors).toContain('Barang tidak ditemukan.');
    expect(body.rows[1].errors).toContain('Satuan "slop" tidak ditemukan untuk barang ini.');
    expect(body.rows[2].errors).toContain('Qty harus bilangan bulat lebih dari 0.');
  });

  it('flags a unit price below the unit cost', async () => {
    const content = await buildFile([['Bima', 'Indomie Goreng', 1, 'pcs', 2000]]);
    const res = await preview(content);
    const body = res.json();
    expect(body.invalid).toBe(1);
    expect(body.rows[0].errors).toContain('Harga satuan di bawah harga modal.');
  });

  it('rejects a file missing the expected columns', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Penjualan');
    sheet.addRow(['Nama', 'Jumlah']);
    sheet.addRow(['Indomie Goreng', 1]);
    const content = Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
    const res = await preview(content);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SALE_IMPORT_FILE_INVALID');
  });

  it('rejects a non-xlsx file name', async () => {
    const res = await preview(Buffer.from('a,b').toString('base64'), 'nota.csv');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SALE_IMPORT_FILE_INVALID');
  });

  it('rejects a file with no data rows', async () => {
    const content = await buildFile([]);
    const res = await preview(content);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('SALE_IMPORT_FILE_INVALID');
  });
});
