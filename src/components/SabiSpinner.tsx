interface SabiSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'pine' | 'lime' | 'white' | 'slate';
  label?: string;
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<SabiSpinnerProps['size']>, string> = {
  sm: 'w-4 h-4 border-2',
  md: 'w-6 h-6 border-2',
  lg: 'w-9 h-9 border-[3px]',
};

const TONE_CLASS: Record<NonNullable<SabiSpinnerProps['tone']>, string> = {
  pine: 'border-pine-900/20 border-t-pine-900',
  lime: 'border-lime-brand/25 border-t-lime-brand',
  white: 'border-white/30 border-t-white',
  slate: 'border-slate-200 border-t-slate-700',
};

export function SabiSpinner({
  size = 'md',
  tone = 'slate',
  label = 'Loading',
  className = '',
}: SabiSpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-block rounded-full animate-spin motion-reduce:animate-none shrink-0 ${SIZE_CLASS[size]} ${TONE_CLASS[tone]} ${className}`}
    />
  );
}

interface SabiLoaderScreenProps {
  message?: string;
}

export function SabiLoaderScreen({
  message = 'Loading…',
}: SabiLoaderScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full bg-slate-50 flex flex-col items-center justify-center gap-3 px-6"
    >
      <SabiSpinner size="lg" tone="pine" label={message} />
      <p className="text-sm text-slate-600">{message}</p>
    </div>
  );
}
