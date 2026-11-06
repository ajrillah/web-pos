import {
  type CreateSaleResponse,
  type Customer,
  formatRupiah,
  type SaleLineInput,
} from '@toko-podomoro/shared';
import { ArrowLeft, Banknote, CreditCard, Landmark } from 'lucide-react';
import { type ComponentType, type FormEvent, type KeyboardEvent, useEffect, useState } from 'react';
import { ApiRequestError, errorMessage } from '../../api/client';
import { api } from '../../api/endpoints';
import { ErrorAlert } from '../../components/forms';
import { NumberInput } from '../../components/NumberInput';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Kbd } from '../../components/ui/kbd';
import { cn } from '../../lib/utils';
import { CustomerPicker } from '../customers/CustomerPicker';

type Step = 'customer' | 'total' | 'amount' | 'kasbon';

/** Preset tunai buttons alongside "Uang pas". */
const TUNAI_PRESETS = [50_000, 100_000, 200_000, 500_000];

/**
 * Bayar (F8) as a sequential flow: pelanggan → total → jumlah. The jumlah step shows tunai,
 * transfer, and QRIS fields at once so a sale can be split across methods; the sum must reach
 * the total or the shortfall becomes kasbon. Underpayment moves to the kasbon step, which shows
 * the shortfall and the customer's new balance (Enter confirms, Esc goes back). `saleId` stays
 * the same for retries, so a lost response never books twice.
 */
