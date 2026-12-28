import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useChatHealth } from '@workspace/api-client-react';
import { AlertCircle, RotateCcw, Send, ShieldCheck, Stethoscope, X } from 'lucide-react';
import { HighlightedSpeechText, ReadAloudButton } from '@/components/read-aloud';
import { useReadAloud, type AutoScrollGuard, type SpeechRange } from '@/hooks/use-read-aloud';

export type ChatLanguage = 'en' | 'hi';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  message: string;
  messageEnglish?: string;
  messageHindi?: string;
  createdAt: string | Date;
}

export interface ChatProps {
  messages: ChatMessage[];
  onAddMessage: (message: ChatMessage) => void;
  language: ChatLanguage;
  onLanguageChange: (language: ChatLanguage) => void;
  onClearMessages?: () => void;
}

const copy = {
  en: {
    title: 'Health Chat',
    intro:
      'Describe a symptom or health question in plain words to get calm, practical guidance in English and Hindi.',
    emptyTitle: 'Ask a general health question',
    emptyBody:
      'You can ask about everyday symptoms, home care, or what to check with a doctor. Please avoid sharing passwords or private IDs.',
    promptOne: 'I have had a headache since this morning',
    promptTwo: 'What can help with a mild sore throat?',
    you: 'You',
    assistant: 'Medical Assistant',
    messageLabel: 'Your health concern',
    placeholder: 'For example: I feel dizzy when I stand up...',
    send: 'Send',
    sending: 'Thinking…',
    languageLabel: 'Response language',
    english: 'English',
    hindi: 'हिंदी',
    safetyTitle: 'Safety first',
    safetyBody: 'This is general information, not a diagnosis or a substitute for medical care.',
    errorTitle: 'Could not reach the assistant',
    errorBody: 'Please check your connection and try sending your question again.',
    retry: 'Try again',
    characterCount: (count: number) => `${count}/2000`,
    validation: 'Please enter at least two characters so I can understand your concern.',
    timeFallback: 'Just now',
    urgent: 'Severe symptoms? Call 108 or 112 right away (India).',
  },
  hi: {
    title: 'हेल्थ चैट',
    intro:
      'लक्षण या स्वास्थ्य से जुड़ा कोई भी सवाल आसान शब्दों में लिखें और अंग्रेजी व हिंदी में स्पष्ट मार्गदर्शन पाएं।',
    emptyTitle: 'स्वास्थ्य से जुड़ा सामान्य सवाल पूछें',
    emptyBody:
      'आप रोज़मर्रा के लक्षणों, घरेलू देखभाल या डॉक्टर से क्या पूछना चाहिए, इस बारे में पूछ सकते हैं। पासवर्ड या निजी पहचान संख्या साझा न करें।',
    promptOne: 'आज सुबह से मेरे सिर में दर्द है',
    promptTwo: 'हल्के गले के दर्द में क्या मदद कर सकता है?',
    you: 'आप',
    assistant: 'मेडिकल असिस्टेंट',
    messageLabel: 'आपकी स्वास्थ्य चिंता',
    placeholder: 'उदाहरण: खड़े होने पर मुझे चक्कर महसूस हो रहा है...',
    send: 'भेजें',
    sending: 'सोच रहा हूँ…',
    languageLabel: 'उत्तर की भाषा',
    english: 'English',
    hindi: 'हिंदी',
    safetyTitle: 'सुरक्षा सबसे पहले',
    safetyBody: 'यह सामान्य जानकारी है, निदान नहीं और चिकित्सा देखभाल का विकल्प नहीं है।',
    errorTitle: 'असिस्टेंट से संपर्क नहीं हो सका',
    errorBody: 'कृपया अपना कनेक्शन जांचें और अपना सवाल फिर से भेजें।',
    retry: 'फिर कोशिश करें',
    characterCount: (count: number) => `${count}/2000`,
    validation: 'कृपया कम से कम दो अक्षर लिखें ताकि मैं आपकी चिंता समझ सकूं।',
    timeFallback: 'अभी',
    urgent: 'गंभीर लक्षण हों तो तुरंत 108 या 112 पर कॉल करें।',
  },
} as const;

