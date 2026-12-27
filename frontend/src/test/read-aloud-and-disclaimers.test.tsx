import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanAnalysis } from '@workspace/api-client-react';
import {
  buildWeightedWordEndRatios,
  getWeightedTokenIndex,
  selectMaleVoice,
} from '@/hooks/use-read-aloud';
import { Chat, type ChatMessage } from '@/pages/chat';
import { Home } from '@/pages/home';

const { analyzeMock, chatMock } = vi.hoisted(() => ({
  analyzeMock: vi.fn(),
  chatMock: vi.fn(),
}));

vi.mock('@workspace/api-client-react', () => ({
  useAnalyzeScan: () => ({ mutate: analyzeMock, isPending: false }),
  useChatHealth: () => ({ mutate: chatMock, isPending: false }),
}));

class MockUtterance {
  lang = '';
  voice: SpeechSynthesisVoice | undefined;
  rate = 1;
  pitch = 1;
  onstart: (() => void) | undefined;
  onend: (() => void) | undefined;
  onerror: (() => void) | undefined;
  onpause: (() => void) | undefined;
  onresume: (() => void) | undefined;
  onboundary: ((event: SpeechSynthesisEvent) => void) | undefined;
  constructor(public text: string) {}
}

function makeVoice(name: string, lang: string): SpeechSynthesisVoice {
  return { name, lang } as SpeechSynthesisVoice;
}

