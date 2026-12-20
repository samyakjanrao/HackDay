export default function ThinkingState() {
  return (
    <div aria-live="polite" className="space-y-3 py-1">
      <p className="small-text text-ink-400">Reviewing evidence…</p>
      <div className="max-w-[68ch] space-y-2.5">
        <div className="fq-skeleton h-[16px] w-full rounded-[6px]" />
        <div className="fq-skeleton h-[16px] w-[90%] rounded-[6px]" />
        <div className="fq-skeleton h-[16px] w-[66%] rounded-[6px]" />
      </div>
    </div>
  );
}
