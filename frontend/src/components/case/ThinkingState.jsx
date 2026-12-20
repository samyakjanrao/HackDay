export default function ThinkingState() {
  return (
    <div aria-live="polite" className="m-state-fade space-y-3 py-1">
      <div className="flex items-center gap-2">
        <p className="small-text text-ink-400">Reviewing evidence…</p>
        <span aria-hidden="true" className="inline-flex items-center gap-1">
          <span className="m-breathe-dot" />
          <span className="m-breathe-dot" />
          <span className="m-breathe-dot" />
        </span>
      </div>
      <div className="max-w-[68ch] space-y-2.5">
        <div className="m-skeleton-cobalt w-[92%]" />
        <div className="m-skeleton-cobalt w-[78%]" />
        <div className="m-skeleton-cobalt w-[55%]" />
      </div>
    </div>
  );
}
