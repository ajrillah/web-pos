import type { Customer } from '@toko-podomoro/shared';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Kbd } from '../../components/ui/kbd';
import { CustomerPicker } from '../customers/CustomerPicker';

/**
 * Pelanggan of the sale being built (MS9), opened from the Kasir total card: pick an existing
 * customer, quick-add a new one by typing a name that matches nothing, or go back to UMUM.
 */
export function SaleCustomerDialog({
  open,
  customer,
  onPick,
  onClose,
  onClosed,
}: {
  open: boolean;
  customer: Customer | null;
  /** `null` = UMUM. */
  onPick: (customer: Customer | null) => void;
  onClose: () => void;
  onClosed: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>Pelanggan</DialogTitle>
          <DialogDescription>
            Cari pelanggan, atau ketik nama baru lalu Enter untuk menambahkannya.
          </DialogDescription>
        </DialogHeader>
        {open && <CustomerPicker onPick={onPick} autoFocus />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Tutup <Kbd>Esc</Kbd>
          </Button>
          {customer && (
            <Button variant="outline" onClick={() => onPick(null)} data-testid="customer-umum">
              Jadikan UMUM
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
