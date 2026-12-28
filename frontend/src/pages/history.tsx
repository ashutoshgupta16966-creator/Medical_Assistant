import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileImage,
  Filter,
  ScanLine,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import type { ScanAnalysis } from '@workspace/api-client-react';
import type { ScanRecord } from '@/pages/home';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface HistoryProps {
  history: ScanRecord[];
  onDeleteHistory: (id: string) => void;
}

function statusMeta(status: ScanAnalysis['expiryStatus']) {
  if (status === 'danger') {
    return {
      label: 'Danger — Replace Now',
      className: 'border-[var(--danger-line)] bg-[var(--danger-bg)] text-[var(--danger-ink)]',
      Icon: TriangleAlert,
    };
  }
  if (status === 'soon') {
    return {
      label: 'Use Soon',
      className: 'border-[var(--warn-line)] bg-[var(--warn-bg)] text-[var(--warn-ink)]',
      Icon: Clock3,
    };
  }
  if (status === 'safe') {
    return {
      label: 'Safe to Use',
      className: 'border-[var(--safe-line)] bg-[var(--safe-bg)] text-[var(--safe-ink)]',
      Icon: CheckCircle2,
    };
  }
  return {
    label: 'Expiry unknown',
    className: 'border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]',
    Icon: FileImage,
  };
}

export function History({ history, onDeleteHistory }: HistoryProps) {
  const [pendingDelete, setPendingDelete] = useState<ScanRecord | null>(null);
  const [familyFilter, setFamilyFilter] = useState('All');
  const familyMembers = useMemo(
    () => ['All', ...Array.from(new Set(history.map((record) => record.familyMember || 'Myself')))],
    [history],
  );
  const filteredHistory =
    familyFilter === 'All'
      ? history
      : history.filter((record) => (record.familyMember || 'Myself') === familyFilter);

  return (
    <div className="mx-auto max-w-[880px]">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-7 sm:flex-row sm:items-end">
        <div>
          <Link
            href="/"
            className="focus-ring mb-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)]"
            data-testid="link-back-to-scan"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to scanner
          </Link>
          <h1 className="font-display text-[28px] font-bold leading-[1.15] tracking-[-0.03em] text-[var(--ink)] sm:text-[36px]">
            Recent scans
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[var(--ink-muted)]">
            Medicines and reports checked during this session. Everything clears when you close the app.
          </p>
        </div>

        <Link
          href="/"
          className="focus-ring flex min-h-[46px] items-center justify-center gap-2 self-start rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)] sm:self-end"
          data-testid="link-start-new-scan"
        >
          <ScanLine size={16} aria-hidden="true" />
          Scan another
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {history.length === 0 ? (
        <div className="card-surface rounded-[20px] px-6 py-14 text-center sm:px-10">
          <div
            className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
            aria-hidden="true"
          >
            <ScanLine size={24} strokeWidth={1.8} />
          </div>
          <h2 className="font-display text-xl font-bold text-[var(--ink)]">
            Nothing here yet
          </h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[var(--ink-muted)]">
            Your analyzed medicine strips and lab reports will appear here during this session.
          </p>
          <Link
            href="/"
            className="focus-ring mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)]"
            data-testid="link-empty-start-scan"
          >
            Start a scan
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          <div className="card-surface mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-muted)]">
              <Filter size={14} className="text-[var(--brand)]" aria-hidden="true" />
              Show scans for
            </div>
            <select
              value={familyFilter}
              onChange={(event) => setFamilyFilter(event.target.value)}
              className="focus-ring min-h-[38px] rounded-lg border border-[var(--line-control)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]"
              aria-label="Filter scans by family member"
              data-testid="select-history-family-filter"
            >
              {familyMembers.map((member) => (
                <option key={member} value={member}>
                  {member}
                </option>
              ))}
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <div
              className="rounded-[14px] border border-dashed border-[var(--line-control)] bg-[var(--surface-card)] px-6 py-10 text-center text-sm text-[var(--ink-muted)]"
              data-testid="empty-family-filter"
            >
              No scans saved for {familyFilter} yet.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredHistory.map((record) => {
                const meta = statusMeta(record.analysis.expiryStatus);
                const StatusIcon = meta.Icon;
                return (
                  <article
                    key={record.id}
                    className="card-surface grid gap-4 rounded-[16px] p-4 sm:grid-cols-[84px_1fr_auto] sm:items-center sm:p-5"
                    data-testid={`card-history-scan-${record.id}`}
                  >
                    <div className="h-[84px] w-full overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--surface-subtle)] sm:w-[84px]">
                      <img
                        src={record.image.dataUrl}
                        alt="Scanned image"
                        className="h-full w-full object-cover"
                        data-testid={`img-history-scan-${record.id}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-soft-ink)]">
                          {record.analysis.category === 'lab_report'
                            ? 'Lab report'
                            : record.analysis.category === 'medicine'
                            ? 'Medicine'
                            : 'Needs review'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                        >
                          <StatusIcon size={12} aria-hidden="true" />
                          {meta.label}
                        </span>
                      </div>
                      <h2
                        className="truncate font-display text-lg font-bold text-[var(--ink)]"
                        data-testid={`text-history-name-${record.id}`}
                      >
                        {record.analysis.nameEnglish || 'Unidentified scan'}
                      </h2>
                      {record.analysis.nameHindi && (
                        <p className="mt-0.5 truncate text-sm text-[var(--ink-muted)]">
                          {record.analysis.nameHindi}
                        </p>
                      )}
                      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-muted)]">
                        <span className="flex items-center gap-1.5">
                          <CalendarDays size={13} aria-hidden="true" />
                          {new Date(record.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}{' '}
                          at{' '}
                          {new Date(record.createdAt).toLocaleTimeString('en-IN', {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </span>
                        <span className="font-semibold text-[var(--brand-soft-ink)]">
                          For: {record.familyMember || 'Myself'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDelete(record)}
                        className="focus-ring flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--danger-line)] bg-[var(--danger-bg)] text-[var(--danger-ink)] transition-colors hover:opacity-85"
                        aria-haspopup="dialog"
                        aria-label={`Delete ${record.analysis.nameEnglish || 'scan'}`}
                        data-testid={`button-delete-history-${record.id}`}
                      >
                        <Trash2 size={16} />
                      </button>
                      <Link
                        href="/"
                        className="focus-ring flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line-control)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)]"
                        data-testid={`link-history-scan-again-${record.id}`}
                      >
                        Scan again
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="mt-6 flex items-center gap-2 rounded-[14px] border border-[var(--warn-line)] bg-[var(--warn-bg)] px-4 py-3 text-xs font-medium text-[var(--warn-ink)]">
        <FileImage size={14} className="shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
        Images and results are kept only for this session.
      </div>

      <AlertDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogContent className="rounded-[20px] border border-[var(--line)] bg-[var(--surface-card)] text-[var(--ink)]">
          <AlertDialogHeader>
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger-bg)] text-[var(--danger-ink)] sm:mx-0">
              <AlertTriangle size={20} aria-hidden="true" />
            </div>
            <AlertDialogTitle className="font-display text-lg font-bold text-[var(--ink)]">
              Delete this scan?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-[var(--ink-muted)]">
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="focus-ring border-[var(--line-control)] bg-[var(--surface-card)] text-[var(--ink)] hover:bg-[var(--surface-hover)]">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) onDeleteHistory(pendingDelete.id);
                setPendingDelete(null);
              }}
              className="focus-ring bg-[var(--danger-action)] text-white hover:bg-[var(--danger-action-hover)]"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
