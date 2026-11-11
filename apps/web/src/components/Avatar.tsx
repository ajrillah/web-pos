import { cn } from '../lib/utils';

/** A user's profile picture, or the initial of their name on `primary-soft` when they have none. */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src: string | null;
  /** Size and text size, e.g. `size-10 text-base`. */
  className?: string;
}) {
  return src ? (
    <img
      src={src}
      alt=""
      data-avatar="photo"
      className={cn('shrink-0 rounded-full object-cover', className)}
    />
  ) : (
    <span
      aria-hidden
      data-avatar="initial"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-bold text-primary',
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
