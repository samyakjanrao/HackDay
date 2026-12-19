import { useEffect, useState } from 'react';
import Skeleton from '../ui/Skeleton.jsx';

export default function ThinkingState({ activeFileCount = 0 }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setStep((prev) => (prev + 1) % 3);
    }, 700);
    return () => clearInterval(timer);
  }, []);

  const labels = [
    `Searching ${activeFileCount} active ${activeFileCount === 1 ? 'file' : 'files'}…`,
    'Reading relevant passages…',
    'Checking every claim against a source…',
  ];

  return (
    <div aria-live="polite" className="mt-4 space-y-3">
      <p className="text-[13px] text-ink-500">{labels[step]}</p>
      <div className="space-y-2.5">
        <Skeleton className="h-[18px] w-full" />
        <Skeleton className="h-[18px] w-[92%]" />
        <Skeleton className="h-[18px] w-[68%]" />
      </div>
    </div>
  );
}
