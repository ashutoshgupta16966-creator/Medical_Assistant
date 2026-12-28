import {
  AlertCircle,
  BellRing,
  CalendarDays,
  Camera,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Info,
  RefreshCcw,
  ShieldCheck,
  TriangleAlert,
  UserRound,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScanAnalysis } from '@workspace/api-client-react';
import { useAnalyzeScan } from '@workspace/api-client-react';
import { HighlightedSpeechText, ReadAloudButton } from '@/components/read-aloud';
import { ScanUploader, type SelectedImage } from '@/components/scan-uploader';
import {
  useReadAloud,
  type AutoScrollGuard,
  type SpeechRange,
  type SpeechSegmentInput,
} from '@/hooks/use-read-aloud';
import {
  detectReminderFrequency,
  getNextReminderTimes,
  type ReminderFrequency,
} from '@/lib/reminders';

export interface ScanRecord {
  id: string;
  createdAt: string;
  image: SelectedImage;
  analysis: ScanAnalysis;
  familyMember?: string;
}

interface HomeProps {
  history: ScanRecord[];
  onAddHistory: (record: ScanRecord) => void;
  onUpdateHistory?: (id: string, patch: Partial<ScanRecord>) => void;
}

type SpeechLanguage = 'en-IN' | 'hi-IN';
const familyPresets = ['Myself', 'Papa', 'Mummy'];

const disclaimerEnglish =
  'This is AI-generated guidance, not a diagnosis. Please confirm with a doctor or pharmacist.';
const disclaimerHindi =
  'यह AI द्वारा बनाई गई जानकारी है, यह कोई निदान नहीं है। कृपया डॉक्टर या फार्मासिस्ट से पुष्टि करें।';

function formatDate(date: string | null, language: SpeechLanguage = 'en-IN') {
  if (!date) return language === 'hi-IN' ? 'उपलब्ध नहीं' : 'Not available';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.valueOf())) return date;
  return parsed.toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusMeta(status: ScanAnalysis['expiryStatus']) {
  if (status === 'danger') {
    return {
      label: 'Danger — Replace Now',
      className: 'border-[var(--danger-line)] bg-[var(--danger-bg)] text-[var(--danger-ink)]',
      dotClass: 'bg-[var(--danger-action)]',
      Icon: TriangleAlert,
    };
  }
  if (status === 'soon') {
    return {
      label: 'Use Soon',
      className: 'border-[var(--warn-line)] bg-[var(--warn-bg)] text-[var(--warn-ink)]',
      dotClass: 'bg-[var(--warn-icon)]',
      Icon: Clock3,
    };
  }
  if (status === 'safe') {
    return {
      label: 'Safe to Use',
      className: 'border-[var(--safe-line)] bg-[var(--safe-bg)] text-[var(--safe-ink)]',
      dotClass: 'bg-emerald-600 dark:bg-emerald-400',
      Icon: CheckCircle2,
    };
  }
  return {
    label: 'Expiry unknown',
    className: 'border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]',
    dotClass: 'bg-[var(--ink-muted)]',
    Icon: CircleHelp,
  };
}

function expiryLabelHindi(status: ScanAnalysis['expiryStatus']) {
  if (status === 'danger') return 'खत्म हो चुकी है — अभी बदलें';
  if (status === 'soon') return 'जल्द उपयोग करें';
  if (status === 'safe') return 'उपयोग के लिए सुरक्षित';
  return 'समाप्ति की जानकारी उपलब्ध नहीं';
}

function ResultValue({
  value,
  activeRange,
  autoScrollGuard,
  testId,
}: {
  value: string;
  activeRange: SpeechRange | null;
  autoScrollGuard?: AutoScrollGuard;
  testId?: string;
}) {
  const isUnavailable = /^(not available|not clearly visible|expiry unknown)/i.test(value.trim());
  return (
    <p className="text-[15px] leading-relaxed text-[var(--ink)]" data-testid={testId}>
      {isUnavailable ? (
        <span className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-card)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-muted)]">
          <HighlightedSpeechText
            as="span"
            text={value}
            activeRange={activeRange}
            autoScrollGuard={autoScrollGuard}
          />
        </span>
      ) : (
        <HighlightedSpeechText
          as="span"
          text={value}
          activeRange={activeRange}
          autoScrollGuard={autoScrollGuard}
        />
      )}
    </p>
  );
}

