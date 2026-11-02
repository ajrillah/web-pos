import { cn } from '../lib/utils';

/** Logo + store name. The store name becomes a setting (`store_name`) in Stage 5. */
export function BrandMark({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-3 whitespace-nowrap', className)}>
      <img
        src="/logo.svg"
        alt=""
        aria-hidden
        className={cn('shrink-0', compact ? 'size-9' : 'size-10')}
      />
      <span className="leading-tight">
        <span
          className={cn('block font-bold', compact ? 'text-sm' : 'text-[15px] tracking-[0.04em]')}
        >
          TOKO PODOMORO
        </span>
        <span className="label-caps block text-[10px]">Kasir toko kelontong</span>
      </span>
    </div>
  );
}
