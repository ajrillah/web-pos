import type { ComponentType, KeyboardEvent } from 'react';
import { NumberInput } from './NumberInput';
import { Button } from './ui/button';

/**
 * One payment-method row used by any multi-method amount step (Bayar, Bayar kasbon): icon,
 * amount field, and quick-fill buttons (docs/design.md 6.1.3, 6.7).
 */
export function AmountField({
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
