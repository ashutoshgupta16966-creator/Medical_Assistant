import { AlertCircle, ArrowLeft } from 'lucide-react';
import { Link } from 'wouter';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16">
      <div className="card-surface rounded-[20px] p-6 text-center sm:p-8">
        <span
          className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--danger-bg)] text-[var(--danger-ink)]"
          aria-hidden="true"
        >
          <AlertCircle className="h-6 w-6" />
        </span>
        <h1 className="font-display text-2xl font-bold text-[var(--ink)]">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          That page is not available. Return to the scanner to continue.
        </p>
        <Link
          href="/"
          className="focus-ring mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to home
        </Link>
      </div>
    </div>
  );
}