const SCAN_RESULT_SPEECH_ID = 'scan-result';

function buildResultCopy(analysis: ScanAnalysis, speechLanguage: SpeechLanguage, isSpeaking: boolean) {
  const isHindi = speechLanguage === 'hi-IN';
  if (isHindi) {
    return {
      category:
        analysis.category === 'lab_report'
          ? 'लैब रिपोर्ट'
          : analysis.category === 'medicine'
          ? 'दवा'
          : 'जांच आवश्यक',
      name: analysis.nameHindi || 'नाम स्पष्ट नहीं है',
      confidence: 'विश्वास',
      treats: analysis.treatsHindi || 'जानकारी स्पष्ट रूप से उपलब्ध नहीं है',
      treatsLabel: 'यह किसमें मदद करता है',
      usageLabel: 'कैसे उपयोग करें',
      usage: analysis.usageHindi || 'उपयोग की पुष्टि डॉक्टर या फार्मासिस्ट से करें।',
      dosageLabel: 'खुराक',
      dosage: analysis.dosageHindi || 'खुराक की पुष्टि डॉक्टर या फार्मासिस्ट से करें।',
      notes: analysis.notesHindi.length ? analysis.notesHindi : ['महत्वपूर्ण जानकारी उपलब्ध नहीं है।'],
      notesLabel: 'महत्वपूर्ण बातें',
      expiryCheck: 'समाप्ति जांच',
      expiryDate: 'समाप्ति तिथि',
      expiryGuidance: 'समाप्ति की जानकारी पैकेजिंग पर दी गई तारीख से जरूर मिलाएं।',
      expiryText: analysis.expiryLabelHindi || expiryLabelHindi(analysis.expiryStatus),
      disclaimer: disclaimerHindi,
      readAloud: isSpeaking ? 'रोकें' : 'सुनें',
      unknownTitle: 'इस तस्वीर को और साफ देखने की ज़रूरत है।',
      unknownBody: 'अच्छी रोशनी में लेबल या रिपोर्ट की साफ और करीब से ली गई तस्वीर फिर से अपलोड करें।',
    };
  }
  const expiry = statusMeta(analysis.expiryStatus);
  return {
    category:
      analysis.category === 'lab_report'
        ? 'Lab report'
        : analysis.category === 'medicine'
        ? 'Medicine'
        : 'Needs review',
    name: analysis.nameEnglish || 'We could not identify this yet',
    confidence: 'confidence',
    treats: analysis.treatsEnglish || 'Not available',
    treatsLabel: 'What it helps with',
    usageLabel: 'How to use',
    usage: analysis.usage || 'Not available',
    dosageLabel: 'Dosage',
    dosage: analysis.dosage || 'Not available — ask a professional',
    notes: analysis.notes.length ? analysis.notes : ['No important notes available.'],
    notesLabel: 'Important notes',
    expiryCheck: 'Expiry check',
    expiryDate: 'Expiry date',
    expiryGuidance: 'Always confirm the printed expiry date directly on the medicine pack.',
    expiryText: expiry.label,
    disclaimer: disclaimerEnglish,
    readAloud: isSpeaking ? 'Stop' : 'Read aloud',
    unknownTitle: 'This image needs a closer look.',
    unknownBody: 'Try a brighter, sharper photo with the full label or lab values in frame.',
  };
}

