import { localDate, type Product, type ProductsExportQuery } from '@toko-podomoro/shared';
import type { ServiceContext } from './context';
import { listProductsForExport } from './product-service';
import type { Column, ReportDocument } from './report-documents';
import { localDateTime, renderReportPdf } from './report-export';

// Daftar Barang as a printable PDF (MS7). Reuses the generic report PDF renderer.

const UNIT_COLUMNS = 5;

/** `NAMA (faktor)` for a unit level the product has, else `-` (docs/design.md 6.5). */
function unitCell(product: Product, index: number): string {
  const unit = product.units[index];
  return unit ? `${unit.name} (${unit.factor})` : '-';
}

function buildDocument(products: Product[], printedAt: string): ReportDocument {
  const columns: Column[] = [
    { label: 'No', kind: 'int', width: 0.6 },
    { label: 'Nama Barang', kind: 'text', width: 3 },
    { label: 'Kategori', kind: 'text', width: 1.6 },
    ...Array.from({ length: UNIT_COLUMNS }, (_, i) => ({
      label: `Satuan ${i + 1}`,
      kind: 'text' as const,
      width: 1.3,
    })),
  ];
  const rows = products.map((p, i) => [
    i + 1,
    p.name,
    p.categoryName,
    ...Array.from({ length: UNIT_COLUMNS }, (_, idx) => unitCell(p, idx)),
  ]);
  return {
    title: 'Daftar Barang',
    meta: [`Dicetak ${printedAt}`, `${products.length} barang`],
    summary: [],
    sections: [{ title: 'Daftar Barang', columns, rows }],
    landscape: true,
  };
}

export async function exportProductsPdf(
  ctx: ServiceContext,
  query: ProductsExportQuery,
): Promise<{ fileName: string; contentType: string; body: Buffer }> {
  const products = listProductsForExport(ctx, query);
  const document = buildDocument(products, localDateTime(ctx.now()));
  return {
    fileName: `Daftar-Barang-${localDate(ctx.now())}.pdf`,
    contentType: 'application/pdf',
    body: await renderReportPdf(document),
  };
}
