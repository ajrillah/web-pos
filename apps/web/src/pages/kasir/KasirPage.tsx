import {
  type Customer,
  type CustomerPayment,
  formatRupiah,
  localDate,
  type Product,
  type Sale,
  type Settings,
} from '@toko-podomoro/shared';
import { Lock, PauseCircle, Upload, UserRound } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '../../api/client';
import { api } from '../../api/endpoints';
import { useAuth, useCurrentUser } from '../../auth/AuthProvider';
import { BrandMark } from '../../components/BrandMark';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { AmountBlock, ReceiptPromptDialog } from '../../components/receipts/ReceiptPromptDialog';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Kbd } from '../../components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip';
import { useShortcutHandlers } from '../../keyboard/ShortcutLayer';
import { cn } from '../../lib/utils';
import { roleLabels } from '../../navigation/menu';
import { CustomerPaymentDialog } from '../customers/CustomerPaymentDialog';
import { PaymentSummary } from '../customers/PaymentSummary';
import {
  AddProductDialog,
  type AddProductInitial,
  type AddProductResult,
} from './AddProductDialog';
import { CartTable } from './CartTable';
import { cartReducer, cartTotals, emptyCart, lineUnit, saleLines } from './cart';
import { HeldSalesDialog, isFromEarlierDay } from './HeldSalesDialog';
import { type ImportedSaleLine, ImportSaleDialog } from './ImportSaleDialog';
import { PayDialog } from './PayDialog';
import { ProductSearch } from './ProductSearch';
import { SaleCustomerDialog } from './SaleCustomerDialog';

type OpenDialog = 'pay' | 'held' | 'cancel' | 'kasbon-payment' | 'import' | 'customer' | null;

const FOOTER_KEYS: { key: string; label: string; path?: string }[] = [
  { key: 'F2', label: 'Cari' },
  { key: 'F8', label: 'Bayar' },
  { key: 'F9', label: 'Tahan' },
  { key: 'Esc', label: 'Batal' },
  { key: 'F6', label: 'Riwayat', path: '/riwayat' },
  { key: 'F3', label: 'Barang', path: '/barang' },
  { key: 'F4', label: 'Stok', path: '/stok' },
  { key: 'F5', label: 'Pelanggan', path: '/pelanggan' },
];

const today = () =>
  new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** Kasir: full screen, no sidebar. Layout locked in docs/ui-style.md section 5. */
