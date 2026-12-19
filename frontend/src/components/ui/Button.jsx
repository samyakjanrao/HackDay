import clsx from 'clsx';

const VARIANTS = {
  primary:
    'bg-accent text-white hover:bg-accent-hover border border-transparent disabled:opacity-45 disabled:hover:bg-accent',
  secondary:
    'bg-surface text-ink-900 border border-hairline-strong hover:bg-sunken disabled:opacity-45',
  ghost:
    'bg-transparent text-ink-700 border border-transparent hover:bg-ink-900/5 hover:text-ink-900 disabled:opacity-40',
  danger:
    'bg-danger-soft text-danger border border-danger/20 hover:bg-danger/10 disabled:opacity-45',
};

const SIZES = {
  sm: 'h-8 px-2.5 text-[13px] gap-1.5 rounded-[8px]',
  md: 'h-9 px-3.5 text-[14px] gap-2 rounded-[8px]',
  icon: 'h-8 w-8 p-0 rounded-[8px] justify-center',
};

export default function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center font-medium transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed select-none',
        VARIANTS[variant] || VARIANTS.secondary,
        SIZES[size] || SIZES.md,
        className,
      )}
      {...props}
    />
  );
}
