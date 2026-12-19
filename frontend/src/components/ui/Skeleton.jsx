import clsx from 'clsx';

export default function Skeleton({ className }) {
  return <div aria-hidden="true" className={clsx('fq-skeleton rounded-[6px]', className)} />;
}
