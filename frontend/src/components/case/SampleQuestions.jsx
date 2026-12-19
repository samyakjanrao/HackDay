import { CornerDownRight } from 'lucide-react';

export default function SampleQuestions({ questions = [], onPick, disabled = false }) {
  if (!questions.length) return null;

  return (
    <section aria-label="Sample questions" className="mt-5">
      <div className="eyebrow mb-2.5">Try asking</div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {questions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onPick(q)}
            className="group flex items-start justify-between gap-3 rounded-[12px] border border-hairline bg-surface px-3.5 py-2.5 text-left text-[13.5px] leading-[19px] text-ink-900 transition-colors duration-150 hover:border-hairline-strong hover:bg-accent-soft disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <span className="min-w-0 flex-1">{q}</span>
            <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400 transition-colors group-hover:text-accent" />
          </button>
        ))}
      </div>
    </section>
  );
}