function buildResultSpeechSegments(
  analysis: ScanAnalysis,
  speechLanguage: SpeechLanguage,
): SpeechSegmentInput[] {
  const content = buildResultCopy(analysis, speechLanguage, false);
  if (analysis.category === 'unknown') {
    return [
      { key: 'name', text: content.name },
      { key: 'unknown-title', text: content.unknownTitle },
      { key: 'unknown-body', text: content.unknownBody },
    ];
  }
  return [
    { key: 'name', text: content.name },
    { key: 'treats', text: content.treats },
    { key: 'usage', text: content.usage },
    { key: 'dosage', text: content.dosage },
    ...content.notes.slice(0, 3).map((note, index) => ({ key: `note-${index}`, text: note })),
    { key: 'expiry', text: content.expiryText },
  ];
}

function ResultCard({
  analysis,
  image,
  speechLanguage,
  isSpeaking,
  isLoading,
  getSegmentRange,
  autoScrollGuard,
  onLanguageChange,
  onReadAloud,
  familyMember,
  onFamilyMemberChange,
}: {
  analysis: ScanAnalysis;
  image: SelectedImage;
  speechLanguage: SpeechLanguage;
  isSpeaking: boolean;
  isLoading: boolean;
  getSegmentRange: (segmentKey: string) => SpeechRange | null;
  autoScrollGuard: AutoScrollGuard;
  onLanguageChange: (language: SpeechLanguage) => void;
  onReadAloud: () => void;
  familyMember: string;
  onFamilyMemberChange: (value: string) => void;
}) {
  const expiry = statusMeta(analysis.expiryStatus);
  const ExpiryIcon = expiry.Icon;
  const confidence = Math.round(Math.max(0, Math.min(1, analysis.confidence || 0)) * 100);
  const isUnknown = analysis.category === 'unknown';
  const content = buildResultCopy(analysis, speechLanguage, isSpeaking);

  return (
    <section
      className="card-surface rise-in overflow-hidden rounded-[20px]"
      data-testid="card-analysis-result"
      data-print-result
    >
      {/* Header row */}
      <div className="border-b border-[var(--line)] bg-[var(--surface-subtle)]/70 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 gap-4">
            <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--surface-card)] p-1">
              <img
                src={image.dataUrl}
                alt="Analyzed scan"
                className="h-full w-full rounded-[10px] object-cover"
                data-testid="img-analyzed-scan"
              />
            </div>
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-soft-ink)]">
                  {content.category}
                </span>
                {confidence > 0 && (
                  <span className="text-xs font-medium text-[var(--ink-muted)]">
                    {confidence}% {content.confidence}
                  </span>
                )}
              </div>
              <h2
                className="font-display break-words text-2xl font-bold leading-snug tracking-[-0.02em] text-[var(--ink)]"
                data-testid="text-analysis-name"
              >
                <HighlightedSpeechText
                  as="span"
                  text={content.name}
                  activeRange={getSegmentRange('name')}
                  autoScrollGuard={autoScrollGuard}
                />
              </h2>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2" data-print-hide>
            <ReadAloudButton
              isSpeaking={isSpeaking}
              isLoading={isLoading}
              onClick={onReadAloud}
              variant="pill"
              label={content.readAloud}
              ariaLabel={isSpeaking ? 'Stop read aloud' : 'Read aloud'}
              testId="button-read-aloud"
            />
            <div
              className="flex items-center rounded-xl border border-[var(--line)] bg-[var(--surface-card)] p-1"
              role="group"
              aria-label="Read aloud language"
            >
              <button
                type="button"
                onClick={() => onLanguageChange('en-IN')}
                className={`focus-ring min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                  speechLanguage === 'en-IN'
                    ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
                aria-pressed={speechLanguage === 'en-IN'}
                aria-label="Read aloud in English"
                data-state={speechLanguage === 'en-IN' ? 'on' : 'off'}
                data-testid="button-language-english"
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('hi-IN')}
                className={`focus-ring min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                  speechLanguage === 'hi-IN'
                    ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
                aria-pressed={speechLanguage === 'hi-IN'}
                aria-label="Read aloud in Hindi"
                data-state={speechLanguage === 'hi-IN' ? 'on' : 'off'}
                data-testid="button-language-hindi"
              >
                हिंदी
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      {isUnknown ? (
        <div className="p-5 sm:p-6">
          <div className="flex gap-3 rounded-[14px] border border-[var(--warn-line)] bg-[var(--warn-bg)] p-4 text-sm text-[var(--warn-ink)]">
            <AlertCircle size={19} className="mt-0.5 shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
            <div>
              <HighlightedSpeechText
                text={content.unknownTitle}
                activeRange={getSegmentRange('unknown-title')}
                autoScrollGuard={autoScrollGuard}
                className="font-bold"
              />
              <HighlightedSpeechText
                text={content.unknownBody}
                activeRange={getSegmentRange('unknown-body')}
                autoScrollGuard={autoScrollGuard}
                className="mt-1 leading-relaxed"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-[1fr_256px]">
          <div className="space-y-4 p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
                <p className="mb-1.5 text-xs font-bold text-[var(--brand-soft-ink)]">
                  {content.treatsLabel}
                </p>
                <HighlightedSpeechText
                  text={content.treats}
                  activeRange={getSegmentRange('treats')}
                  autoScrollGuard={autoScrollGuard}
                  className="font-display text-base font-bold leading-snug text-[var(--ink)]"
                  testId="text-analysis-treats"
                />
              </div>

              <div className="rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
                <p className="mb-1.5 text-xs font-bold text-[var(--ink-muted)]">
                  {content.usageLabel}
                </p>
                <ResultValue
                  value={content.usage}
                  activeRange={getSegmentRange('usage')}
                  autoScrollGuard={autoScrollGuard}
                  testId="text-analysis-usage"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
                <p className="mb-1.5 text-xs font-bold text-[var(--ink-muted)]">
                  {content.dosageLabel}
                </p>
                <ResultValue
                  value={content.dosage}
                  activeRange={getSegmentRange('dosage')}
                  autoScrollGuard={autoScrollGuard}
                  testId="text-analysis-dosage"
                />
              </div>

              {content.notes.length > 0 && (
                <div className="rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
                  <p className="mb-1.5 text-xs font-bold text-[var(--ink-muted)]">
                    {content.notesLabel}
                  </p>
                  <ul className="space-y-1.5 text-[15px] leading-relaxed text-[var(--ink)]">
                    {content.notes.slice(0, 3).map((note, index) => (
                      <li key={`${note}-${index}`} className="flex gap-2">
                        <span
                          className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand)]"
                          aria-hidden="true"
                        />
                        <HighlightedSpeechText
                          as="span"
                          text={note}
                          activeRange={getSegmentRange(`note-${index}`)}
                          autoScrollGuard={autoScrollGuard}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Expiry aside */}
          <aside className="border-t border-[var(--line)] bg-[var(--surface-subtle)]/55 p-5 sm:p-6 md:border-l md:border-t-0">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              {content.expiryCheck}
            </p>
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold ${expiry.className}`}
              data-testid="status-expiry"
            >
              <ExpiryIcon size={16} className="shrink-0" aria-hidden="true" />
              <HighlightedSpeechText
                as="span"
                text={content.expiryText}
                activeRange={getSegmentRange('expiry')}
                autoScrollGuard={autoScrollGuard}
              />
            </div>

            <div className="mt-5 flex items-start gap-2.5 text-sm">
              <CalendarDays size={16} className="mt-0.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <div>
                <p className="text-xs font-medium text-[var(--ink-muted)]">{content.expiryDate}</p>
                <p className="mt-0.5 font-bold text-[var(--ink)]" data-testid="text-expiry-date">
                  {formatDate(analysis.expiryDate, speechLanguage)}
                </p>
              </div>
            </div>

            <p className="mt-5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {content.expiryGuidance}
            </p>
          </aside>
        </div>
      )}

      {/* Save for family member */}
      <div
        className="flex flex-col gap-3 border-t border-[var(--line)] bg-[var(--surface-card)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
        data-print-hide
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-muted)]">
          <UserRound size={15} className="text-[var(--brand)]" aria-hidden="true" />
          Save this scan for
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={familyPresets.includes(familyMember) ? familyMember : 'Custom'}
            onChange={(event) =>
              onFamilyMemberChange(event.target.value === 'Custom' ? '' : event.target.value)
            }
            className="focus-ring min-h-[40px] rounded-xl border border-[var(--line-control)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ink)]"
            aria-label="Choose family member"
            data-testid="select-family-member"
          >
            {familyPresets.map((member) => (
              <option key={member} value={member}>
                {member}
              </option>
            ))}
            <option value="Custom">Custom name</option>
          </select>
          {!familyPresets.includes(familyMember) && (
            <input
              value={familyMember}
              onChange={(event) => onFamilyMemberChange(event.target.value)}
              placeholder="Family member name"
              aria-label="Custom family member name"
              className="focus-ring min-h-[40px] min-w-[150px] rounded-xl border border-[var(--line-control)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink)]"
              data-testid="input-custom-family-member"
            />
          )}
        </div>
      </div>

      {/* Amber Disclaimer */}
      <div className="flex items-start gap-2.5 border-t border-[var(--warn-line)] bg-[var(--warn-bg)] px-5 py-3.5 text-xs leading-relaxed text-[var(--warn-ink)] sm:px-6">
        <Info size={15} className="mt-0.5 shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
        <strong className="font-semibold">{content.disclaimer}</strong>
      </div>
    </section>
  );
}

function RecentMiniList({ history }: { history: ScanRecord[] }) {
  if (!history.length) return null;
  return (
    <section className="mt-7">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
          Checked this session
        </p>
        <span className="text-xs font-medium text-[var(--ink-muted)]">
          {history.length} {history.length === 1 ? 'scan' : 'scans'}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {history.slice(0, 2).map((record) => {
          const meta = statusMeta(record.analysis.expiryStatus);
          return (
            <div
              key={record.id}
              className="card-surface flex items-center gap-3 rounded-[14px] p-3"
              data-testid={`card-recent-scan-${record.id}`}
            >
              <img
                src={record.image.dataUrl}
                alt=""
                className="h-12 w-12 rounded-[10px] border border-[var(--line)] object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[var(--ink)]">
                  {record.analysis.nameEnglish || 'Unidentified scan'}
                </p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {new Date(record.createdAt).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`} aria-hidden="true" />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Home({ history, onAddHistory, onUpdateHistory }: HomeProps) {
  const [image, setImage] = useState<SelectedImage | null>(null);
  const [analysis, setAnalysis] = useState<ScanAnalysis | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [speechLanguage, setSpeechLanguage] = useState<SpeechLanguage>('en-IN');
  const readAloudController = useReadAloud();
  const isSpeaking = readAloudController.activeId === SCAN_RESULT_SPEECH_ID;
  const [familyMember, setFamilyMember] = useState('Myself');
  const [reminderFrequency, setReminderFrequency] = useState<ReminderFrequency | null>(null);
  const [reminderStatus, setReminderStatus] = useState<'idle' | 'scheduled' | 'denied' | 'unsupported'>('idle');
  const reminderTimeouts = useRef<number[]>([]);
  const [showOnboardingHint, setShowOnboardingHint] = useState(
    () => window.localStorage.getItem('medical-assistant-onboarding-dismissed') !== '1',
  );
  const analyze = useAnalyzeScan();

  const clearReminderTimeouts = () => {
    reminderTimeouts.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
    reminderTimeouts.current = [];
  };

  useEffect(() => () => {
    clearReminderTimeouts();
  }, []);

  const analyzeImage = () => {
    if (!image) return;
    setErrorMessage('');
    analyze.mutate(
      { data: { imageData: image.dataUrl, mimeType: image.mimeType } },
      {
        onSuccess: (result) => {
          clearReminderTimeouts();
          readAloudController.stop();
          setAnalysis(result);
          setFamilyMember('Myself');
          setReminderFrequency(result.category === 'medicine' ? detectReminderFrequency(result) : null);
          setReminderStatus('idle');
          onAddHistory({
            id: `${Date.now()}`,
            createdAt: new Date().toISOString(),
            image,
            analysis: result,
            familyMember: 'Myself',
          });
        },
        onError: (error) => {
          const apiError = error as { data?: { error?: string } };
          setErrorMessage(
            apiError.data?.error ||
              'We could not read that image. Please try a clearer photo or upload it again.',
          );
        },
      },
    );
  };

  const readAloud = () => {
    if (!analysis) return;
    readAloudController.toggleSpeak({
      id: SCAN_RESULT_SPEECH_ID,
      lang: speechLanguage,
      segments: buildResultSpeechSegments(analysis, speechLanguage),
    });
  };

  const changeLanguage = (language: SpeechLanguage) => {
    if (language === speechLanguage) return;
    readAloudController.stop();
    setSpeechLanguage(language);
  };

  const changeFamilyMember = (value: string) => {
    const nextValue = value.trim();
    setFamilyMember(nextValue);
    if (analysis && onUpdateHistory) {
      const record = history.find((item) => item.analysis === analysis);
      if (record) onUpdateHistory(record.id, { familyMember: nextValue || 'Myself' });
    }
  };

  const scheduleReminder = async () => {
    if (!reminderFrequency) return;
    if (!('Notification' in window)) {
      setReminderStatus('unsupported');
      return;
    }
    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    if (permission !== 'granted') {
      setReminderStatus('denied');
      return;
    }
    clearReminderTimeouts();
    reminderTimeouts.current = getNextReminderTimes(reminderFrequency).map((time) =>
      window.setTimeout(() => {
        if (analysis) {
          new Notification(`Medicine reminder: ${analysis.nameEnglish || 'Your medicine'}`, {
            body: 'Please check your medicine instructions.',
          });
        }
      }, Math.max(1000, time.getTime() - Date.now())),
    );
    setReminderStatus('scheduled');
  };

  const dismissOnboarding = () => {
    window.localStorage.setItem('medical-assistant-onboarding-dismissed', '1');
    setShowOnboardingHint(false);
  };

  const reset = () => {
    readAloudController.stop();
    clearReminderTimeouts();
    setImage(null);
    setAnalysis(null);
    setErrorMessage('');
    setReminderFrequency(null);
    setReminderStatus('idle');
    setFamilyMember('Myself');
  };

  const hasResult = useMemo(() => Boolean(analysis && image), [analysis, image]);

  return (
    <div className="mx-auto max-w-[880px]">
      {/* Page Header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-7 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[1.16] tracking-[-0.03em] text-[var(--ink)] sm:text-[36px]">
            Understand your medicine clearly.
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[var(--ink-muted)]">
            Scan a medicine strip, box, or lab report to get a simple English &amp; Hindi summary with expiry checks.
          </p>
        </div>
        {hasResult && (
          <button
            type="button"
            onClick={reset}
            className="focus-ring flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl border border-[var(--line-control)] bg-[var(--surface-card)] px-4 py-2 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)] sm:self-end"
            data-testid="button-new-scan"
          >
            <RefreshCcw size={15} aria-hidden="true" />
            New scan
          </button>
        )}
      </div>

      {/* Onboarding hint (vector icon, no emoji) */}
      {!image && !analysis && showOnboardingHint && (
        <div
          className="mb-4 flex items-center justify-between gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--brand-soft)] px-4 py-3 text-sm font-medium text-[var(--brand-soft-ink)]"
          role="status"
          data-testid="status-onboarding-hint"
        >
          <span className="flex items-center gap-2.5">
            <Camera size={16} className="shrink-0" aria-hidden="true" />
            Tap Upload image or Use camera to scan your first medicine
          </span>
          <button
            type="button"
            onClick={dismissOnboarding}
            className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--brand-soft-ink)] transition-colors hover:bg-[var(--surface-card)]/60"
            aria-label="Dismiss onboarding hint"
            data-testid="button-dismiss-onboarding"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Uploader */}
      {!analysis && (
        <ScanUploader
          image={image}
          onSelect={(selected) => {
            setImage(selected);
            setErrorMessage('');
          }}
          onClear={() => setImage(null)}
          onAnalyze={analyzeImage}
          isAnalyzing={analyze.isPending}
        />
      )}

      {/* Error alert */}
      {errorMessage && (
        <div
          className="mt-4 flex items-start gap-3 rounded-[14px] border border-[var(--danger-line)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-ink)]"
          role="alert"
          data-testid="status-scan-error"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <p className="font-bold">Could not read image</p>
            <p className="mt-0.5 leading-relaxed">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={analyzeImage}
            className="focus-ring flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Retry analysis"
            data-testid="button-retry-analysis"
          >
            <RefreshCcw size={16} />
          </button>
        </div>
      )}

      {/* Result Card */}
      {analysis && image && (
        <ResultCard
          analysis={analysis}
          image={image}
          speechLanguage={speechLanguage}
          isSpeaking={isSpeaking}
          isLoading={isSpeaking && readAloudController.isLoading}
          getSegmentRange={(segmentKey) =>
            readAloudController.getSegmentRange(SCAN_RESULT_SPEECH_ID, segmentKey)
          }
          autoScrollGuard={readAloudController.autoScrollGuard}
          onLanguageChange={changeLanguage}
          onReadAloud={readAloud}
          familyMember={familyMember}
          onFamilyMemberChange={changeFamilyMember}
        />
      )}

      {/* Reminder card */}
      {analysis && image && reminderFrequency && (
        <section
          className="card-surface mt-4 flex flex-col gap-3 rounded-[16px] p-4 sm:flex-row sm:items-center sm:justify-between"
          data-testid="card-medicine-reminder"
          data-print-hide
        >
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
              aria-hidden="true"
            >
              <BellRing size={18} />
            </span>
            <div>
              <p className="text-sm font-bold text-[var(--ink)]">
                Set a reminder for this medicine?
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Frequency detected: {reminderFrequency.label}. Active for this session.
              </p>
            </div>
          </div>
          {reminderStatus === 'scheduled' ? (
            <span
              className="text-xs font-bold text-[var(--brand)]"
              role="status"
              data-testid="status-reminder-scheduled"
            >
              Reminder set for this session
            </span>
          ) : (
            <button
              type="button"
              onClick={scheduleReminder}
              className="focus-ring inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)]"
              data-testid="button-set-reminder"
            >
              Allow reminders
            </button>
          )}
          {reminderStatus === 'denied' && (
            <span className="text-xs font-semibold text-[var(--danger-ink)]" role="alert">
              Notifications are blocked in this browser.
            </span>
          )}
          {reminderStatus === 'unsupported' && (
            <span className="text-xs font-semibold text-[var(--danger-ink)]" role="alert">
              This browser cannot schedule notifications.
            </span>
          )}
        </section>
      )}

      {!analysis && !image && <RecentMiniList history={history} />}

      {/* Calm reassurance footer */}
      <div className="mt-7 flex flex-col gap-2 rounded-[14px] border border-[var(--warn-line)] bg-[var(--warn-bg)] px-4 py-3 text-xs font-medium text-[var(--warn-ink)] sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <ShieldCheck size={15} className="shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
          Guidance only — not a medical diagnosis.
        </span>
        <span className="flex items-center gap-1.5">
          <Volume2 size={14} className="shrink-0 text-[var(--warn-icon)]" aria-hidden="true" />
          Voice read-aloud with live word highlight after scanning
        </span>
      </div>
    </div>
  );
}
