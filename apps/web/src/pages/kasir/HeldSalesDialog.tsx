import { formatRupiah, localDate, type Sale } from '@toko-podomoro/shared';
import { Play, Printer, Trash2 } from 'lucide-react';
import { api } from '../../api/endpoints';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';

/** True for held sales from an earlier local day ("kemarin"). */
export function isFromEarlierDay(sale: Sale, now: Date): boolean {
  return localDate(new Date(sale.createdAt)) < localDate(now);
}

/**
 * Transaksi ditahan: resume (only into an empty cart), delete one, or delete all "kemarin".
 * Fullscreen (MS5), not a centered dialog, since a shop can hold many sales at once.
 */
export function HeldSalesDialog({
  open,
  heldSales,
  cartEmpty,
  onResume,
  onDelete,
  onDeleteEarlier,
  onClose,
  onClosed,
}: {
  open: boolean;
  heldSales: Sale[];
  cartEmpty: boolean;
  onResume: (sale: Sale) => void;
  onDelete: (sale: Sale) => void;
  onDeleteEarlier: () => void;
  onClose: () => void;
  onClosed: () => void;
}) {
  const now = new Date();
  const earlier = heldSales.filter((s) => isFromEarlierDay(s, now)).length;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="inset-0 top-0 left-0 flex h-screen w-screen max-w-none translate-x-0 translate-y-0 flex-col rounded-none p-8"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>Transaksi ditahan</DialogTitle>
          <DialogDescription>
            {cartEmpty
              ? 'Pilih transaksi untuk dilanjutkan. Harga diperbarui ke harga saat ini.'
              : 'Selesaikan, tahan, atau batalkan keranjang saat ini sebelum melanjutkan transaksi lain.'}
          </DialogDescription>
        </DialogHeader>
        {heldSales.length === 0 ? (
          <p className="flex flex-1 items-center justify-center text-muted-foreground">
            Tidak ada transaksi ditahan.
          </p>
        ) : (
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {heldSales.map((sale, index) => (
              <li
                key={sale.id}
                data-held={sale.id}
                className="flex items-center gap-4 rounded-row px-3 py-2.5 hover:bg-muted"
              >
                <div className="w-44 shrink-0">
                  <div className="font-mono font-semibold tabular-nums">{sale.number ?? '—'}</div>
                  {isFromEarlierDay(sale, now) && <Badge variant="warning">kemarin</Badge>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{sale.customerName ?? 'UMUM'}</div>
                  <div className="truncate text-sm text-muted-foreground">
                    {sale.items.map((i) => i.productName).join(', ')}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {sale.itemCount} barang · {sale.cashierName}
                  </div>
                </div>
                <div className="w-32 shrink-0 text-right font-semibold tabular-nums">
                  {formatRupiah(sale.total)}
                </div>
                <Button
                  size="sm"
                  onClick={() => onResume(sale)}
                  disabled={!cartEmpty}
                  data-autofocus={index === 0 && cartEmpty ? true : undefined}
                >
                  <Play className="size-4" aria-hidden />
                  Lanjutkan
                </Button>
                {/* A download link, like the other receipts: a popup would stay behind as an
                    empty window in Edge app mode. */}
                <Button variant="ghost" size="icon" asChild>
                  <a
                    href={api.heldDraftUrl(sale.id)}
                    download
                    aria-label={`Cetak draft ${sale.customerName ?? 'UMUM'}`}
                  >
                    <Printer className="size-[18px]" aria-hidden />
                  </a>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Hapus transaksi ditahan ${sale.customerName ?? 'UMUM'}`}
                  onClick={() => onDelete(sale)}
                  className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                >
                  <Trash2 className="size-[18px]" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-between gap-3">
          {earlier > 0 ? (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive-soft"
              onClick={onDeleteEarlier}
            >
              <Trash2 className="size-4" aria-hidden />
              Hapus semua kemarin ({earlier})
            </Button>
          ) : (
            <span />
          )}
          <Button variant="secondary" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
