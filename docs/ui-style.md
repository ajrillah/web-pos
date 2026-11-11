# TOKO PODOMORO — UI Style ("Blue Elegan")

Source of truth for how the web app looks. Behaviour and keyboard rules: `docs/design.md` sections 6-8 and the `cashier-ui` skill. Light and dark theme; toggle lives on the Pengaturan screen ("Tema": Terang / Gelap).

## 1. Color tokens

CSS variables in `apps/web/src/index.css` (shadcn naming), exposed to Tailwind via `@theme inline` (`bg-primary`, `text-muted-foreground`, ...). Never hard-code hex values or Tailwind palette colors (`slate-*`, `red-*`) in components.

| Token | Value | Use |
|---|---|---|
| `--background` | `#F3F6F6` | Page background, header (no colored bar) |
| `--card`, `--popover` | `#FFFFFF` | Cards, dialogs, menus |
| `--foreground` | `#0B2422` | Body text |
| `--muted-foreground` | `#50605F` | Secondary text, labels |
| `--subtle-foreground` | `#607070` | Tertiary text: hints, captions, placeholders |
| `--faint` | `#8D9B9A` | Non-text only: decorative icons, disabled borders |
| `--border`, `--input` | `#D8E1E0` | Borders, input outlines |
| `--muted`, `--secondary` | `#EEF3F2` | Secondary buttons, tab track, hover |
| `--primary` | `#1E40AF` | Primary action, focus border, active nav, key labels |
| `--primary-hover` | `#1E3A8A` | Hover state for primary buttons/controls |
| `--primary-light` | `#3B82F6` | Lighter accent variant, available where a lighter primary tint is needed |
| `--primary-foreground` | `#FFFFFF` | Text on primary |
| `--primary-soft` | `#DBEAFE` | Focus halo, blue badges, active nav fill |
| `--selected` | `#EEF6F5` | Selected / newest table row |
| `--destructive` | `#B42318` | Void, cancel, negative numbers, errors (soft bg `#FDECEA`) |
| `--warning` | `#D4A72C` | Gold fill/dot/border accent; text on it is `--foreground` |
| `--warning-foreground` | `#7A5A12` | Warning text (soft bg `#FBF4E2`, border `#F1E3BD`) |
| `--success` | `#15803D` | Paid, change amount (soft bg `#EDF7F0`) |

### Meaning (never reuse a color for another meaning)

- **Blue** (primary): only primary action, focus, active navigation, key labels. Not for status.
- **Green**: paid, change (kembalian). Not for "active" or generic success chrome; confirmations use toasts.
- **Red**: void, cancel, negative stock/amounts, errors.
- **Gold**: held sales (ditahan), kasbon, warnings, temporary PIN, PIN-gated hints.
- Anything else is neutral (foreground / muted / border).

### Contrast (WCAG AA, text >= 4.5:1)

Checked for every text token on `background`, `card`, `muted`, and `selected`:

- `foreground` >= 14.5, `muted-foreground` >= 5.9, `primary` >= 7.8, `destructive` >= 5.9, `warning-foreground` >= 5.7, white on `primary` 8.7, on `destructive` 6.6, on `success` 5.0.
- `subtle-foreground` was specified as `#6C7C7B` (4.37 on white, 3.90 on muted: fails). Darkened to `#607070` (>= 4.63). Do not use it on `primary-soft`.
- `success` text only on `card`, `background`, or its soft bg (4.58-5.02); it fails on `muted` (4.48).
- `faint` (2.9 max) and `warning` gold (2.2) are never text colors.
- `<Kbd>` tints its own text color at 10%: `muted-foreground` passes (>= 5.1), `subtle-foreground` does not (4.1). Use `muted-foreground` or `primary-foreground` text on key hints.
- Focus: `primary-soft` alone is 1.2:1 against white, so focus is a `primary` border plus a 3px `primary-soft` halo.

### Dark theme

Toggled by setting `data-theme="dark"` on `<html>` (`apps/web/src/theme/theme.ts`), persisted in `localStorage` under `"theme"`, applied before first paint to avoid a flash. Toggle buttons ("Terang" / "Gelap") are on every Pengaturan tab. All components reference the CSS variable tokens, so switching the attribute is enough — no component-level dark-mode branching.