describe('duplicate disclaimer stripping & shared male-voice highlighting TTS', () => {
  const spoken: MockUtterance[] = [];
  let voices: SpeechSynthesisVoice[] = [];
  let speechMock: {
    speaking: boolean;
    cancel: ReturnType<typeof vi.fn>;
    getVoices: ReturnType<typeof vi.fn>;
    speak: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    spoken.length = 0;
    voices = [
      makeVoice('Microsoft Heera - English (India)', 'en-IN'),
      makeVoice('Microsoft Ravi - English (India)', 'en-IN'),
      makeVoice('Microsoft Swara Online (Natural) - Hindi (India)', 'hi-IN'),
      makeVoice('Microsoft Madhur Online (Natural) - Hindi (India)', 'hi-IN'),
    ];
    speechMock = {
      speaking: false,
      cancel: vi.fn(() => {
        speechMock.speaking = false;
      }),
      getVoices: vi.fn(() => voices),
      speak: vi.fn((utterance: MockUtterance) => {
        speechMock.speaking = true;
        spoken.push(utterance);
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('speechSynthesis', speechMock);
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speechMock });
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    analyzeMock.mockReset();
    chatMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('selects male voices for en-IN and hi-IN and avoids female defaults', () => {
    const enChoice = selectMaleVoice(voices, 'en-IN');
    expect(enChoice.isExplicitMale).toBe(true);
    expect(enChoice.voice?.name).toBe('Microsoft Ravi - English (India)');

    const hiChoice = selectMaleVoice(voices, 'hi-IN');
    expect(hiChoice.isExplicitMale).toBe(true);
    expect(hiChoice.voice?.name).toBe('Microsoft Madhur Online (Natural) - Hindi (India)');
  });

  it('maps audio progress to words weighted by character length rather than equal duration', () => {
    const tokens = [
      { start: 0, end: 2, text: 'Hi' },
      { start: 3, end: 18, text: 'supercalifragil' },
    ];
    const ratios = buildWeightedWordEndRatios(tokens);
    // Short word "Hi" (2/17 ≈ 0.118) finishes far earlier than 50% of the audio.
    expect(getWeightedTokenIndex(ratios, 0.08, 1.0)).toBe(0);
    expect(getWeightedTokenIndex(ratios, 0.25, 1.0)).toBe(1);
    expect(getWeightedTokenIndex(ratios, 0.9, 1.0)).toBe(1);
  });

  it('strips both duplicate disclaimer paragraphs on chat display while keeping (OTC)/(Rx) and Safety first banner', () => {
    const redundantMsg: ChatMessage = {
      id: 'assist-strip-1',
      role: 'assistant',
      message:
        'Paracetamol (OTC) can help mild fever. Antibiotics (Rx) require a prescription.\n\nIf symptoms are severe, last more than 2–3 days, or include difficulty breathing, SpO2 < 94%, severe pain, lower-right abdominal pain (possible appendicitis), high fever, confusion (e.g., heat stroke), fainting (e.g., hypoglycemia), heavy bleeding (e.g., dengue), or any other red-flag symptom, call 108 or 112 immediately (India) or go to the nearest hospital.\n\nThis is AI-generated guidance for educational/reference use only, not a diagnosis. Items marked (Rx) require a licensed doctor\'s prescription — never self-medicate antibiotics, steroids, or chronic disease drugs.',
      messageEnglish:
        'Paracetamol (OTC) can help mild fever. Antibiotics (Rx) require a prescription.\n\nIf symptoms are severe, last more than 2–3 days, or include difficulty breathing, SpO2 < 94%, severe pain, lower-right abdominal pain (possible appendicitis), high fever, confusion (e.g., heat stroke), fainting (e.g., hypoglycemia), heavy bleeding (e.g., dengue), or any other red-flag symptom, call 108 or 112 immediately (India) or go to the nearest hospital.\n\nThis is AI-generated guidance for educational/reference use only, not a diagnosis. Items marked (Rx) require a licensed doctor\'s prescription — never self-medicate antibiotics, steroids, or chronic disease drugs.',
      messageHindi:
        'हल्के बुखार में पैरासिटामोल (OTC) मदद कर सकती है। एंटीबायोटिक्स (Rx) के लिए डॉक्टर का पर्चा ज़रूरी है।\n\nअगर लक्षण गंभीर हों, 2–3 दिनों से ज़्यादा रहें, या सांस लेने में दिक्कत, SpO2 < 94%, तेज दर्द, पेट के निचले दाएं हिस्से में दर्द (संभावित अपेंडिसाइटिस), तेज बुखार, भ्रम (जैसे हीट स्ट्रोक), बेहोशी (जैसे लो शुगर), अधिक रक्तस्राव (जैसे डेंगू) या कोई अन्य गंभीर चेतावनी हो, तो तुरंत भारत में 108 या 112 पर कॉल करें या नज़दीकी अस्पताल जाएं।\n\nयह AI द्वारा बनाई गई जानकारी केवल शैक्षिक/संदर्भ उपयोग के लिए है, यह कोई निदान नहीं है। (Rx) चिह्नित दवाओं के लिए लाइसेंस प्राप्त डॉक्टर का पर्चा आवश्यक है — एंटीबायोटिक्स, स्टेरॉयड या पुरानी बीमारी की दवाएं खुद से न लें।',
      createdAt: new Date().toISOString(),
    };

    const { rerender } = render(
      <Chat messages={[redundantMsg]} onAddMessage={vi.fn()} language="en" onLanguageChange={vi.fn()} />,
    );

    const enBubble = screen.getByTestId('text-message-assist-strip-1');
    expect(enBubble).toHaveTextContent('Paracetamol (OTC)');
    expect(enBubble).toHaveTextContent('Antibiotics (Rx)');
    expect(enBubble).not.toHaveTextContent('call 108 or 112 immediately');
    expect(enBubble).not.toHaveTextContent('educational/reference use only');
    expect(screen.getByText(/Safety first:/i)).toBeInTheDocument();

    rerender(
      <Chat messages={[redundantMsg]} onAddMessage={vi.fn()} language="hi" onLanguageChange={vi.fn()} />,
    );
    const hiBubble = screen.getByTestId('text-message-assist-strip-1');
    expect(hiBubble).toHaveTextContent('पैरासिटामोल (OTC)');
    expect(hiBubble).not.toHaveTextContent('108 या 112');
    expect(hiBubble).not.toHaveTextContent('शैक्षिक/संदर्भ उपयोग');
  });

  it('keeps text unhighlighted while buffering before onstart, then highlights via onboundary and clears on end/switch', async () => {
    vi.useFakeTimers();
    const messages: ChatMessage[] = [
      {
        id: 'm1',
        role: 'assistant',
        message: 'Drink warm water and rest well.',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'm2',
        role: 'assistant',
        message: 'Monitor your temperature closely.',
        createdAt: new Date().toISOString(),
      },
    ];

    render(<Chat messages={messages} onAddMessage={vi.fn()} language="en" onLanguageChange={vi.fn()} />);

    const btn1 = screen.getByTestId('button-read-message-m1');
    await act(async () => {
      btn1.click();
    });

    // Bug 1 check: No highlight on tap, even if buffering takes > 1 second.
    expect(btn1).toHaveAttribute('data-loading', 'true');
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();

    // Playback actually starts -> loading clears and word 0 highlights.
    act(() => {
      spoken[0].onstart?.();
    });
    expect(btn1).toHaveAttribute('data-loading', 'false');
    expect(spoken[0].voice?.name).toBe('Microsoft Ravi - English (India)');
    expect(spoken[0].pitch).toBe(1.0);
    expect(document.querySelector('mark[data-tts-active="true"]')).toHaveTextContent('Drink');

    act(() => {
      spoken[0].onboundary?.({ name: 'word', charIndex: 6 } as SpeechSynthesisEvent);
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toHaveTextContent('warm');

    // Switching to another message cancels the first and clears its highlight immediately.
    await act(async () => {
      screen.getByTestId('button-read-message-m2').click();
    });
    expect(speechMock.cancel).toHaveBeenCalled();
    expect(spoken).toHaveLength(2);
    expect(screen.getByTestId('text-message-m1').querySelector('mark[data-tts-active="true"]')).toBeNull();
    expect(screen.getByTestId('text-message-m2').querySelector('mark[data-tts-active="true"]')).toBeNull();

    act(() => {
      spoken[1].onstart?.();
      spoken[1].onboundary?.({ name: 'word', charIndex: 13 } as SpeechSynthesisEvent);
    });
    expect(screen.getByTestId('text-message-m2').querySelector('mark[data-tts-active="true"]')).toHaveTextContent('temperature');

    // Clearing immediately on utterance end
    act(() => {
      spoken[1].onend?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
  });

  it('uses the same loading-safe male-voice highlight on Home Screen and freezes on pause', async () => {
    const analysis = {
      category: 'medicine',
      nameEnglish: 'Paracetamol',
      nameHindi: 'पैरासिटामोल',
      treatsEnglish: 'Fever and pain',
      treatsHindi: 'बुखार और दर्द',
      usage: 'Take after food',
      usageHindi: 'खाने के बाद लें',
      dosage: 'As directed',
      dosageHindi: 'निर्देशानुसार',
      expiryDate: '2027-01-15',
      expiryLabel: 'Safe to Use',
      expiryLabelHindi: 'उपयोग के लिए सुरक्षित',
      expiryStatus: 'safe',
      confidence: 0.94,
      notes: ['Stay hydrated'],
      notesHindi: ['पर्याप्त पानी पिएं'],
    } as ScanAnalysis;

    const user = userEvent.setup();
    render(<Home history={[]} onAddHistory={vi.fn()} />);
    await user.upload(screen.getByTestId('input-upload-image'), new File(['scan'], 'medicine.png', { type: 'image/png' }));
    await waitFor(() => expect(screen.getByTestId('img-scan-preview')).toBeInTheDocument());
    analyzeMock.mockImplementationOnce((_req: unknown, options: { onSuccess: (r: ScanAnalysis) => void }) => options.onSuccess(analysis));
    await user.click(screen.getByTestId('button-analyze-scan'));
    await waitFor(() => expect(screen.getByTestId('card-analysis-result')).toBeInTheDocument());

    await user.click(screen.getByTestId('button-read-aloud'));
    expect(spoken).toHaveLength(1);
    expect(spoken[0].voice?.name).toBe('Microsoft Ravi - English (India)');
    expect(screen.getByTestId('button-read-aloud')).toHaveClass('bg-[#FACC15]');
    expect(screen.getByTestId('button-read-aloud')).toHaveAttribute('data-loading', 'true');
    // Unhighlighted until onstart fires.
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();

    const treatsOffset = spoken[0].text.indexOf('Fever');
    expect(treatsOffset).toBeGreaterThan(0);
    act(() => {
      spoken[0].onstart?.();
      spoken[0].onboundary?.({ name: 'word', charIndex: treatsOffset } as SpeechSynthesisEvent);
    });
    expect(screen.getByTestId('text-analysis-treats').querySelector('mark[data-tts-active="true"]')).toHaveTextContent('Fever');

    // Pause freezes the highlight instead of clearing or advancing.
    act(() => {
      spoken[0].onpause?.();
    });
    expect(screen.getByTestId('text-analysis-treats').querySelector('mark[data-tts-active="true"]')).toHaveTextContent('Fever');

    // Stop clears highlight immediately.
    await user.click(screen.getByTestId('button-read-aloud'));
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
    expect(screen.getByTestId('button-read-aloud')).toHaveAttribute('aria-pressed', 'false');
  });

  it('starts fallback timer only after onstart, pauses on onpause, resumes on onresume, and clears on error', async () => {
    vi.useFakeTimers();
    const msg: ChatMessage = {
      id: 'mobile-1',
      role: 'assistant',
      message: 'Rest now please.',
      createdAt: new Date().toISOString(),
    };
    render(<Chat messages={[msg]} onAddMessage={vi.fn()} language="en" onLanguageChange={vi.fn()} />);

    await act(async () => {
      screen.getByTestId('button-read-message-mobile-1').click();
    });
    // Still buffering before onstart -> no highlight.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();

    // onstart fires -> highlight begins on first word and fallback advances after 380ms.
    act(() => {
      spoken[0].onstart?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toHaveTextContent('Rest');
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(document.querySelector('mark[data-tts-active="true"]')?.textContent).toBe('now');

    // Pause freezes the fallback timer on 'now'.
    act(() => {
      spoken[0].onpause?.();
      vi.advanceTimersByTime(1000);
    });
    expect(document.querySelector('mark[data-tts-active="true"]')?.textContent).toBe('now');

    // Resume advances to 'please.'.
    act(() => {
      spoken[0].onresume?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')?.textContent).toBe('please.');

    // Error clears highlight immediately.
    act(() => {
      spoken[0].onerror?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
  });

  it('stops auto-scrolling immediately once the user scrolls manually and resets on new playback', async () => {
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const originalGetBcr = Element.prototype.getBoundingClientRect;

    Element.prototype.scrollIntoView = scrollIntoViewMock;
    Element.prototype.getBoundingClientRect = function () {
      const isMark = this.getAttribute?.('data-tts-active') === 'true';
      const word = this.textContent || '';
      // Put word "line2" strictly below a 800px viewport to trigger scroll if allowed.
      const top = isMark && word === 'line2' ? 1200 : isMark && word === 'line3' ? 1400 : 100;
      return {
        top,
        bottom: top + 20,
        left: 0,
        right: 100,
        width: 100,
        height: 20,
        x: 0,
        y: top,
        toJSON: () => {},
      } as DOMRect;
    };

    try {
      const msg: ChatMessage = {
        id: 'scroll-1',
        role: 'assistant',
        message: 'line1 line2 line3',
        createdAt: new Date().toISOString(),
      };
      render(<Chat messages={[msg]} onAddMessage={vi.fn()} language="en" onLanguageChange={vi.fn()} />);

      await act(async () => {
        screen.getByTestId('button-read-message-scroll-1').click();
      });
      act(() => {
        spoken[0].onstart?.();
      });
      scrollIntoViewMock.mockClear();

      // Same visible line -> no scroll hijacking.
      act(() => {
        spoken[0].onboundary?.({ name: 'word', charIndex: 0 } as SpeechSynthesisEvent);
      });
      expect(scrollIntoViewMock).not.toHaveBeenCalled();

      // User scrolls manually with wheel -> auto-scroll must stop permanently for this playback.
      act(() => {
        window.dispatchEvent(new Event('wheel'));
        spoken[0].onboundary?.({ name: 'word', charIndex: 6 } as SpeechSynthesisEvent); // line2 (off-screen)
        spoken[0].onboundary?.({ name: 'word', charIndex: 12 } as SpeechSynthesisEvent); // line3 (off-screen)
      });
      expect(scrollIntoViewMock).not.toHaveBeenCalled();

      // Brand-new playback resets userHasScrolled so strictly off-screen line change can gently scroll once.
      await act(async () => {
        screen.getByTestId('button-read-message-scroll-1').click(); // stop
      });
      await act(async () => {
        screen.getByTestId('button-read-message-scroll-1').click(); // start new playback
      });
      act(() => {
        spoken[1].onstart?.();
        spoken[1].onboundary?.({ name: 'word', charIndex: 6 } as SpeechSynthesisEvent); // line2
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
      Element.prototype.getBoundingClientRect = originalGetBcr;
    }
  });
});
