import { Camera, FileImage, Heart, Plus, RotateCcw, ScanLine, ShieldCheck, Stethoscope, Upload, X } from 'lucide-react';
import { useRef } from 'react';

export interface SelectedImage {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'image/heif';
  fileName: string;
}

interface ScanUploaderProps {
  image: SelectedImage | null;
  onSelect: (image: SelectedImage) => void;
  onClear: () => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
}

function supportedMime(type: string): SelectedImage['mimeType'] {
  if (type === 'image/png') return 'image/png';
  if (type === 'image/webp') return 'image/webp';
  if (type === 'image/heic') return 'image/heic';
  if (type === 'image/heif') return 'image/heif';
  return 'image/jpeg';
}

const MAX_DIMENSION = 1600;
const QUALITY = 0.82;

async function compressImage(
  file: File,
): Promise<{ dataUrl: string; mimeType: SelectedImage['mimeType'] }> {
  const originalMime = supportedMime(file.type);

  if (originalMime === 'image/heic' || originalMime === 'image/heif') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ dataUrl: reader.result as string, mimeType: originalMime });
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        if (width >= height) {
          height = Math.round((height * MAX_DIMENSION) / width);
          width = MAX_DIMENSION;
        } else {
          width = Math.round((width * MAX_DIMENSION) / height);
          height = MAX_DIMENSION;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
      resolve({ dataUrl, mimeType: 'image/jpeg' });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => resolve({ dataUrl: reader.result as string, mimeType: originalMime });
      reader.onerror = reject;
      reader.readAsDataURL(file);
    };

    img.src = objectUrl;
  });
}

function PhotoPlusBadge() {
  return (
    <div className="relative mb-5 flex h-24 w-28 items-center justify-center" aria-hidden="true">
      {/* Subtle sparkle rays top-left */}
      <svg className="absolute -left-2 top-0 h-8 w-8 text-[#0FB9AC] dark:text-[#2DD4BF]" viewBox="0 0 36 36" fill="none">
        <path d="M18 4V12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M7 10L12 15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M4 21L10 20" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>

      {/* Tilted photo frame */}
      <div className="relative h-[68px] w-[84px] -rotate-6 overflow-hidden rounded-2xl border-[3px] border-[#0C4E54] bg-gradient-to-br from-[#67E8F9] via-[#A5F3FC] to-[#38BDF8] shadow-[0_14px_30px_rgba(6,182,212,0.28)] dark:border-[#99F6E4]/85 dark:from-[#0E7490] dark:via-[#22D3EE] dark:to-[#0891B2]">
        <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent" />
        {/* Sun */}
        <span className="absolute left-3 top-2.5 h-3.5 w-3.5 rounded-full bg-[#FEF08A] shadow-xs" />
        {/* Mountains */}
        <svg className="absolute inset-x-0 bottom-0 h-11 w-full" viewBox="0 0 100 50" preserveAspectRatio="none">
          <path d="M0 50 L28 16 L54 42 L74 24 L100 50 Z" fill="#0A5C61" />
          <path d="M44 50 L72 22 L100 50 Z" fill="#073F44" opacity="0.88" />
        </svg>
      </div>

      {/* Circular plus badge */}
      <span className="absolute bottom-1 right-2 flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[#F4FCFC] bg-gradient-to-br from-[#14B8A6] to-[#06B6D4] text-white shadow-[0_6px_16px_rgba(6,182,212,0.45)] dark:border-[#051B1F]">
        <Plus size={20} strokeWidth={3} />
      </span>
    </div>
  );
}

