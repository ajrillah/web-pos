import { type Customer, type CustomerPayment, formatRupiah } from '@toko-podomoro/shared';
import { Banknote, CreditCard, Landmark } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useState } from 'react';
import { ApiRequestError, errorMessage } from '../../api/client';
import { api } from '../../api/endpoints';
import { AmountField } from '../../components/AmountField';
import { ErrorAlert } from '../../components/forms';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Kbd } from '../../components/ui/kbd';
import { CustomerPicker } from './CustomerPicker';

/**
 * Bayar Kasbon (MS6): no per-note picking, the payment always goes toward the customer's whole
 * kasbon total, oldest receivable first. Tunai, transfer, and QRIS can combine like a sale
 * payment; cash above the total is change, and QRIS/transfer may not exceed it.
 */
export function CustomerPaymentDialog({
  open,
  customer: preselected,
  onClose,
  onPaid,
  onClosed,
}: {
  open: boolean;
  customer?: Customer | null;
  onClose: () => void;
  onPaid: (payment: CustomerPayment) => void;
  onClosed?: () => void;
}) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [cash, setCash] = useState<number | null>(null);
  const [transfer, setTransfer] = useState<number | null>(null);
  const [qris, setQris] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One id per dialog: a retry after a lost response cannot record the payment twice.
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (open) {
      setCustomer(preselected ?? null);
      setCash(null);
      setTransfer(null);
      setQris(null);
      setError(null);
      setPaymentId(crypto.randomUUID());
    }
  }, [open, preselected]);

  // Refresh the balance when the dialog opens with a preselected customer (CustomersPage,
  // LedgerPage): it may have been fetched a while ago. CustomerPicker's own result is fresh.
  useEffect(() => {
    if (open && preselected) {
      api
        .getCustomer(preselected.id)
        .then((r) => setCustomer(r.customer))
        .catch((err: unknown) => setError(errorMessage(err)));
    }
  }, [open, preselected]);

  const total = customer?.balance ?? 0;
  const cashAmt = cash ?? 0;
  const transferAmt = transfer ?? 0;
  const qrisAmt = qris ?? 0;
  const paid = cashAmt + transferAmt + qrisAmt;
  const change = Math.max(0, paid - total);
  const applied = Math.min(paid, total);
  const nonCashTooHigh = qrisAmt > total || transferAmt > total || qrisAmt + transferAmt > total;
  const canPay = customer !== null && total > 0 && paid > 0 && !nonCashTooHigh;

  /** Amount still needed to reach the total, ignoring what is already entered in `field`. */
  function remainingFor(field: 'cash' | 'transfer' | 'qris'): number {
    const others =
      (field === 'cash' ? 0 : cashAmt) +
      (field === 'transfer' ? 0 : transferAmt) +
      (field === 'qris' ? 0 : qrisAmt);
    return Math.max(0, total - others);
  }

  function onAmountFieldKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void pay();
    }
  }

  async function pay(e?: FormEvent) {
    e?.preventDefault();
    if (!customer || !canPay) {
      setError(
        nonCashTooHigh
          ? 'QRIS dan transfer tidak boleh melebihi total kasbon.'
          : total <= 0
            ? 'Pelanggan ini tidak punya kasbon.'
            : 'Isi jumlah bayar.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { payment } = await api.createCustomerPayment({
        id: paymentId,
        customerId: customer.id,
        cash: cashAmt,
        qris: qrisAmt,
        transfer: transferAmt,
      });
      onPaid(payment);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'DUPLICATE_PAYMENT') {
        onPaid((await api.getCustomerPayment(paymentId)).payment);
        return;
      }
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-w-xl"
        onCloseAutoFocus={(e) => {
          if (onClosed) {
            e.preventDefault();
            onClosed();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Bayar kasbon</DialogTitle>
          <DialogDescription>
            {customer ? 'Isi tunai, transfer, dan/atau QRIS.' : 'Pilih pelanggan.'}
          </DialogDescription>
        </DialogHeader>

        {!customer ? (
          <CustomerPicker onPick={setCustomer} autoFocus />
        ) : (
          <form onSubmit={pay} className="space-y-4" noValidate>
            <div className="flex items-center justify-between rounded-[20px] bg-selected px-5 py-4">
              <span className="font-semibold" data-testid="kasbon-pay-customer">
                {customer.name}
              </span>
              <span className="text-right">
                <span className="label-caps block">Total kasbon</span>
                <span className="text-2xl font-bold text-warning-foreground tabular-nums">
                  {formatRupiah(total)}
                </span>
              </span>
            </div>

            <AmountField
              id="kasbon-cash"
              icon={Banknote}
              label="Tunai"
              value={cash}
              onValueChange={setCash}
              onKeyDown={onAmountFieldKey}
              quick={[{ label: 'Lunas', value: remainingFor('cash') }]}
              autoFocus
            />
            <AmountField
              id="kasbon-transfer"
              icon={Landmark}
              label="Transfer bank"
              value={transfer}
              onValueChange={setTransfer}
              onKeyDown={onAmountFieldKey}
              quick={[{ label: 'Lunas', value: remainingFor('transfer') }]}
            />
            <AmountField
              id="kasbon-qris"
              icon={CreditCard}
              label="QRIS"
              value={qris}
              onValueChange={setQris}
              onKeyDown={onAmountFieldKey}
              quick={[{ label: 'Lunas', value: remainingFor('qris') }]}
            />

            <div className="flex items-baseline justify-between border-t border-border pt-4">
              <span className="label-caps">Sisa kasbon setelah bayar</span>
              <span className="text-2xl font-bold tabular-nums">
                {formatRupiah(Math.max(0, total - applied))}
              </span>
            </div>
            {change > 0 && (
              <div className="flex items-baseline justify-between">
                <span className="label-caps">Kembalian</span>
                <span className="text-2xl font-bold text-success tabular-nums">
                  {formatRupiah(change)}
                </span>
              </div>
            )}

            <ErrorAlert message={error} />
            <div className="flex justify-end gap-3">
              {!preselected && (
                <Button variant="ghost" type="button" onClick={() => setCustomer(null)}>
                  Ganti pelanggan
                </Button>
              )}
              <Button variant="secondary" type="button" onClick={onClose}>
                Batal <Kbd>Esc</Kbd>
              </Button>
              <Button type="submit" disabled={busy || !canPay} className="min-w-44">
                {busy ? 'Menyimpan…' : `Bayar ${formatRupiah(applied)}`} <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