| Token | Value | Use |
|---|---|---|
| `--background` | `#0F172A` | Page background |
| `--card`, `--popover` | `#1E293B` | Cards, dialogs, menus |
| `--foreground`, `--card-foreground`, `--popover-foreground` | `#E2E8F0` | Body text |
| `--muted-foreground` | `#94A3B8` | Secondary text, labels |
| `--subtle-foreground` | `#8594AA` | Tertiary text: hints, captions, placeholders |
| `--faint` | `#64748B` | Non-text only: decorative icons, disabled borders |
| `--border`, `--input` | `#334155` | Borders, input outlines |
| `--muted`, `--secondary`, `--accent` | `#16202F` | Secondary buttons, tab track, hover |
| `--primary`, `--ring` | `#3B82F6` | Primary action, focus border, active nav, key labels (the light theme's `--primary-light`, promoted for contrast against the dark background) |
| `--primary-hover` | `#2563EB` | Hover state for primary buttons/controls |
| `--primary-light` | `#60A5FA` | Lighter accent variant |
| `--primary-foreground` | `#0F172A` | Text on primary (dark text — white fails AA on this lighter blue) |
| `--primary-soft` | `#1E3A5F` | Focus halo, blue badges, active nav fill |
| `--selected` | `#16232F` | Selected / newest table row |
| `--destructive` | `#F87171` (soft bg `#2A1412`) | Void, cancel, negative numbers, errors |
| `--warning` | `#D9AE3B` | Gold fill/dot/border accent |
| `--warning-foreground` | `#FBBF24` (soft bg `#3A2E10`, border `#5C4A1E`) | Warning text |
| `--success` | `#4ADE80` (soft bg `#112E1D`) | Paid, change amount |

Contrast (WCAG AA, text >= 4.5:1), checked against `background`, `card`, and `muted`: `foreground` ~14.5, `muted-foreground` 5.7-7.0, `primary` border/large-text use only (foreground-on-primary ~4.9, the floor — do not add a smaller text use of this pairing), `destructive` foreground-on-destructive ~6.5, `warning-foreground` on `warning-soft`/`card` ~8, `success` foreground-on-success ~10. `faint` and `warning` gold remain non-text, as in light theme.

## 2. Typography

- **Plus Jakarta Sans** (UI) and **JetBrains Mono** (product codes, TRX numbers, usernames, key hints, recovery codes). Bundled with `@fontsource-variable/*`; never Google Fonts or a CDN (the app is offline).
- `tabular-nums` on every money and quantity (`.num` utility or `tabular-nums`). Money right-aligned in tables.
- Scale:
  - Body 15-16px (`text-[15px]` default, `text-base`).
  - Table rows 17-18px (`text-[17px]`).
  - Cashier total 52px, weight 600-700, letter-spacing `-0.03em`.
  - Labels: 11-12px uppercase, tracking `0.1em`, `muted-foreground` (`.label-caps`).
- Page titles 24-28px semibold, `-0.02em`.

## 3. Shape and depth

- Radius: cards/dialogs 22-24px (`rounded-card`), inputs/buttons 16-20px (`rounded-control`), table rows 14px (`rounded-row`), pills/badges full.
- One shadow (`shadow-card`): `0 1px 3px rgba(11,36,34,.05), 0 12px 32px -18px rgba(11,36,34,.18)`.
- Tables: no grid lines. Header is small caps text, no fill. Rows are rounded blocks that tint on hover (`muted`) and selection (`selected`).
- App header blends into `background`; no colored bars. Cards sit on `background`.

## 4. Components

- shadcn/ui, copied by hand into `apps/web/src/components/ui/` (Radix via the `radix-ui` package), restyled to these tokens. Relative imports (no `@/` alias); `cn()` in `src/lib/utils.ts`.
- Present: button, input, label, dialog, select, tabs, badge, card, table, sonner, tooltip. Add others only when a feature needs them.
- Icons: `lucide-react`, 18-20px, stroke 2; decorative icons `aria-hidden`.
- Toasts: `sonner` (`toast.success` for confirmations). Errors that block a form stay inline (`role="alert"`).
- Data tables: TanStack Table (`@tanstack/react-table`) rendered with the `table` component.
- Buttons: `default` (blue) for the one primary action per view; `secondary`, `outline`, `ghost` otherwise; `destructive` only for void/cancel/deactivate.
- Key hints: `<Kbd>` (JetBrains Mono, `muted` pill), e.g. `F8` inside the Bayar button.
- Dialogs: mark the element that should get focus on open with `data-autofocus` (Radix otherwise focuses the first focusable element); confirm dialogs use `ConfirmDialog`.

## 5. Locked layout

Target: desktop only, minimum 1366x768. Nothing may require horizontal scrolling at that size.

### Kasir (Stage 3)
- Full screen, no sidebar.
- Top bar: logo + store name, date, current user, lock icon (Ctrl+L).
- Left column:
  - Search, 60px tall, `F2` badge inside. It takes the full width of the column (MS9); the only thing beside it is the 60px icon-only "Impor nota" button (Upload icon, label in its tooltip and `aria-label`).
  - Cart table columns: no, name with `code · category` below, qty + unit, price, subtotal, remove.
  - Compact line: the product name is a button that opens the add/edit modal; the item note (uppercase) sits inline after the name in parentheses. No separate note row. The price cell is a read-only display (`Rp` + `/ <satuan>`); unit price, note, and the override itself are edited through the modal.
  - Newest row tinted `selected` with a "BARU" badge; a row resumed at a price that has since moved shows a gold "Harga berubah" badge.
- Right column, 384px:
  - Total card (MS9), top to bottom: pelanggan row (a full-width button: person icon, "Pelanggan" label, the customer name or "UMUM", the customer's kasbon in gold when they have one, and a blue "Ubah" hint; it opens the Pelanggan dialog), "No. Nota" (monospace, "—" while the cart is empty), "Total Item: N" (line count), TOTAL (52px). Subtotal and pembulatan are not shown; the total is already rounded.
  - Bayar button: 72px, blue, `F8`.
  - Tahan `F9` and Batal `Esc` buttons.
  - Held-sales notice (gold).
- Footer: key hints.

### Other pages
- Sidebar 232px with 8 items: Kasir `F1`, Riwayat `F6`, Barang `F3`, Stok `F4`, Pelanggan `F5`, Pemasok, Laporan, Pengaturan.
- Sidebar bottom: user card + Keluar.
- Avatar (MS9): a circle showing the user's profile picture (`object-cover`), or the initial of their name in `primary` on `primary-soft` when they have none. One `Avatar` component, used at 36px in the Kasir top bar, 40px in the sidebar user card, 56px on login tiles and the lock screen, and 96px on Profil Saya.
- PIN-gated items (Laporan; Pengaturan > Pengguna, Profil Toko, Cadangan Data) show a gold "PIN" hint for every user, owners included.
- Pengaturan opens on Ubah PIN, the first tab that needs no PIN.
- Sub-pages are tabs above the content (e.g. Pengaturan: Pengguna, Profil Toko, Ubah PIN, Profil Saya, Cadangan Data (owners only); Barang: Daftar, Kategori).
- Pengaturan > Profil Saya (MS9): one card with the 96px avatar beside the name and role, an "Unggah foto" / "Ganti foto" primary button, and an outline "Hapus foto" button once a picture is set.
- Pengaturan shows the app version in a muted footer below the tab content.
- `/` opens Kasir.

### Login and lock
- Login: user tiles (`GET auth/users`: id, display name, role of active users; no usernames) + 6-digit PIN pad; the keyboard also types digits; the sixth digit submits. One user skips the tiles.
- Lock screen (Ctrl+L, idle, or the Kunci buttons): same user only, with "Ganti pengguna" (logout).
- Owner approval: the same PIN pad in a dialog ("Persetujuan pemilik"); every user sees it when opening a PIN menu (owners too); cashiers also see it when an action needs the owner.

### Dialogs
- Centered, dim overlay (`foreground` at 40%), `rounded-card`.
- Enter = confirm, Esc = back. Focus is trapped; the first field is autofocused.
- Add / edit cart line dialog: sequential steps shown by a top indicator (jumlah -> satuan -> harga -> catatan). Each step is one field, auto-focused, Enter advances. Satuan is skipped when the product has one unit (which covers every bulk product). On a fresh add (MS5) jumlah always starts empty with no unit suffix beside the field - the unit shows in the label (bulk) or the helper line under the field (normal items) instead; editing an existing line still pre-fills it. The harga step shows the unit sell price as default, selects its whole value on focus so typing replaces it outright, and has `(dibulatkan)`-style helpers for the modal cost. The catatan step is uppercase while typing, has no placeholder text (MS5; the helper line below explains that empty + Enter skips). The dialog also serves edit mode (opened by clicking a cart line's name) with every field pre-filled and the submit button labelled "Simpan". Esc cancels at any step.
- Bayar dialog: sequential steps (total -> jumlah; kasbon when the amount falls short) with a title suffix like "Bayar · Jumlah". There is no pelanggan step (MS9): the customer comes from the Kasir total card, and only the kasbon step shows the `CustomerPicker`, when no customer is set yet. Total (MS5) shows the reserved nota number (monospace) above the chosen customer name (or UMUM); the dialog reserves the number as soon as it opens. Jumlah (MS5) shows one row per method - Tunai, Transfer bank, QRIS - each an amount field with its own icon and "Uang pas" quick button (fills what that field still needs); Tunai also shows the nearest banknote presets above what it still needs. A combined kembalian/kurang line below updates from all three fields together, in green once paid >= total. QRIS and transfer refuse amounts above the total (inline error naming the method). When the total is negative (MS5, a full return), the jumlah step instead shows one "Pengembalian" card in `destructive-soft` with the amount the store hands back, no payment fields. Kasbon shows the shortfall and the customer's new balance, with `Esc` going back to the jumlah step and keeping the chosen customer.
- Pelanggan dialog (MS9, Kasir): the shared `CustomerPicker` (search by name or phone; typing a name with no match offers "Tambah pelanggan baru"), "Tutup", and "Jadikan UMUM" when a customer is already picked. Picking closes the dialog and returns focus to the search box.
- Bayar kasbon dialog (MS6): no per-note list to tick. After picking (or being given) a customer, it shows the customer name and total kasbon in a `selected` card, then the same three amount rows as Bayar (Tunai, Transfer bank, QRIS, each with a "Lunas" quick button filling what that field still needs), a "Sisa kasbon setelah bayar" line, and "Kembalian" in green when cash overpays. Submitting always pays toward the customer's whole kasbon, oldest receivable first.
- Held sales (MS5): fullscreen, not a centered dialog or popover - a plain title bar ("Transaksi ditahan", no store branding) over a scrollable list. Each row shows the nota number (monospace, with a gold "kemarin" badge under it for sales from an earlier day) instead of the hold time, the customer name alone (or "UMUM", no "DRAFT" label), a "Lanjutkan" button, a printer button that downloads the draft nota, and a delete button. Warn (gold) when prices changed since the hold.

### Other locked decisions
- Opname runs per category session (Stage 7).
- Barang > form, satuan (MS1): the unit pyramid is one table, largest level first, with the columns Tkt, Satuan, Isi, Harga pokok, Harga jual, and a delete button that only the smallest level enables. Level 1 has "—" for Isi and the only editable Harga pokok; the levels below show their computed cost as text with "(dibulatkan)" under it when it was rounded up. Under each unit name sits its size in stock units (`= 200 Bungkus`). Two buttons add a level: "Tambah satuan lebih besar" (above) and "Tambah satuan lebih kecil" (below, disabled once the product has stock). "Satuan stok" is read-only and follows the smallest level. Products from before MS1 whose units are not a chain, and bulk products, keep the old flat unit table.
- Stock is shown as a multi-unit breakdown wherever a stock level appears (`1 Ball 19 Slop 6 Bungkus`); flat products keep `12 pcs`.
- Laporan: 8 tabs, one per report endpoint (summary, categories, products, stock value, cash, debts, losses, activity). Each tab has Simpan PDF / Simpan Excel. The Penjualan tab opens with a daily-omzet area chart above the per-day table: blue area with a soft vertical gradient (`primary` 45% at the top, 14% midway, 0% at the baseline), smooth bezier stroke in `primary`, dashed `border` grid lines (horizontal only), axis labels in short rupiah (`Rp 1,5jt`, `Rp 150rb`), and a hover tooltip in a `popover` card with the day label and exact amount. Fits the 1366px minimum width.
