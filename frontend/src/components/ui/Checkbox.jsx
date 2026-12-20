import clsx from 'clsx';
import { Check } from 'lucide-react';

export default function Checkbox({
  checked,
  onChange,
  id,
  ariaLabel,
  className,
  disabled = false,
}) {
  return (
    <span
      className={clsx(
        'relative inline-flex h-4 w-4 shrink-0 items-center justify-center',
        className,
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-label={ariaLabel}
        className="peer absolute inset-0 m-0 h-4 w-4 cursor-pointer appearance-none rounded-[4px] border border-hairline-strong bg-surface transition-colors duration-150 checked:border-accent checked:bg-accent hover:border-ink-400 checked:hover:border-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Check
        aria-hidden="true"
        strokeWidth={2.75}
        className={clsx(
          'pointer-events-none h-2.5 w-2.5 text-on-accent transition-transform duration-150',
          checked ? 'scale-100' : 'scale-0',
        )}
      />
    </span>
  );
}