export function PayDialog({
  open,
  saleId,
  existingNumber,
  onNumberReserved,
  total,
  lines,
  customer,
  onCustomerChange,
  onClose,
  onPaid,
  onTotalChanged,
  onClosed,
}: {
  open: boolean;
  saleId: string;
  /** Already reserved for this cart (Bayar opened before, or resumed from a held sale). */
  existingNumber: string | null;
  /** Lifts a freshly reserved number up so Kasir can reuse it for a later hold. */
  onNumberReserved: (number: string) => void;
  total: number;
  lines: SaleLineInput[];
  customer: Customer | null;
  onCustomerChange: (customer: Customer | null) => void;
  onClose: () => void;
  onPaid: (result: CreateSaleResponse) => void;
  /** The server's total differs: Kasir refreshes the cart prices. */
  onTotalChanged: () => void;
  onClosed: () => void;
}) {
  const [step, setStep] = useState<Step>('customer');
  const [cash, setCash] = useState<number | null>(null);
  const [transfer, setTransfer] = useState<number | null>(null);
  const [qris, setQris] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Reserved as soon as the dialog opens, so the number shown at the Total step is the one the
  // sale is actually saved with (docs/design.md 6.1.3).
  const [number, setNumber] = useState<string | null>(null);

  // A total < 0 means every line is a return: the store pays the customer back, and no payment
  // method applies (docs/design.md 6.1.1).
  const isRefund = total < 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run only when the dialog opens; existingNumber/onNumberReserved are read then, not watched afterward.
  useEffect(() => {
    if (open) {
      setStep('customer');
      setCash(null);
      setTransfer(null);
      setQris(null);
      setError(null);
      if (existingNumber) {
        // Already reserved (a prior Bayar open, or resumed from a held sale): reuse it rather
        // than burning another number on the same cart.
        setNumber(existingNumber);
      } else {
        setNumber(null);
        api
          .reserveSaleNumber()
          .then((r) => {
            setNumber(r.number);
            onNumberReserved(r.number);
          })
          .catch(() => {
            // No preview is shown; the server still assigns a number when the sale is saved.
          });
      }
    }
  }, [open]);

  // Radix Dialog's focus scope restores focus to the dialog root between step changes, which
  // beats React's `autoFocus` on the newly mounted step. Re-focus the step's primary control
  // after a macrotask so Enter/Arrow keys work without pressing Tab first.
  useEffect(() => {
    if (!open) return;
    const selector =
      step === 'customer'
        ? customer
          ? '[data-step-focus]'
          : '#customer-search'
        : step === 'total'
          ? '[data-step-focus]'
          : step === 'amount'
            ? isRefund
              ? '[data-step-focus]'
              : '#pay-cash'
            : customer
              ? '[data-step-focus]'
              : '#customer-search';
    const t = setTimeout(() => {
      document.querySelector<HTMLElement>(selector)?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [step, open, customer, isRefund]);

  // Payment breakdown — any combination of the three methods together; change comes from cash
  // only, so the server (and this dialog) refuse QRIS/transfer above the total.
  const cashAmt = cash ?? 0;
  const transferAmt = transfer ?? 0;
  const qrisAmt = qris ?? 0;
  const paid = cashAmt + transferAmt + qrisAmt;
  const change = Math.max(0, paid - total);
  const shortfall = Math.max(0, total - paid);
  const nonCashTooHigh = qrisAmt > total || transferAmt > total || qrisAmt + transferAmt > total;

  /** Amount still needed to reach the total, ignoring what is already entered in `field`. */
  function remainingFor(field: 'cash' | 'transfer' | 'qris'): number {
    const others =
      (field === 'cash' ? 0 : cashAmt) +
      (field === 'transfer' ? 0 : transferAmt) +
      (field === 'qris' ? 0 : qrisAmt);
    return Math.max(0, total - others);
  }

  function back() {
    setError(null);
    if (step === 'total') setStep('customer');
    else if (step === 'amount') setStep('total');
    else if (step === 'kasbon') setStep('amount');
  }

  function next() {
    setError(null);
    if (step === 'customer') {
      setStep('total');
      return;
    }
    if (step === 'total') {
      setStep('amount');
      return;
    }
    if (step === 'amount') {
      if (isRefund) void submitSale();
      else submitFromAmount();
    }
  }

  function submitFromAmount() {
    if (qrisAmt > total) {
      setError('QRIS tidak boleh melebihi total.');
      return;
    }
    if (transferAmt > total) {
      setError('Transfer tidak boleh melebihi total.');
      return;
    }
    if (qrisAmt + transferAmt > total) {
      setError('QRIS dan transfer bersama tidak boleh melebihi total.');
      return;
    }
    if (paid < total) {
      setStep('kasbon');
      return;
    }
    void submitSale();
  }

  async function submitSale() {
    setBusy(true);
    setError(null);
    try {
      onPaid(
        await api.createSale({
          id: saleId,
          lines,
          cash: cashAmt,
          qris: qrisAmt,
          transfer: transferAmt,
          expectedTotal: total,
          ...(customer ? { customerId: customer.id } : {}),
          ...(number ? { number } : {}),
        }),
      );
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'DUPLICATE_SALE') {
        onPaid({ sale: (await api.getSale(saleId)).sale, warnings: [] });
        return;
      }
      if (err instanceof ApiRequestError && err.code === 'TOTAL_CHANGED') onTotalChanged();
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function onAmountFieldKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitFromAmount();
    }
  }

  const stepLabel: Record<Step, string> = {
    customer: 'Pelanggan',
    total: 'Total',
    amount: 'Jumlah',
    kasbon: 'Kasbon',
  };

  const cashQuick = [
    { label: 'Uang pas', value: remainingFor('cash') },
    ...TUNAI_PRESETS.filter((v) => v > remainingFor('cash')).map((v) => ({
      label: formatRupiah(v),
      value: v,
    })),
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-w-xl"
        onEscapeKeyDown={(e) => {
          if (step !== 'customer') {
            e.preventDefault();
            back();
          }
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>Bayar · {stepLabel[step]}</DialogTitle>
          <DialogDescription>
            {step === 'customer' && 'Pilih pelanggan (opsional) atau lewati dengan Enter.'}
            {step === 'total' && 'Tekan Enter untuk melanjutkan ke jumlah pembayaran.'}
            {step === 'amount' &&
              (isRefund
                ? 'Transaksi ini retur penuh: toko mengembalikan uang ke pelanggan.'
                : 'Isi tunai, transfer, dan/atau QRIS. Kosongkan semua untuk kasbon penuh.')}
            {step === 'kasbon' && 'Kekurangan dicatat sebagai kasbon pelanggan.'}
          </DialogDescription>
        </DialogHeader>

        <TotalCard total={total} shortfall={step === 'kasbon' ? shortfall : 0} />

        {step === 'customer' && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              next();
            }}
            className="space-y-3"
          >
            {customer ? (
              <div className="flex items-center justify-between rounded-[20px] bg-selected px-5 py-3">
                <span>
                  <span className="block font-semibold" data-testid="pay-customer">
                    {customer.name}
                  </span>
                  {customer.balance > 0 && (
                    <span className="block text-sm text-warning-foreground">
                      Kasbon {formatRupiah(customer.balance)}
                    </span>
                  )}
                </span>
                <Button variant="ghost" size="sm" onClick={() => onCustomerChange(null)}>
                  Ganti
                </Button>
              </div>
            ) : (
              <CustomerPicker onPick={onCustomerChange} autoFocus />
            )}
            <ErrorAlert message={error} />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" type="button" onClick={onClose}>
                Tutup <Kbd>Esc</Kbd>
              </Button>
              <Button
                type="submit"
                className="min-w-40"
                data-step-focus={customer ? true : undefined}
              >
                {customer ? 'Lanjut' : 'Lewati'} <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}

        {step === 'total' && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              next();
            }}
            className="space-y-3"
          >
            <p className="text-muted-foreground">
              No. Nota:{' '}
              <span className="font-mono font-semibold text-foreground" data-testid="pay-number">
                {number ?? '…'}
              </span>
            </p>
            <p className="text-muted-foreground">
              Pelanggan:{' '}
              <span className="font-semibold text-foreground">{customer?.name ?? 'UMUM'}</span>
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" type="button" onClick={back}>
                <ArrowLeft className="size-4" aria-hidden /> Kembali <Kbd>Esc</Kbd>
              </Button>
              <Button type="submit" className="min-w-40" data-step-focus>
                Lanjut <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}

        {step === 'amount' && isRefund && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void submitSale();
            }}
            className="space-y-4"
          >
            <div className="rounded-[20px] border border-destructive-soft bg-destructive-soft px-5 py-4 text-destructive">
              <div className="label-caps text-current">Pengembalian</div>
              <div className="text-[36px] leading-tight font-bold tracking-[-0.03em] tabular-nums">
                {formatRupiah(-total)}
              </div>
              <p className="text-sm text-current">Diberikan tunai dari kasir ke pelanggan.</p>
            </div>
            <ErrorAlert message={error} />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" type="button" onClick={back}>
                <ArrowLeft className="size-4" aria-hidden /> Kembali <Kbd>Esc</Kbd>
              </Button>
              <Button type="submit" size="lg" disabled={busy} className="min-w-48" data-step-focus>
                {busy ? 'Menyimpan…' : 'Selesai'} <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}

        {step === 'amount' && !isRefund && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              submitFromAmount();
            }}
            className="space-y-3"
            noValidate
          >
            <AmountField
              id="pay-cash"
              icon={Banknote}
              label="Tunai"
              value={cash}
              onValueChange={setCash}
              onKeyDown={onAmountFieldKey}
              quick={cashQuick}
              autoFocus
            />
            <AmountField
              id="pay-transfer"
              icon={Landmark}
              label="Transfer bank"
              value={transfer}
              onValueChange={setTransfer}
              onKeyDown={onAmountFieldKey}
              quick={[{ label: 'Uang pas', value: remainingFor('transfer') }]}
            />
            <AmountField
              id="pay-qris"
              icon={CreditCard}
              label="QRIS"
              value={qris}
              onValueChange={setQris}
              onKeyDown={onAmountFieldKey}
              quick={[{ label: 'Uang pas', value: remainingFor('qris') }]}
            />

            <div className="flex items-baseline justify-between border-t border-border pt-4">
              <span className="label-caps">{paid >= total ? 'Kembalian' : 'Kurang'}</span>
              <span
                data-testid="pay-change"
                className={cn(
                  'text-[32px] font-bold tabular-nums',
                  paid >= total ? 'text-success' : 'text-destructive',
                )}
              >
                {formatRupiah(paid >= total ? change : total - paid)}
              </span>
            </div>

            <ErrorAlert message={error} />

            <div className="flex justify-end gap-3">
              <Button variant="secondary" type="button" onClick={back}>
                <ArrowLeft className="size-4" aria-hidden /> Kembali <Kbd>Esc</Kbd>
              </Button>
              <Button
                type="submit"
                size="lg"
                disabled={busy || nonCashTooHigh}
                className="min-w-48"
              >
                {busy ? 'Menyimpan…' : shortfall > 0 ? 'Kasbon…' : 'Selesai'} <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}

        {step === 'kasbon' && (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!busy && customer) void submitSale();
            }}
            className="space-y-4"
          >
            {customer ? (
              <div className="flex items-center justify-between rounded-[20px] bg-selected px-5 py-4">
                <div>
                  <div className="text-lg font-semibold" data-testid="kasbon-customer">
                    {customer.name}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Kasbon sekarang {formatRupiah(customer.balance)} → menjadi{' '}
                    <span className="font-semibold text-warning-foreground">
                      {formatRupiah(customer.balance + shortfall)}
                    </span>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => onCustomerChange(null)}>
                  Ganti
                </Button>
              </div>
            ) : (
              <CustomerPicker onPick={onCustomerChange} autoFocus />
            )}
            <ErrorAlert message={error} />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" type="button" onClick={back}>
                <ArrowLeft className="size-4" aria-hidden /> Kembali <Kbd>Esc</Kbd>
              </Button>
              <Button
                type="submit"
                disabled={busy || !customer}
                data-step-focus={customer ? true : undefined}
                className="min-w-48"
              >
                {busy ? 'Menyimpan…' : 'Catat kasbon'} <Kbd>Enter</Kbd>
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TotalCard({ total, shortfall }: { total: number; shortfall: number }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-[20px] bg-muted px-5 py-4">
        <div className="label-caps">Total</div>
        <div
          className="text-[36px] leading-tight font-bold tracking-[-0.03em] tabular-nums"
          data-testid="pay-total"
        >
          {formatRupiah(total)}
        </div>
      </div>
      {shortfall > 0 && (
        <div className="rounded-[20px] border border-warning-border bg-warning-soft px-5 py-4 text-warning-foreground">
          <div className="label-caps text-current">Kasbon</div>
          <div
            className="text-[36px] leading-tight font-bold tracking-[-0.03em] tabular-nums"
            data-testid="kasbon-amount"
          >
            {formatRupiah(shortfall)}
          </div>
        </div>
      )}
    </div>
  );
}

/** One payment method row in the jumlah step: icon, amount field, and quick-fill buttons. */
function AmountField({
  id,
  icon: Icon,
  label,
  value,
  onValueChange,
  onKeyDown,
  quick,
  autoFocus,
}: {
  id: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  label: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
  onKeyDown: (e: KeyboardEvent) => void;
  quick: { label: string; value: number }[];
  autoFocus?: boolean;
}) {
  return (
    <div className="space-y-2 rounded-control border border-input bg-card p-3">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </span>
        <label htmlFor={id} className="flex-1 font-semibold">
          {label}
        </label>
        <NumberInput
          id={id}
          value={value}
          onValueChange={onValueChange}
          onKeyDown={onKeyDown}
          prefix="Rp"
          autoFocus={autoFocus}
          className="w-48 [&_input]:h-12 [&_input]:text-xl"
        />
      </div>
      <div className="flex flex-wrap gap-2 pl-[52px]">
        {quick.map((q) => (
          <Button
            key={q.label}
            type="button"
            variant="secondary"
            size="sm"
            className="tabular-nums"
            data-quick={`${label}-${q.label}`}
            onClick={() => onValueChange(q.value)}
          >
            {q.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
