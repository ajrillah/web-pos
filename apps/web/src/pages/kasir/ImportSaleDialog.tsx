import {
  type Customer,
  formatInteger,
  formatRupiah,
  MAX_SALE_IMPORT_FILE_BYTES,
  type Product,
  type SaleImportPreviewResponse,
  type SaleImportRequest,
  type SaleImportRow,
  validateSaleImportLine,
} from '@toko-podomoro/shared';
import { CircleAlert, Download, FileUp, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '../../api/client';
import { api } from '../../api/endpoints';
import { ErrorAlert } from '../../components/forms';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table';

export interface ImportedSaleLine {
  product: Product;
  unitId: string;
  qtyBase: number;
  unitPrice: number;
}

interface RowEdit {
  qty: string;
  harga: string;
}

/** Base64 of a file's bytes, in chunks (spreading a large array overflows the stack). */
async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Current qty/harga text for a row: the cashier's edit, or the file's original value. */
function textOf(edits: Record<number, RowEdit>, row: SaleImportRow): RowEdit {
  return edits[row.row] ?? { qty: row.values.qty, harga: row.values.hargaSatuan };
}

/**
 * Impor Nota (MS8): pick an .xlsx file, match every row to a product and unit, let the cashier
 * fix qty / harga or remove a row, then fill the cart with what is left. The product and unit
 * match (and whether the customer is found) only happen server-side; editing qty or harga is
 * re-checked locally with the same math the server used (`validateSaleImportLine`).
 */
export function ImportSaleDialog({
  open,
  onClose,
  onClosed,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  onImport: (lines: ImportedSaleLine[], customer: Customer | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileRequest, setFileRequest] = useState<SaleImportRequest | null>(null);
  const [preview, setPreview] = useState<SaleImportPreviewResponse | null>(null);
  const [edits, setEdits] = useState<Record<number, RowEdit>>({});
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<'template' | 'preview' | 'importing' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setFileRequest(null);
    setPreview(null);
    setEdits({});
    setRemoved(new Set());
    setError(null);
  }

  async function downloadTemplate() {
    setBusy('template');
    try {
      await api.downloadSaleImportTemplate();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function pick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    reset();
    if (!/\.xlsx$/i.test(file.name)) {
      setError('Format file tidak didukung. Gunakan file .xlsx.');
      return;
    }
    if (file.size > MAX_SALE_IMPORT_FILE_BYTES) {
      setError('Ukuran file paling besar 5 MB.');
      return;
    }
    setBusy('preview');
    try {
      const request = { fileName: file.name, contentBase64: await toBase64(file) };
      const result = await api.previewSaleImport(request);
      setFileRequest(request);
      setPreview(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  /**
   * An unmatched product or unit (`row.unitId` null) cannot be fixed by editing qty / harga, so
   * it keeps the server's original message instead of being re-validated locally.
   */
  function rowResult(row: SaleImportRow) {
    if (!row.unitId) {
      return { qtyBase: null, unitPrice: null, errors: row.errors };
    }
    const { qty, harga } = textOf(edits, row);
    return validateSaleImportLine(
      {
        unitId: row.unitId,
        unitFactor: row.unitFactor,
        unitCostPrice: row.unitCostPrice,
        unitSellPrice: row.unitSellPrice,
      },
      qty,
      harga,
    );
  }

  async function importToCart() {
    if (!preview) return;
    const candidates = preview.rows.filter((r) => !removed.has(r.row));
    const ready = candidates
      .map((row) => ({ row, result: rowResult(row) }))
      .filter((r) => r.result.errors.length === 0);
    if (ready.length === 0) return;
    setBusy('importing');
    setError(null);
    try {
      const productIds = [...new Set(ready.map((r) => r.row.productId as string))];
      const products = new Map<string, Product>();
      await Promise.all(
        productIds.map(async (id) => {
          products.set(id, (await api.getProduct(id)).product);
        }),
      );
      const lines: ImportedSaleLine[] = ready.map(({ row, result }) => ({
        product: products.get(row.productId as string) as Product,
        unitId: row.unitId as string,
        qtyBase: result.qtyBase as number,
        unitPrice: result.unitPrice as number,
      }));
      let customer: Customer | null = null;
      if (preview.customerId) {
        customer = (await api.getCustomer(preview.customerId)).customer;
      }
      onImport(lines, customer);
      const skipped = candidates.length - ready.length;
      toast.success(
        skipped > 0
          ? `${formatInteger(ready.length)} barang dimasukkan, ${formatInteger(skipped)} baris dilewati.`
          : `${formatInteger(ready.length)} barang dimasukkan ke keranjang.`,
      );
      reset();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const rows = preview?.rows.filter((r) => !removed.has(r.row)) ?? [];
  const results = rows.map((row) => ({ row, result: rowResult(row) }));
  const validCount = results.filter((r) => r.result.errors.length === 0).length;
  const invalidCount = results.length - validCount;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent
        className="flex max-h-[85vh] w-full max-w-4xl flex-col"
        onCloseAutoFocus={(e) => {
          if (onClosed) {
            e.preventDefault();
            onClosed();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Impor nota</DialogTitle>
          <DialogDescription>
            Isi keranjang sekaligus dari file Excel (.xlsx): Customer, Nama Barang, Qty, Satuan,
            Harga Satuan.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          aria-label="File impor nota"
          data-testid="sale-import-file"
          onChange={(e) => void pick(e.target.files?.[0])}
        />

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          <ErrorAlert message={error} />

          {!preview && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() => void downloadTemplate()}
              >
                <Download className="size-[18px]" aria-hidden />
                {busy === 'template' ? 'Menyimpan…' : 'Unduh template'}
              </Button>
              <Button disabled={busy !== null} onClick={() => inputRef.current?.click()}>
                <FileUp className="size-[18px]" aria-hidden />
                {busy === 'preview' ? 'Memeriksa file…' : 'Pilih file'}
              </Button>
            </div>
          )}

          {preview && fileRequest && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <p className="mr-auto min-w-0 truncate">
                  <span className="font-mono">{fileRequest.fileName}</span>
                  <span className="text-muted-foreground">
                    {' · '}
                    {preview.customerId
                      ? `Pelanggan: ${preview.customerName}`
                      : preview.customerName
                        ? `Pelanggan "${preview.customerName}" tidak ditemukan (UMUM)`
                        : 'Pelanggan: UMUM'}
                  </span>
                </p>
                <Badge variant="neutral">{formatInteger(validCount)} siap</Badge>
                {invalidCount > 0 && (
                  <Badge variant="destructive">{formatInteger(invalidCount)} bermasalah</Badge>
                )}
                <Button variant="outline" onClick={() => inputRef.current?.click()}>
                  <FileUp className="size-[18px]" aria-hidden />
                  Ganti file
                </Button>
              </div>

              {preview.customerName && !preview.customerFound && (
                <p
                  role="alert"
                  className="flex items-start gap-2.5 rounded-control bg-warning-soft px-4 py-3 text-warning-foreground"
                >
                  <CircleAlert className="mt-0.5 size-[18px] shrink-0" aria-hidden />
                  <span>
                    Pelanggan "{preview.customerName}" tidak ditemukan. Keranjang akan diisi untuk
                    UMUM; pilih pelanggan secara manual sebelum membayar bila perlu.
                  </span>
                </p>
              )}

              <Table className="text-base">
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">Baris</TableHead>
                    <TableHead>Barang</TableHead>
                    <TableHead className="w-28 text-right">Qty</TableHead>
                    <TableHead className="w-28">Satuan</TableHead>
                    <TableHead className="w-36 text-right">Harga satuan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map(({ row, result }) => (
                    <ImportRow
                      key={row.row}
                      row={row}
                      result={result}
                      text={textOf(edits, row)}
                      onEdit={(next) => setEdits((prev) => ({ ...prev, [row.row]: next }))}
                      onRemove={() => setRemoved((prev) => new Set(prev).add(row.row))}
                    />
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Tutup <span className="font-mono text-xs opacity-70">Esc</span>
          </Button>
          {preview && (
            <Button
              disabled={validCount === 0 || busy !== null}
              onClick={() => void importToCart()}
              data-autofocus
            >
              <Upload className="size-[18px]" aria-hidden />
              {busy === 'importing'
                ? 'Memasukkan…'
                : `Masukkan ${formatInteger(validCount)} barang ke keranjang`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportRow({
  row,
  result,
  text,
  onEdit,
  onRemove,
}: {
  row: SaleImportRow;
  result: ReturnType<typeof validateSaleImportLine>;
  text: RowEdit;
  onEdit: (next: RowEdit) => void;
  onRemove: () => void;
}) {
  const invalid = result.errors.length > 0;
  const editable = row.unitId !== null;
  return (
    <TableRow data-import-row={row.row} data-invalid={invalid || undefined} className="align-top">
      <TableCell className="text-right tabular-nums text-muted-foreground">{row.row}</TableCell>
      <TableCell className="font-semibold">{row.productName ?? row.values.namaBarang}</TableCell>
      <TableCell className="text-right">
        {editable ? (
          <Input
            className="h-9 px-2 text-right text-[15px] tabular-nums"
            value={text.qty}
            onChange={(e) => onEdit({ ...text, qty: e.target.value })}
            inputMode="numeric"
          />
        ) : (
          <span className="tabular-nums">{row.values.qty}</span>
        )}
      </TableCell>
      <TableCell>{row.unitName ?? row.values.satuan}</TableCell>
      <TableCell className="text-right">
        {editable ? (
          <Input
            className="h-9 px-2 text-right text-[15px] tabular-nums"
            value={text.harga}
            placeholder={formatRupiah(row.unitSellPrice ?? 0)}
            onChange={(e) => onEdit({ ...text, harga: e.target.value })}
            inputMode="numeric"
          />
        ) : (
          <span className="tabular-nums">{row.values.hargaSatuan}</span>
        )}
      </TableCell>
      <TableCell className="min-w-44">
        {invalid ? (
          <ul className="space-y-1 text-[15px] text-destructive">
            {result.errors.map((message) => (
              <li key={message} className="flex items-start gap-1.5">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Badge variant="neutral">Siap</Badge>
        )}
      </TableCell>
      <TableCell>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Hapus baris ${row.row}`}
          onClick={onRemove}
        >
          <Trash2 className="size-[18px]" aria-hidden />
        </Button>
      </TableCell>
    </TableRow>
  );
}