export function ScanUploader({ image, onSelect, onClear, onAnalyze, isAnalyzing }: ScanUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const readFile = (file?: File) => {
    if (!file) return;
    compressImage(file)
      .then(({ dataUrl, mimeType }) => {
        onSelect({ dataUrl, mimeType, fileName: file.name || 'scan-image' });
      })
      .catch(() => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            onSelect({ dataUrl: reader.result, mimeType: supportedMime(file.type), fileName: file.name || 'scan-image' });
          }
        };
        reader.readAsDataURL(file);
      });
  };

  return (
    <section
      className="surface-shadow relative overflow-hidden rounded-[28px] border border-[#CBE6E8] bg-[#F4FCFC]/90 p-3 dark:border-[#16444B] dark:bg-[#051A1E]/95 sm:p-5"
      data-testid="card-scan-uploader"
    >
      {/* Ambient corner glows */}
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br from-[#99F6E4]/50 to-[#67E8F9]/35 blur-2xl dark:from-[#0D9488]/25 dark:to-[#06B6D4]/20" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-20 -left-16 h-60 w-60 rounded-full bg-gradient-to-tr from-[#5EEAD4]/40 to-[#A5F3FC]/30 blur-2xl dark:from-[#0F766E]/25 dark:to-[#0891B2]/15" aria-hidden="true" />

      {image ? (
        <div className="relative rounded-3xl border border-[#CBE6E8] bg-white/95 p-4 dark:border-[#1B4D54] dark:bg-[#0A2226] sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-extrabold tracking-[-.03em] text-[#0B2426] dark:text-[#F0FCFC]">
                Ready to analyze
              </h2>
              <p className="mt-1 text-xs text-[#4C7A7C] dark:text-[#96C3C7]">
                Check that all text on the label or report is clear before continuing.
              </p>
            </div>
            <button
              type="button"
              onClick={onClear}
              className="focus-ring rounded-full p-2 text-[#5B7D78] transition-colors hover:bg-[#E8F6F6] hover:text-[#0B2426] dark:text-[#8FBDC1] dark:hover:bg-[#12363C] dark:hover:text-white"
              aria-label="Clear selected image"
              data-testid="button-clear-scan"
            >
              <X size={19} />
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#D2E8E4] bg-[#F2F9F8] dark:border-[#1A434B] dark:bg-[#041518]">
            <div className="relative flex min-h-[220px] items-center justify-center p-3 sm:min-h-[275px]">
              <img
                src={image.dataUrl}
                alt="Selected scan preview"
                className="max-h-[320px] max-w-full rounded-xl object-contain shadow-sm"
                data-testid="img-scan-preview"
              />
              <span className="absolute bottom-5 left-5 flex max-w-[calc(100%-40px)] items-center gap-2 rounded-full border border-[#C3E2E4] bg-[#F8FEFE]/95 px-3 py-1.5 text-xs font-semibold text-[#184B4F] shadow-sm dark:border-[#1F4F56] dark:bg-[#0A252A]/95 dark:text-[#CCFBF1]">
                <FileImage size={14} className="shrink-0 text-[#0D9488] dark:text-[#2DD4BF]" />
                <span className="truncate">{image.fileName}</span>
              </span>
            </div>
            <div className="flex flex-col gap-3 border-t border-[#D2E8E4] bg-[#F8FEFE] p-4 dark:border-[#1A434B] dark:bg-[#0A2226] sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="focus-ring flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-[#2E6264] transition-colors hover:bg-[#E4F4F4] hover:text-[#0B2426] dark:text-[#9ECACF] dark:hover:bg-[#113339] dark:hover:text-[#ECF9F9]"
                data-testid="button-change-image"
              >
                <RotateCcw size={16} /> Choose another
              </button>
              <button
                type="button"
                onClick={onAnalyze}
                disabled={isAnalyzing}
                className="focus-ring flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#14C8B8] via-[#0AB8C5] to-[#00A6D6] px-6 py-2.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(6,182,212,0.34)] transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 disabled:cursor-wait disabled:opacity-70"
                data-testid="button-analyze-scan"
              >
                {isAnalyzing ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                ) : (
                  <ScanLine size={17} />
                )}
                {isAnalyzing ? 'Reading image…' : 'Analyze this image'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-[22px] border-2 border-dashed border-[#9BD4D6] bg-white/55 px-5 pb-6 pt-10 dark:border-[#1B575E] dark:bg-[#061C20]/60 sm:px-10 sm:pb-8 sm:pt-12">
          {/* Decorative stethoscope accent on right */}
          <Stethoscope
            className="pointer-events-none absolute -right-4 top-10 h-32 w-32 rotate-[-16deg] text-[#14B8A6]/22 dark:text-[#2DD4BF]/14"
            strokeWidth={1.5}
            aria-hidden="true"
          />

          {/* Decorative subtle heart accent on left */}
          <Heart
            className="pointer-events-none absolute left-3 top-[42%] h-7 w-7 -rotate-12 fill-[#0D9488]/12 text-[#0D9488]/25 dark:fill-[#2DD4BF]/10 dark:text-[#2DD4BF]/20"
            aria-hidden="true"
          />

          {/* Subtle medical cross accents */}
          <span
            className="pointer-events-none absolute left-5 top-5 flex h-5 w-5 items-center justify-center text-lg font-black text-[#14B8A6]/35 dark:text-[#2DD4BF]/25"
            aria-hidden="true"
          >
            +
          </span>
          <span
            className="pointer-events-none absolute right-6 top-[56%] flex h-5 w-5 items-center justify-center text-base font-black text-[#14B8A6]/30 dark:text-[#2DD4BF]/22"
            aria-hidden="true"
          >
            +
          </span>

          {/* Subtle botanical leaf accents bottom-left & bottom-right */}
          <svg
            className="pointer-events-none absolute bottom-0 left-0 h-20 w-24 text-[#14B8A6]/28 dark:text-[#0F9D8E]/32"
            viewBox="0 0 120 100"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M0 100 C0 68, 22 46, 52 44 C46 74, 24 94, 0 100 Z" />
            <path d="M12 100 C24 72, 48 64, 72 72 C52 88, 32 98, 12 100 Z" opacity="0.7" />
          </svg>
          <svg
            className="pointer-events-none absolute bottom-0 right-0 h-20 w-24 text-[#14B8A6]/28 dark:text-[#0F9D8E]/32"
            viewBox="0 0 120 100"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M120 100 C120 68, 98 46, 68 44 C74 74, 96 94, 120 100 Z" />
            <path d="M108 100 C96 72, 72 64, 48 72 C68 88, 88 98, 108 100 Z" opacity="0.7" />
          </svg>

          <div className="relative mx-auto flex max-w-md flex-col items-center text-center">
            <PhotoPlusBadge />

            <h2 className="font-display text-[28px] font-extrabold tracking-[-.04em] text-[#0B2426] dark:text-[#F4FCFC] sm:text-[32px]">
              Start with a photo
            </h2>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#395F62] dark:text-[#B4D6D9]">
              For best results, use natural light and keep all text in frame.
            </p>

            <div className="mt-7 flex w-full max-w-sm flex-col gap-3">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="focus-ring flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-[#14C8B8] via-[#0DB4BD] to-[#00A2D4] px-6 py-3.5 text-[15px] font-extrabold text-white shadow-[0_12px_28px_rgba(6,182,212,0.38)] transition-all hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 active:brightness-95"
                data-testid="button-upload-image"
              >
                <Upload size={19} strokeWidth={2.4} /> Upload image
              </button>
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="focus-ring flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-full border border-[#0B5A61]/40 bg-gradient-to-r from-[#0A494F] to-[#06353A] px-6 py-3.5 text-[15px] font-extrabold text-white shadow-[0_10px_22px_rgba(5,45,50,0.32)] transition-all hover:-translate-y-0.5 hover:from-[#0E5D64] hover:to-[#08444A] active:translate-y-0 dark:border-[#1D7880]/70 dark:from-[#073D43] dark:to-[#04282C] dark:hover:from-[#0B525A] dark:hover:to-[#07383E]"
                data-testid="button-open-camera"
              >
                <Camera size={19} strokeWidth={2.2} /> Use camera
              </button>
            </div>

            <p className="mt-6 flex items-center justify-center gap-2 text-xs font-medium text-[#2A5356] dark:text-[#9FC7CA]">
              <ShieldCheck size={16} className="shrink-0 text-[#0D9488] dark:text-[#2DD4BF]" aria-hidden="true" />
              <span>JPG, PNG, WEBP · Your image stays private in this session.</span>
            </p>

            {/* Subtle ECG heartbeat pulse line + heart accent */}
            <svg
              className="mt-4 h-7 w-44 text-[#14B8A6]/75 dark:text-[#2DD4BF]/70"
              viewBox="0 0 180 28"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 15 H42 L48 15 L53 6 L59 23 L64 10 L69 15 H82"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M98 15 H176"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.45"
              />
              <path
                d="M90 22.5 C90 22.5 82 17.5 82 12 C82 9 84.5 7 87 7 C88.6 7 89.6 7.9 90 9 C90.4 7.9 91.4 7 93 7 C95.5 7 98 9 98 12 C98 17.5 90 22.5 90 22.5 Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="hidden"
        onChange={(event) => readFile(event.target.files?.[0])}
        data-testid="input-upload-image"
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => readFile(event.target.files?.[0])}
        data-testid="input-camera-capture"
      />
    </section>
  );
}