const DUPLICATE_DISCLAIMER_PATTERNS: readonly RegExp[] = [
  /If symptoms are severe,\s*last more than 2[–-]3 days,\s*or include difficulty breathing,\s*SpO2\s*<\s*94%,\s*severe pain,\s*lower-right abdominal pain\s*\(possible appendicitis\),\s*high fever,\s*confusion\s*\(e\.g\.,\s*heat stroke\),\s*fainting\s*\(e\.g\.,\s*hypoglycemia\),\s*heavy bleeding\s*\(e\.g\.,\s*dengue\),\s*or any other red-flag symptom,\s*call 108 or 112 immediately\s*\(India\)\s*or go to the nearest hospital\.?/gi,
  /This is AI-generated guidance for educational\/reference use only,\s*not a diagnosis\.\s*Items marked \(Rx\) require a licensed doctor['’]s prescription\s*[—–-]\s*never self-medicate antibiotics,\s*steroids,\s*or chronic disease drugs\.?/gi,
  /अगर लक्षण गंभीर हों,\s*2[–-]3 दिनों से ज़्यादा रहें,\s*या सांस लेने में दिक्कत,\s*SpO2\s*<\s*94%,\s*तेज दर्द,\s*पेट के निचले दाएं हिस्से में दर्द\s*\(संभावित अपेंडिसाइटिस\),\s*तेज बुखार,\s*भ्रम\s*\(जैसे हीट स्ट्रोक\),\s*बेहोशी\s*\(जैसे लो शुगर\),\s*अधिक रक्तस्राव\s*\(जैसे डेंगू\)\s*या कोई अन्य गंभीर चेतावनी हो,\s*तो तुरंत भारत में 108 या 112 पर कॉल करें या नज़दीकी अस्पताल जाएं[।.]?/g,
  /यह AI द्वारा बनाई गई जानकारी केवल शैक्षिक\/संदर्भ उपयोग के लिए है,\s*यह कोई निदान नहीं है[।.]\s*\(Rx\) चिह्नित दवाओं के लिए लाइसेंस प्राप्त डॉक्टर का पर्चा आवश्यक है\s*[—–-]\s*एंटीबायोटिक्स,\s*स्टेरॉयड या पुरानी बीमारी की दवाएं खुद से न लें[।.]?/g,
];

function stripDuplicateDisclaimers(text: string): string {
  let cleaned = text;
  for (const pattern of DUPLICATE_DISCLAIMER_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  return cleaned
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getDisplayMessageText(message: ChatMessage, language: ChatLanguage): string {
  if (message.role === 'user') return message.message;
  const raw = (language === 'hi' ? message.messageHindi : message.messageEnglish) || message.message;
  const cleaned = stripDuplicateDisclaimers(raw);
  return cleaned || raw.trim();
}

function createMessageId(role: ChatMessage['role']) {
  return `${role}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(value: string | Date, language: ChatLanguage) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function MessageBubble({
  message,
  language,
  isSpeaking,
  isLoading,
  activeRange,
  autoScrollGuard,
  onReadAloud,
}: {
  message: ChatMessage;
  language: ChatLanguage;
  isSpeaking: boolean;
  isLoading: boolean;
  activeRange: SpeechRange | null;
  autoScrollGuard: AutoScrollGuard;
  onReadAloud: () => void;
}) {
  const isUser = message.role === 'user';
  const strings = copy[language];
  const time = formatTime(message.createdAt, language);
  const displayText = getDisplayMessageText(message, language);

  return (
    <article
      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
      data-testid={`message-${message.role}-${message.id}`}
      aria-label={`${isUser ? strings.you : strings.assistant}: ${displayText}`}
    >
      {!isUser && (
        <div className="mt-0.5 flex shrink-0 flex-col items-center gap-1.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
            aria-hidden="true"
          >
            <Stethoscope className="h-[18px] w-[18px]" strokeWidth={1.85} />
          </div>
          <ReadAloudButton
            isSpeaking={isSpeaking}
            isLoading={isLoading}
            onClick={onReadAloud}
            variant="icon"
            ariaLabel={isSpeaking ? 'Stop reading this response' : 'Read this response aloud'}
            title={isSpeaking ? 'Stop reading' : 'Read aloud'}
            testId={`button-read-message-${message.id}`}
          />
        </div>
      )}

      <div className={`flex max-w-[min(660px,86%)] flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div
          className={`rounded-[16px] px-4 py-3 text-[15px] leading-[1.68] ${
            isUser
              ? 'rounded-br-sm bg-[var(--brand)] text-[var(--brand-ink)]'
              : 'rounded-bl-sm border border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink)]'
          }`}
          data-testid={`text-message-${message.id}`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{displayText}</p>
          ) : (
            <HighlightedSpeechText
              text={displayText}
              activeRange={activeRange}
              autoScrollGuard={autoScrollGuard}
              className="whitespace-pre-wrap"
            />
          )}
        </div>
        <div
          className={`mt-1 px-1 text-[11px] font-medium text-[var(--ink-muted)] ${
            isUser ? 'text-right' : 'text-left'
          }`}
          data-testid={`text-message-time-${message.id}`}
        >
          {time || strings.timeFallback}
        </div>
      </div>
    </article>
  );
}

export function Chat({
  messages,
  onAddMessage,
  language,
  onLanguageChange,
  onClearMessages,
}: ChatProps) {
  const strings = copy[language];
  const [draft, setDraft] = useState('');
  const [validationMessage, setValidationMessage] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const readAloud = useReadAloud();
  const conversationVersionRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chat = useChatHealth();

  const isSending = chat.isPending;
  const errorVisible = Boolean(failedQuestion) && !isSending;
  const messageCountLabel = useMemo(
    () =>
      messages.length === 0
        ? strings.emptyTitle
        : `${messages.length} ${language === 'hi' ? 'संदेश' : 'messages'}`,
    [language, messages.length, strings.emptyTitle],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, isSending]);

  const readMessageAloud = (message: ChatMessage) => {
    const text = getDisplayMessageText(message, language);
    readAloud.toggleSpeak({
      id: message.id,
      text,
      lang: language === 'hi' ? 'hi-IN' : 'en-IN',
    });
  };

  const handleLanguageChange = (nextLanguage: ChatLanguage) => {
    if (nextLanguage !== language) {
      readAloud.stop();
    }
    onLanguageChange(nextLanguage);
  };

  const clearChat = () => {
    conversationVersionRef.current += 1;
    readAloud.stop();
    setDraft('');
    setValidationMessage('');
    setPendingQuestion('');
    setFailedQuestion('');
    onClearMessages?.();
  };

  const submitQuestion = (question: string, addToConversation: boolean) => {
    const trimmedQuestion = question.trim();
    if (trimmedQuestion.length < 2) {
      setValidationMessage(strings.validation);
      inputRef.current?.focus();
      return;
    }

    setValidationMessage('');
    setFailedQuestion('');
    setPendingQuestion(trimmedQuestion);
    const conversationVersion = conversationVersionRef.current;
    if (addToConversation) {
      onAddMessage({
        id: createMessageId('user'),
        role: 'user',
        message: trimmedQuestion,
        createdAt: new Date().toISOString(),
      });
      setDraft('');
    }

    chat.mutate(
      { data: { message: trimmedQuestion } },
      {
        onSuccess: (response) => {
          if (conversationVersion !== conversationVersionRef.current) return;
          onAddMessage({
            id: createMessageId('assistant'),
            role: 'assistant',
            message: response.answerEnglish.trim(),
            messageEnglish: response.answerEnglish.trim(),
            messageHindi: response.answerHindi.trim(),
            createdAt: new Date().toISOString(),
          });
          setPendingQuestion('');
          setFailedQuestion('');
        },
        onError: () => {
          if (conversationVersion !== conversationVersionRef.current) return;
          setFailedQuestion(trimmedQuestion);
          setPendingQuestion('');
        },
      },
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) return;
    submitQuestion(draft, true);
  };

  const handlePromptClick = (prompt: string) => {
    if (!isSending) {
      setDraft(prompt);
      setValidationMessage('');
      inputRef.current?.focus();
    }
  };

  return (
    <div className="mx-auto max-w-[880px]" data-testid="page-chat">
      <div className="card-surface flex min-h-[calc(100dvh-11rem)] flex-col overflow-hidden rounded-[20px]">
        {/* Header */}
        <header className="border-b border-[var(--line)] bg-[var(--surface-card)] px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-xl">
              <h1 className="font-display text-[26px] font-bold leading-tight tracking-[-0.03em] text-[var(--ink)] sm:text-[32px]">
                {strings.title}
              </h1>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--ink-muted)]">
                {strings.intro}
              </p>
            </div>

            <div
              className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end"
              aria-label={strings.languageLabel}
            >
              <div
                className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] p-1"
                role="group"
              >
                <button
                  type="button"
                  className={`focus-ring min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    language === 'en'
                      ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                  aria-pressed={language === 'en'}
                  aria-label="Use English"
                  data-testid="button-language-en"
                  onClick={() => handleLanguageChange('en')}
                >
                  {strings.english}
                </button>
                <button
                  type="button"
                  className={`focus-ring min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    language === 'hi'
                      ? 'bg-[var(--brand)] text-[var(--brand-ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                  aria-pressed={language === 'hi'}
                  aria-label="हिन्दी में उत्तर पाएं"
                  data-testid="button-language-hi"
                  onClick={() => handleLanguageChange('hi')}
                >
                  {strings.hindi}
                </button>
              </div>

              <button
                type="button"
                onClick={clearChat}
                className="focus-ring inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                aria-label="Clear chat"
                data-testid="button-clear-chat"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear chat
              </button>
            </div>
          </div>
        </header>

        {/* Conversation Body */}
        <section className="flex min-h-0 flex-1 flex-col" aria-label={messageCountLabel}>
          <div
            className="min-h-[260px] flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6"
            data-testid="chat-message-list"
            role="log"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div
                className="mx-auto flex max-w-lg flex-col items-center py-8 text-center sm:py-12"
                data-testid="empty-chat-state"
              >
                <span
                  className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
                  aria-hidden="true"
                >
                  <ShieldCheck className="h-7 w-7" strokeWidth={1.75} />
                </span>
                <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                  {strings.emptyTitle}
                </h2>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-[var(--ink-muted)]">
                  {strings.emptyBody}
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    className="focus-ring min-h-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)]"
                    onClick={() => handlePromptClick(strings.promptOne)}
                    data-testid="button-prompt-headache"
                  >
                    {strings.promptOne}
                  </button>
                  <button
                    type="button"
                    className="focus-ring min-h-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)]"
                    onClick={() => handlePromptClick(strings.promptTwo)}
                    data-testid="button-prompt-throat"
                  >
                    {strings.promptTwo}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-3xl flex-col gap-5">
                {messages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    language={language}
                    isSpeaking={readAloud.activeId === message.id}
                    isLoading={readAloud.activeId === message.id && readAloud.isLoading}
                    activeRange={readAloud.getSegmentRange(message.id)}
                    autoScrollGuard={readAloud.autoScrollGuard}
                    onReadAloud={() => readMessageAloud(message)}
                  />
                ))}
              </div>
            )}

            {isSending && (
              <div
                className="mx-auto mt-5 flex max-w-3xl gap-3"
                data-testid="status-chat-loading"
                aria-label={strings.sending}
              >
                <div
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--brand-soft)] text-[var(--brand-soft-ink)]"
                  aria-hidden="true"
                >
                  <Stethoscope className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </div>
                <div className="rounded-[16px] rounded-bl-sm border border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-3.5">
                  <div className="flex items-center gap-2">
                    <div className="flex gap-1.5" aria-hidden="true">
                      <span className="soft-pulse h-1.5 w-1.5 rounded-full bg-[var(--brand)]" />
                      <span
                        className="soft-pulse h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
                        style={{ animationDelay: '180ms' }}
                      />
                      <span
                        className="soft-pulse h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
                        style={{ animationDelay: '360ms' }}
                      />
                    </div>
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      {strings.sending}
                    </span>
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer + Persistent Safety First Banner */}
          <div className="border-t border-[var(--line)] bg-[var(--surface-card)] px-4 py-4 sm:px-6">
            {errorVisible && (
              <div
                className="mx-auto mb-3 flex max-w-3xl items-start gap-3 rounded-[14px] border border-[var(--danger-line)] bg-[var(--danger-bg)] px-4 py-3 text-[var(--danger-ink)]"
                role="alert"
                data-testid="status-chat-error"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{strings.errorTitle}</p>
                  <p className="mt-0.5 text-xs leading-relaxed">{strings.errorBody}</p>
                </div>
                <button
                  type="button"
                  className="focus-ring inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/10"
                  onClick={() => submitQuestion(failedQuestion, false)}
                  data-testid="button-retry-chat"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {strings.retry}
                </button>
              </div>
            )}

            <form className="mx-auto max-w-3xl" onSubmit={handleSubmit}>
              <label htmlFor="health-concern" className="sr-only">
                {strings.messageLabel}
              </label>
              <div className="relative rounded-[14px] border border-[var(--line-control)] bg-[var(--surface-subtle)] p-2 transition-colors focus-within:border-[var(--brand)] focus-within:bg-[var(--surface-card)]">
                <textarea
                  id="health-concern"
                  ref={inputRef}
                  value={draft}
                  maxLength={2000}
                  rows={2}
                  placeholder={strings.placeholder}
                  disabled={isSending}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (validationMessage) setValidationMessage('');
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      if (!isSending) event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  className="min-h-[64px] w-full resize-none bg-transparent px-3 pb-10 pt-2 text-[15px] leading-relaxed text-[var(--ink)] outline-none placeholder:text-[var(--ink-muted)] disabled:cursor-not-allowed disabled:opacity-60"
                  aria-describedby={validationMessage ? 'health-concern-validation' : 'health-concern-count'}
                  data-testid="input-health-concern"
                />
                <div
                  className="absolute bottom-3.5 left-5 text-[11px] font-medium text-[var(--ink-muted)]"
                  id="health-concern-count"
                >
                  {strings.characterCount(draft.length)}
                </div>
                <button
                  type="submit"
                  disabled={isSending || draft.trim().length < 2}
                  className="focus-ring absolute bottom-2 right-2 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                  aria-label={isSending ? strings.sending : strings.send}
                  data-testid="button-send-chat"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSending ? strings.sending : strings.send}</span>
                </button>
              </div>
              {validationMessage && (
                <p
                  className="mt-2 px-1 text-xs font-medium text-[var(--danger-ink)]"
                  id="health-concern-validation"
                  role="alert"
                  data-testid="status-chat-validation"
                >
                  {validationMessage}
                </p>
              )}
            </form>

            {/* Persistent yellow "Safety first:" banner */}
            <div className="mx-auto mt-3.5 flex max-w-3xl flex-col gap-2 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="flex items-start gap-2 rounded-xl border border-[var(--warn-line)] bg-[var(--warn-bg)] px-3 py-2 text-[var(--warn-ink)]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warn-icon)]"
                  aria-hidden="true"
                />
                <p>
                  <span className="font-bold">{strings.safetyTitle}:</span> {strings.safetyBody}
                </p>
              </div>
              <p className="shrink-0 font-semibold text-[var(--danger-ink)] sm:text-right">
                {strings.urgent}
              </p>
            </div>
          </div>
        </section>
      </div>

      <p
        className="mx-auto mt-3 px-1 text-center text-xs text-[var(--ink-muted)]"
        data-testid="text-chat-status"
      >
        {pendingQuestion ? strings.sending : messages.length > 0 ? strings.safetyBody : ''}
      </p>
    </div>
  );
}

export default Chat;
