import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanAnalysis } from '@workspace/api-client-react';
import { selectMaleVoice } from '@/hooks/use-read-aloud';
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

  it('highlights words via onboundary with male voice in Health Chat and clears on end/stop/switch', async () => {
    const user = userEvent.setup();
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

    await user.click(screen.getByTestId('button-read-message-m1'));
    expect(spoken).toHaveLength(1);
    expect(spoken[0].voice?.name).toBe('Microsoft Ravi - English (India)');
    expect(spoken[0].pitch).toBe(1.0);

    act(() => {
      spoken[0].onboundary?.({ name: 'word', charIndex: 6 } as SpeechSynthesisEvent);
    });
    const highlight = document.querySelector('mark[data-tts-active="true"]');
    expect(highlight).toHaveTextContent('warm');

    // Switching to another message moves highlight and cancels the first utterance
    await user.click(screen.getByTestId('button-read-message-m2'));
    expect(speechMock.cancel).toHaveBeenCalled();
    expect(spoken).toHaveLength(2);
    expect(screen.getByTestId('text-message-m1').querySelector('mark[data-tts-active="true"]')).toBeNull();

    act(() => {
      spoken[1].onboundary?.({ name: 'word', charIndex: 13 } as SpeechSynthesisEvent);
    });
    expect(screen.getByTestId('text-message-m2').querySelector('mark[data-tts-active="true"]')).toHaveTextContent('temperature');

    // Clearing on utterance end
    act(() => {
      spoken[1].onend?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
  });

  it('uses the same male-voice live highlight on the Home Screen scan result', async () => {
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

    const treatsOffset = spoken[0].text.indexOf('Fever');
    expect(treatsOffset).toBeGreaterThan(0);
    act(() => {
      spoken[0].onboundary?.({ name: 'word', charIndex: treatsOffset } as SpeechSynthesisEvent);
    });
    expect(screen.getByTestId('text-analysis-treats').querySelector('mark[data-tts-active="true"]')).toHaveTextContent('Fever');

    // Pause clears highlight immediately
    act(() => {
      spoken[0].onpause?.();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
    expect(screen.getByTestId('button-read-aloud')).toHaveAttribute('aria-pressed', 'false');
  });

  it('falls back to smooth timing-based highlighting when onboundary never fires', async () => {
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
    act(() => {
      spoken[0].onstart?.();
      vi.advanceTimersByTime(650);
    });
    const highlight = document.querySelector('mark[data-tts-active="true"]');
    expect(highlight).not.toBeNull();
    expect(highlight?.textContent).not.toBe('Rest');

    act(() => {
      screen.getByTestId('button-read-message-mobile-1').click();
    });
    expect(document.querySelector('mark[data-tts-active="true"]')).toBeNull();
  });
});