export function KasirPage() {
  const user = useCurrentUser();
  const { lock, registerBeforeSessionEnd } = useAuth();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [heldSales, setHeldSales] = useState<Sale[]>([]);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [adding, setAdding] = useState<Product | null>(null);
  const [editing, setEditing] = useState<{
    key: string;
    product: Product;
    initial: AddProductInitial;
  } | null>(null);
  const [completed, setCompleted] = useState<Sale | null>(null);
  const [paidKasbon, setPaidKasbon] = useState<CustomerPayment | null>(null);
  // One id per cart: retries of the same payment, and later holds of the same cart, reuse it
  // (the server rejects duplicate ids).
  const [saleId, setSaleId] = useState<string>(() => crypto.randomUUID());
  // Number already reserved for this cart (Bayar opened, or resumed from a held sale), if any;
  // holding or paying reuses it instead of reserving a second one (docs/design.md 6.1).
  const [saleNumber, setSaleNumber] = useState<string | null>(null);
  // Customer of the sale being built (null = UMUM); kept here so holding can store it.
  const [customer, setCustomer] = useState<Customer | null>(null);
  const cartRef = useRef({ cart, customer, saleId, saleNumber });
  // Lock and logout hold the cart before the session ends; the unmount cleanup then runs with the
  // session already locked. This ref lets the cleanup see the hold already happened and skip.
  const heldOnceRef = useRef(false);
  useEffect(() => {
    cartRef.current = { cart, customer, saleId, saleNumber };
    heldOnceRef.current = false;
  }, [cart, customer, saleId, saleNumber]);

  // The nota number is reserved as soon as the cart gets its first line, so the total card can
  // show it (docs/design.md 6.1.6). A cart cleared before the answer arrives drops that number.
  const hasLines = cart.lines.length > 0;
  useEffect(() => {
    if (!hasLines || saleNumber !== null) return;
    let current = true;
    api
      .reserveSaleNumber()
      .then((r) => {
        if (current) setSaleNumber(r.number);
      })
      .catch(() => {
        // Not shown; the server still assigns a number when the sale is saved or held.
      });
    return () => {
      current = false;
    };
  }, [hasLines, saleNumber]);

  /** Holds whatever is in the cart; reports a failure instead of losing the lines silently. */
  const autoHold = useCallback(async () => {
    if (heldOnceRef.current) return;
    const { cart: c, customer: picked, saleId: id, saleNumber: number } = cartRef.current;
    if (c.lines.length === 0) return;
    try {
      await api.holdSale({
        id,
        lines: saleLines(c),
        ...(picked ? { customerId: picked.id } : {}),
        ...(number ? { number } : {}),
      });
      heldOnceRef.current = true;
      toast.success('Nota ditahan otomatis');
    } catch (err) {
      toast.error(`Nota gagal ditahan otomatis: ${errorMessage(err)}`);
    }
  }, []);

  // Auto-hold on any route change or F-key navigation away from the Kasir.
  useEffect(() => {
    return () => void autoHold();
  }, [autoHold]);

  // Locking and logging out refuse further requests, so the cart is held before they run.
  useEffect(() => {
    registerBeforeSessionEnd(autoHold);
    return () => registerBeforeSessionEnd(null);
  }, [autoHold, registerBeforeSessionEnd]);

  const focusSearch = useCallback(() => {
    requestAnimationFrame(() => searchRef.current?.focus());
  }, []);

  const loadHeld = useCallback(() => {
    api
      .listHeldSales()
      .then((r) => setHeldSales(r.heldSales))
      .catch((err: unknown) => toast.error(errorMessage(err)));
  }, []);

  useEffect(() => {
    api
      .settings()
      .then((r) => setSettings(r.settings))
      .catch((err: unknown) => toast.error(errorMessage(err)));
    api
      .listHeldSales()
      .then((r) => {
        setHeldSales(r.heldSales);
        if (r.heldSales.length > 0) setDialog('held');
      })
      .catch((err: unknown) => toast.error(errorMessage(err)));
    focusSearch();
  }, [focusSearch]);

  const totals = cartTotals(cart, settings?.rounding ?? 'none');
  const isEmpty = cart.lines.length === 0;
  const busy =
    dialog !== null ||
    adding !== null ||
    editing !== null ||
    completed !== null ||
    paidKasbon !== null;

  function resetCart() {
    dispatch({ type: 'clear' });
    setCustomer(null);
    setSaleId(crypto.randomUUID());
    setSaleNumber(null);
  }

  function addProduct(product: Product) {
    // All adds (normal and bulk) go through the sequential modal: qty → unit → price → note.
    setAdding(product);
  }

  function editLine(key: string) {
    const line = cart.lines.find((l) => l.key === key);
    if (!line) return;
    const unit = lineUnit(line);
    if (!unit) return;
    const initial: AddProductInitial = {
      unitId: line.unitId,
      qtyBase: Math.abs(line.qtyBase),
      ...(line.unitPrice !== undefined ? { unitPrice: line.unitPrice } : {}),
      ...(line.note ? { note: line.note } : {}),
    };
    setEditing({ key, product: line.product, initial });
  }

  function finishAdd(product: Product, result: AddProductResult) {
    dispatch({
      type: 'addDetailed',
      product,
      unitId: result.unitId,
      qtyBase: result.qtyBase,
      ...(result.unitPrice !== undefined ? { unitPrice: result.unitPrice } : {}),
      ...(result.note ? { note: result.note } : {}),
    });
    setAdding(null);
  }

  function finishEdit(key: string, result: AddProductResult) {
    dispatch({
      type: 'updateLine',
      key,
      unitId: result.unitId,
      qtyBase: result.qtyBase,
      unitPrice: result.unitPrice,
      note: result.note,
    });
    setEditing(null);
  }

  /** Reloads every product in the cart (prices, stock); drops deactivated ones. */
  async function refreshCart() {
    const ids = [...new Set(cart.lines.map((l) => l.product.id))];
    const products = new Map<string, Product>();
    await Promise.all(
      ids.map(async (id) => {
        try {
          products.set(id, (await api.getProduct(id)).product);
        } catch {
          // Missing products are dropped from the cart below.
        }
      }),
    );
    const dropped = cart.lines.filter((l) => !products.get(l.product.id)?.active);
    dispatch({ type: 'replaceProducts', products });
    if (dropped.length > 0) {
      toast.warning(`Dihapus dari keranjang: ${dropped.map((l) => l.product.name).join(', ')}`);
    }
  }

  async function hold() {
    if (isEmpty || busy) return;
    try {
      await api.holdSale({
        id: saleId,
        lines: saleLines(cart),
        ...(customer ? { customerId: customer.id } : {}),
        ...(saleNumber ? { number: saleNumber } : {}),
      });
      resetCart();
      loadHeld();
      toast.success('Transaksi ditahan.');
    } catch (err) {
      toast.error(errorMessage(err));
    }
    focusSearch();
  }

  async function resume(sale: Sale) {
    try {
      const { id, number, lines, removed, customer: held } = await api.resumeHeldSale(sale.id);
      dispatch({
        type: 'load',
        lines: lines.map((l) => ({
          product: l.product,
          unitId: l.unitId,
          qtyBase: l.qtyBase,
          heldUnitPrice: l.heldUnitPrice,
          ...(l.note ? { note: l.note } : {}),
          ...(l.unitPrice !== undefined ? { unitPrice: l.unitPrice } : {}),
        })),
      });
      setCustomer(held);
      // The cart keeps the held sale's own id and number, so paying or re-holding it does not
      // reserve a new one.
      setSaleId(id);
      setSaleNumber(number);
      setDialog(null);
      loadHeld();
      if (removed.length > 0) {
        toast.warning(`Barang nonaktif dihapus: ${removed.join(', ')}`);
      }
      // A line the cashier priced by hand keeps that price, so only the others can warn.
      const changed = lines.filter((l) => {
        const unit = l.product.units.find((u) => u.id === l.unitId);
        return unit && unit.sellPrice !== l.heldUnitPrice && l.unitPrice === undefined;
      });
      if (changed.length > 0) {
        toast.warning(
          `Harga berubah sejak ditahan: ${changed.map((l) => l.product.name).join(', ')}`,
        );
      }
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function importSale(lines: ImportedSaleLine[], picked: Customer | null) {
    for (const l of lines) {
      dispatch({
        type: 'addDetailed',
        product: l.product,
        unitId: l.unitId,
        qtyBase: l.qtyBase,
        unitPrice: l.unitPrice,
      });
    }
    if (picked) setCustomer(picked);
    setDialog(null);
  }

  async function deleteHeld(task: () => Promise<{ deleted: number }>) {
    try {
      const { deleted } = await task();
      toast.success(`${deleted} transaksi ditahan dihapus.`);
      loadHeld();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  useShortcutHandlers({
    pay: () => {
      if (!isEmpty && !busy) setDialog('pay');
    },
    hold: () => void hold(),
  });

  // Esc with no dialog open: cancel the sale (with confirmation).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (cart.lines.length > 0) setDialog('cancel');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.lines.length]);

  const earlierHeld = heldSales.filter((s) => isFromEarlierDay(s, new Date())).length;

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="flex h-16 shrink-0 items-center gap-6 px-6">
        <BrandMark compact />
        {settings && settings.storeName !== 'TOKO PODOMORO' && (
          <span className="text-lg font-semibold">{settings.storeName}</span>
        )}
        <span className="ml-auto text-muted-foreground">{today()}</span>
        <span className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft font-bold text-primary">
            {user.name.trim().charAt(0).toUpperCase()}
          </span>
          <span className="leading-tight">
            <span className="block font-semibold">{user.name}</span>
            <span className="block text-sm text-muted-foreground">{roleLabels[user.role]}</span>
          </span>
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Kunci layar (Ctrl+L)"
              data-testid="lock"
              onClick={() => void lock()}
            >
              <Lock className="size-5" aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Kunci layar (Ctrl+L)</TooltipContent>
        </Tooltip>
      </header>

      <main className="flex min-h-0 flex-1 gap-5 px-6 pb-3">
        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <ProductSearch inputRef={searchRef} onPick={addProduct} />
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-[60px] w-[60px] shrink-0 rounded-control"
                  disabled={!isEmpty}
                  aria-label="Impor nota"
                  onClick={() => setDialog('import')}
                >
                  <Upload className="size-5" aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {isEmpty
                  ? 'Impor nota dari file Excel'
                  : 'Kosongkan atau selesaikan keranjang dulu'}
              </TooltipContent>
            </Tooltip>
          </div>
          <Card className="min-h-0 flex-1 p-3">
            <CartTable cart={cart} dispatch={dispatch} onDone={focusSearch} onEditLine={editLine} />
          </Card>
        </section>

        <aside className="flex w-[384px] shrink-0 flex-col gap-4">
          <Card className="space-y-3 p-6">
            <button
              type="button"
              onClick={() => setDialog('customer')}
              data-testid="sale-customer"
              className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-row px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-primary-soft"
            >
              <UserRound className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="label-caps block">Pelanggan</span>
                <span className="block truncate text-[17px] font-semibold">
                  {customer?.name ?? 'UMUM'}
                </span>
                {customer && customer.balance > 0 && (
                  <span className="block text-sm text-warning-foreground tabular-nums">
                    Kasbon {formatRupiah(customer.balance)}
                  </span>
                )}
              </span>
              <span className="text-sm font-semibold text-primary">Ubah</span>
            </button>
            <div className="flex justify-between text-[17px]">
              <span className="text-muted-foreground">No. Nota</span>
              <span className="font-mono" data-testid="sale-number">
                {saleNumber ?? '—'}
              </span>
            </div>
            <div className="flex justify-between text-[17px]">
              <span className="text-muted-foreground">Total Item:</span>
              <span className="tabular-nums" data-testid="item-count">
                {cart.lines.length}
              </span>
            </div>
            <div className="border-t border-border pt-3">
              <div className="label-caps">Total</div>
              <div
                className="text-right text-[52px] leading-tight font-bold tracking-[-0.03em] tabular-nums"
                data-testid="total"
              >
                {formatRupiah(totals.total)}
              </div>
            </div>
          </Card>

          <Button
            className="h-[72px] justify-between rounded-[20px] px-6 text-2xl"
            disabled={isEmpty}
            onClick={() => setDialog('pay')}
          >
            Bayar
            <Kbd className="h-7 px-2 text-sm">F8</Kbd>
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" size="lg" disabled={isEmpty} onClick={() => void hold()}>
              Tahan <Kbd>F9</Kbd>
            </Button>
            <Button
              variant="secondary"
              size="lg"
              disabled={isEmpty}
              onClick={() => setDialog('cancel')}
              className="hover:bg-destructive-soft hover:text-destructive"
            >
              Batal <Kbd>Esc</Kbd>
            </Button>
          </div>

          {heldSales.length > 0 && (
            <button
              type="button"
              onClick={() => setDialog('held')}
              data-testid="held-notice"
              className="flex items-center gap-3 rounded-[20px] border border-warning-border bg-warning-soft px-5 py-4 text-left text-warning-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-primary-soft"
            >
              <PauseCircle className="size-6 shrink-0" aria-hidden />
              <span>
                <span className="block font-semibold">{heldSales.length} transaksi ditahan</span>
                <span className="block text-sm">
                  {earlierHeld > 0 ? `${earlierHeld} dari kemarin · ` : ''}Klik untuk melihat
                </span>
              </span>
            </button>
          )}
        </aside>
      </main>

      <footer className="flex h-11 shrink-0 items-center gap-1 border-t border-border px-6">
        {FOOTER_KEYS.map(({ key, label, path }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              if (path) navigate(path);
              else if (key === 'F2') focusSearch();
              else if (key === 'F8' && !isEmpty) setDialog('pay');
              else if (key === 'F9') void hold();
              else if (key === 'Esc' && !isEmpty) setDialog('cancel');
            }}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Kbd>{key}</Kbd>
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDialog('kasbon-payment')}
          className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold text-warning-foreground hover:bg-warning-soft"
        >
          Bayar kasbon
        </button>
      </footer>

      <AddProductDialog
        product={adding}
        onDone={(result) => {
          if (adding) finishAdd(adding, result);
        }}
        onCancel={() => setAdding(null)}
        onClosed={focusSearch}
      />
      <AddProductDialog
        product={editing?.product ?? null}
        initial={editing?.initial}
        onDone={(result) => {
          if (editing) finishEdit(editing.key, result);
        }}
        onCancel={() => setEditing(null)}
        onClosed={focusSearch}
      />
      <PayDialog
        open={dialog === 'pay'}
        saleId={saleId}
        existingNumber={saleNumber}
        onNumberReserved={setSaleNumber}
        total={totals.total}
        lines={saleLines(cart)}
        customer={customer}
        onCustomerChange={setCustomer}
        onClose={() => setDialog(null)}
        onTotalChanged={() => void refreshCart()}
        onPaid={({ sale, warnings }) => {
          setDialog(null);
          resetCart();
          setCompleted(sale);
          for (const w of warnings) {
            toast.warning(`Stok ${w.productName} sekarang minus (${w.stock} ${w.baseUnit}).`);
          }
        }}
        onClosed={focusSearch}
      />
      <ReceiptPromptDialog
        doc={
          completed?.number ? { kind: 'sale', id: completed.id, number: completed.number } : null
        }
        title="Transaksi selesai"
        summary={
          completed &&
          (completed.debtAmount > 0 ? (
            <div className="space-y-2">
              <AmountBlock
                label="Kasbon"
                amount={formatRupiah(completed.debtAmount)}
                tone="kasbon"
                testId="sale-kasbon"
              />
              <p className="text-muted-foreground">
                Sisa kasbon {completed.customerName}:{' '}
                <span className="font-semibold text-warning-foreground tabular-nums">
                  {formatRupiah(completed.customerBalanceAfter ?? 0)}
                </span>
              </p>
            </div>
          ) : (
            <AmountBlock
              label={completed.total < 0 ? 'Pengembalian' : 'Kembalian'}
              amount={formatRupiah(completed.changeAmount)}
              tone="change"
              testId="change-amount"
            />
          ))
        }
        onClose={() => setCompleted(null)}
        onClosed={focusSearch}
      />
      <CustomerPaymentDialog
        open={dialog === 'kasbon-payment'}
        onClose={() => setDialog(null)}
        onPaid={(payment) => {
          setDialog(null);
          setPaidKasbon(payment);
        }}
        onClosed={focusSearch}
      />
      <ReceiptPromptDialog
        doc={paidKasbon ? { kind: 'payment', id: paidKasbon.id, number: paidKasbon.number } : null}
        title="Kasbon dibayar"
        summary={paidKasbon && <PaymentSummary payment={paidKasbon} />}
        onClose={() => setPaidKasbon(null)}
        onClosed={focusSearch}
      />
      <HeldSalesDialog
        open={dialog === 'held'}
        heldSales={heldSales}
        cartEmpty={isEmpty}
        onResume={(sale) => void resume(sale)}
        onDelete={(sale) => void deleteHeld(() => api.deleteHeldSale(sale.id))}
        onDeleteEarlier={() =>
          void deleteHeld(() => api.deleteHeldSalesBefore(localDate(new Date())))
        }
        onClose={() => setDialog(null)}
        onClosed={focusSearch}
      />
      <SaleCustomerDialog
        open={dialog === 'customer'}
        customer={customer}
        onPick={(picked) => {
          setCustomer(picked);
          setDialog(null);
        }}
        onClose={() => setDialog(null)}
        onClosed={focusSearch}
      />
      <ImportSaleDialog
        open={dialog === 'import'}
        onClose={() => setDialog(null)}
        onClosed={focusSearch}
        onImport={importSale}
      />
      <ConfirmDialog
        open={dialog === 'cancel'}
        title="Batalkan transaksi?"
        description="Semua barang di keranjang akan dihapus."
        confirmLabel="Ya, batalkan"
        destructive
        onConfirm={() => {
          resetCart();
          setDialog(null);
        }}
        onCancel={() => setDialog(null)}
        onClosed={focusSearch}
      />
    </div>
  );
}
