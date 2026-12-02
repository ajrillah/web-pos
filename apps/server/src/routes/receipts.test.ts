import fs from 'node:fs';
import path from 'node:path';
import type { Product, Sale, Settings } from '@toko-podomoro/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeSetting } from '../repositories/settings-repository';
import { receiptLines, receiptPages } from '../services/receipt-service';
import {
  createHarness,
  createProductAs,
  type Harness,
  setupOwner,
  withSession,
} from '../testing/harness';

beforeAll(() => {
  vi.stubEnv('TZ', 'Asia/Jakarta');
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const settings: Settings = {
  storeName: 'TOKO PODOMORO',
  storeAddress: 'Jl. Melati 5, Sleman',
  storePhone: '0812-3456-789',
  receiptFooter: 'Terima kasih',
  rounding: '100',
  receiptWidth: '70',
  receiptFolder: '/tmp/nota',
  autoLockMinutes: 5,
};

const sale: Sale = {
  id: 's1',
  number: 'TRX-20261022-0007',
  status: 'completed',
  cashierId: 'u1',
  cashierName: 'Rina',
  subtotal: 32850,
  roundingAmount: 50,
  total: 32900,
  paidTotal: 50000,
  changeAmount: 17100,
  debtAmount: 0,
  itemCount: 2,
  customerId: null,
  customerName: null,
  customerBalanceAfter: null,
  receiptCount: 0,
  completedAt: '2026-10-22T07:05:00.000Z',
  voidedAt: null,
  createdAt: '2026-10-22T07:05:00.000Z',
  items: [
    {
      id: 'i1',
      productId: 'p1',
      unitId: 'u1',
      productCode: 'GULA',
      productName: 'Gula Pasir',
      unitName: 'kg',
      qtyBase: 1500,
      unitFactor: 1000,
      unitPrice: 17500,
      subtotal: 26250,
    },
    {
      id: 'i2',
      productId: 'p2',
      unitId: 'u2',
      productCode: 'SAM',
      productName: 'Sampoerna Mild Filter 16 Batang Edisi Spesial',
      unitName: 'batang',
      qtyBase: 3,
      unitFactor: 1,
      unitPrice: 2200,
      subtotal: 6600,
    },
  ],
  payments: [{ method: 'cash', amount: 50000 }],
};

describe('receiptLines', () => {
  it('lays out a 70 mm receipt in 37 columns', () => {
    expect(receiptLines(sale, settings, {})).toEqual([
      '            TOKO PODOMORO',
      '        Jl. Melati 5, Sleman',
      '            0812-3456-789',
      '-------------------------------------',
      'No                  TRX-20261022-0007',
      'Tanggal              22/10/2026 14:05',
      'Kasir                            Rina',
      '-------------------------------------',
      'Gula Pasir',
      '  1,5 kg x 17.500              26.250',
      'Sampoerna Mild Filter 16 Batang Edisi',
      'Spesial',
      '  3 batang x 2.200              6.600',
      '-------------------------------------',
      'Total Item: 2',
      'Pembulatan                         50',
      'TOTAL                       Rp 32.900',
      'Tunai                          50.000',
      'Kembali                        17.100',
      'Kasbon                              0',
      'Kasbon Sebelumnya                Rp 0',
      'Total Kasbon                     Rp 0',
      '-------------------------------------',
      '            Terima kasih',
    ]);
  });

  it('prints a line note in parentheses after the product name', () => {
    const noted = {
      ...sale,
      items: [{ ...(sale.items[0] as (typeof sale.items)[0]), note: 'ACEH' }],
      itemCount: 1,
    };
    expect(receiptLines(noted, settings, {})).toContain('Gula Pasir (ACEH)');
  });

  it('marks a held draft', () => {
    const lines = receiptLines({ ...sale, number: null, status: 'held' }, settings, {
      draft: true,
    });
    expect(lines).toContain('            *** DRAFT ***');
    // A held sale has no number yet.
    expect(lines).toContain(`No${'-'.padStart(35)}`);
  });

  it('marks voided sales', () => {
    const lines = receiptLines({ ...sale, status: 'voided' }, settings, {});
    expect(lines).toContain('         *** DIBATALKAN ***');
  });

  it('uses 42 columns on 80 mm paper', () => {
    const lines = receiptLines(sale, { ...settings, receiptWidth: '80' }, {});
    expect(Math.max(...lines.map((l) => l.length))).toBe(42);
  });
});

describe('receiptPages', () => {
  const item = (n: number, name = `Barang ${n}`) => ({
    ...(sale.items[1] as (typeof sale.items)[0]),
    id: `i${n}`,
    productName: name,
  });
  const many = (count: number, name?: string): Sale => ({
    ...sale,
    items: Array.from({ length: count }, (_, i) => item(i + 1, name)),
    itemCount: count,
  });
  const itemsOn = (page: string[]) => page.filter((l) => l.startsWith('Barang ')).length;

  it('keeps a small nota on one page without a page marker', () => {
    const pages = receiptPages(sale, settings, {});
    expect(pages).toHaveLength(1);
    expect(pages.flat().some((l) => l.startsWith('Hal '))).toBe(false);
  });

  it('splits more than 30 items into pages of at most 30', () => {
    const pages = receiptPages(many(65), settings, {});
    expect(pages.length).toBeGreaterThanOrEqual(3);
    for (const page of pages) expect(itemsOn(page)).toBeLessThanOrEqual(30);
    expect(pages.reduce((n, page) => n + itemsOn(page), 0)).toBe(65);
    pages.forEach((page, i) => {
      expect(page.at(-1)?.trim()).toBe(`Hal ${i + 1}/${pages.length}`);
    });
  });

  it('prints totals, payments and footer once, on the last page only', () => {
    const pages = receiptPages(many(65), settings, {});
    const count = (text: string) => pages.flat().filter((l) => l.startsWith(text)).length;
    expect(count('TOTAL')).toBe(1);
    expect(count('Total Item: 65')).toBe(1);
    expect(pages.at(-1)?.some((l) => l.startsWith('TOTAL'))).toBe(true);
    expect(pages[0]?.some((l) => l.includes('Jl. Melati 5'))).toBe(true);
    // Later pages repeat the store name and the nota number, not the address.
    expect(pages[1]?.some((l) => l.includes('TOKO PODOMORO'))).toBe(true);
    expect(pages[1]?.some((l) => l.includes('TRX-20261022-0007'))).toBe(true);
    expect(pages[1]?.some((l) => l.includes('Jl. Melati 5'))).toBe(false);
  });

  it('repeats the DRAFT banner on every page', () => {
    const pages = receiptPages(many(40), settings, { draft: true });
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page.some((l) => l.includes('*** DRAFT ***'))).toBe(true);
  });

  it('closes a page early when long names would pass 29 cm', () => {
    const longName = 'Nama Barang Yang Sangat Panjang Sekali Sampai Tiga Baris Lebih Banyak Lagi';
    const pages = receiptPages(many(30, longName), settings, {});
    expect(pages.length).toBeGreaterThan(1);
    // 70 mm paper: 29 cm holds 78 lines, 1 of them the page marker.
    for (const page of pages) expect(page.length).toBeLessThanOrEqual(78);
    expect(pages.flat().filter((l) => l.startsWith('TOTAL'))).toHaveLength(1);
  });

  it('never ends on a footer-only page', () => {
    // 27 two-line items fill the page so the totals have to move over.
    for (let n = 25; n <= 30; n++) {
      const pages = receiptPages(many(n), settings, {});
      const last = pages.at(-1) ?? [];
      expect(itemsOn(last)).toBeGreaterThan(0);
    }
  });
});

describe('receipt endpoints', () => {
  let h: Harness;
  let ownerToken: string;
  let saleId: string;
  let product: Product;

  beforeEach(async () => {
    h = await createHarness();
    ({ token: ownerToken } = await setupOwner(h));
    product = await createProductAs(h, ownerToken, {
      code: 'IDM',
      name: 'Indomie Goreng',
      category: 'Sembako',
      type: 'unit',
      baseUnit: 'pcs',
      costPrice: 2900,
      units: [{ name: 'pcs', isi: 1, sellPrice: 3500, isBase: true }],
    });
    const res = await api('POST', '/api/sales', {
      id: crypto.randomUUID(),
      lines: [{ productId: product.id, unitId: product.units[0]?.id, qtyBase: 2 }],
      cash: 10000,
      qris: 0,
      expectedTotal: 7000,
    });
    ({ id: saleId } = res.json().sale);
  });

  afterEach(async () => {
    await h.close();
  });

  const api = (method: 'GET' | 'POST', url: string, payload?: object) =>
    h.app.inject({
      method,
      url,
      headers: withSession(ownerToken),
      ...(payload ? { payload } : {}),
    });

  it('saves the original, then copies, to the receipt folder', async () => {
    // The folder does not exist yet: the first save creates it.
    expect(fs.existsSync(h.receiptDir)).toBe(false);
    const first = await api('POST', `/api/sales/${saleId}/receipt`);
    expect(first.json()).toEqual({ fileName: `TRX-221026-0001-UMUM.pdf`, folder: h.receiptDir });
    const file = path.join(h.receiptDir, `TRX-221026-0001-UMUM.pdf`);
    expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe('%PDF-');

    // A reprint writes the same file again: MS3 keeps no copy marking.
    const second = await api('POST', `/api/sales/${saleId}/receipt`);
    expect(second.json()).toMatchObject({ fileName: `TRX-221026-0001-UMUM.pdf` });
    expect(fs.existsSync(path.join(h.receiptDir, `TRX-221026-0001-UMUM.pdf`))).toBe(true);
    expect((await api('GET', `/api/sales/${saleId}`)).json().sale.receiptCount).toBe(2);
  });

  it('names the file after the type, date, number, and sanitized customer', async () => {
    const { customer } = (
      await api('POST', '/api/customers', { name: 'Bu Tini Rahayu', phone: '0812' })
    ).json();
    const res = await api('POST', '/api/sales', {
      id: crypto.randomUUID(),
      lines: [{ productId: product.id, unitId: product.units[0]?.id, qtyBase: 2 }],
      cash: 7000,
      qris: 0,
      expectedTotal: 7000,
      customerId: customer.id,
    });
    const saved = await api('POST', `/api/sales/${res.json().sale.id}/receipt`);
    expect(saved.json().fileName).toBe('TRX-221026-0002-BUTINIRAHAYU.pdf');
  });

  it('opens the saved receipt and the folder with the OS', async () => {
    const before = await api('POST', `/api/sales/${saleId}/receipt/open`);
    expect(before.statusCode).toBe(404);
    expect(before.json().error.code).toBe('RECEIPT_NOT_SAVED');

    await api('POST', `/api/sales/${saleId}/receipt`);
    expect((await api('POST', `/api/sales/${saleId}/receipt/open`)).statusCode).toBe(204);
    expect((await api('POST', '/api/receipts/open-folder')).statusCode).toBe(204);
    expect(h.opened).toEqual([path.join(h.receiptDir, `TRX-221026-0001-UMUM.pdf`), h.receiptDir]);
  });

  it('downloads a PDF; after a saved receipt it is a copy', async () => {
    await api('POST', `/api/sales/${saleId}/receipt`);
    const res = await api('GET', `/api/sales/${saleId}/receipt.pdf`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="TRX-221026-0001-UMUM.pdf"`,
    );
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('reports a receipt folder that cannot be written', async () => {
    const blocker = path.join(h.receiptDir, '..', 'not-a-folder');
    fs.writeFileSync(blocker, 'x');
    writeSetting(h.handle.db, 'receipt_folder', blocker);
    const res = await api('POST', `/api/sales/${saleId}/receipt`);
    expect(res.statusCode).toBe(500);
    expect(res.json().error.code).toBe('RECEIPT_SAVE_FAILED');
  });

  it('returns 404 for unknown sales', async () => {
    expect((await api('POST', '/api/sales/nope/receipt')).statusCode).toBe(404);
  });
});
