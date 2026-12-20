import clsx from 'clsx';

export default function Button({
  children,
  variant = 'secondary',
  size = 'md',
  className,
  disabled = false,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background-color,border-color,color,transform,opacity] duration-[140ms] ease-[var(--m-ease-out)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 disabled:active:scale-100 active:scale-[0.98]',
        size === 'sm' && 'h-[36px] rounded-[var(--r-sm)] px-3 text-[13px] leading-[18px]',
        size === 'md' && 'h-[44px] rounded-[var(--r-md)] px-4.5 text-[14.5px] leading-[20px]',
        size === 'icon' && 'h-[40px] w-[40px] rounded-full p-0 sm:h-[40px] sm:w-[40px]',
        variant === 'primary' &&
          'bg-accent font-semibold text-on-accent shadow-[var(--shadow-xs)] hover:-translate-y-px hover:bg-accent-hover',
        variant === 'secondary' &&
          'border border-hairline-strong bg-surface text-ink-900 hover:bg-[var(--bg-hover)]',
        variant === 'ghost' &&
          'border border-transparent bg-transparent text-ink-700 hover:border-hairline hover:bg-[var(--bg-hover)] hover:text-ink-900',
        variant === 'danger' &&
          'border border-danger/25 bg-danger-soft text-danger hover:opacity-90',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
