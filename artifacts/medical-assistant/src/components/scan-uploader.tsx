import { Camera, FileImage, ImagePlus, RotateCcw, ScanLine, Upload, X } from 'lucide-react';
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

/**
 * Compress and resize an image file before sending to the API.
 *
 * Strategy:
 *  - HEIC/HEIF: pass through as-is (Gemini handles them; canvas can't re-encode them).
 *  - All others: draw onto a canvas capped at MAX_DIMENSION px on the long edge,
 *    then export as JPEG at QUALITY. This keeps almost every phone photo under 600 KB
 *    and well within the server's 4 MB hard cap.
 *
 * Returns a { dataUrl, mimeType } tuple.
 */
const MAX_DIMENSION = 1600; // px — enough detail for text on a medicine strip
const QUALITY = 0.82;       // JPEG quality — good text clarity at small file size

async function compressImage(
  file: File,
): Promise<{ dataUrl: string; mimeType: SelectedImage['mimeType'] }> {
  const originalMime = supportedMime(file.type);

  // HEIC/HEIF can't be decoded by the browser canvas; pass through unchanged.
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

      // Compute scaled dimensions, preserving aspect ratio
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

      // Always export as JPEG for maximum compression; PNG would be much larger
      const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
      resolve({ dataUrl, mimeType: 'image/jpeg' });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      // Fall back to raw read if the browser can't decode the image format
      const reader = new FileReader();
      reader.onload = () => resolve({ dataUrl: reader.result as string, mimeType: originalMime });
      reader.onerror = reject;
      reader.readAsDataURL(file);
    };

    img.src = objectUrl;
  });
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
        // Compression failed (e.g. very unusual format) — fall back to raw read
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
    <section className="surface-shadow relative overflow-hidden rounded-[24px] border border-[#D2E8E4] border-t-4 border-t-[#0D9488] border-l-4 border-l-[#0D9488] bg-white dark:border-[#1F4248] dark:border-t-[#2DD4BF] dark:border-l-[#2DD4BF] dark:bg-[#102A2E]" data-testid="card-scan-uploader">
      <div className="absolute right-0 top-0 h-44 w-44 translate-x-1/3 -translate-y-1/3 rounded-full bg-gradient-to-br from-[#CCFBF1] to-[#CFFAFE] opacity-60 dark:from-[#0D9488]/20 dark:to-[#06B6D4]/20" />
      <div className="relative p-5 sm:p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#CCFBF1] to-[#CFFAFE] text-[#0F766E] dark:from-[#134E4A] dark:to-[#164E63] dark:text-[#5EEAD4]">
              <ScanLine size={18} />
            </div>
            <h2 className="font-display text-[22px] font-extrabold tracking-[-.04em] text-[#113A36] dark:text-[#ECF9F9]">What would you like to understand?</h2>
            <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-[#587670] dark:text-[#A6C8CC]">Upload a clear photo of a medicine strip, box, or lab report. We’ll turn the important details into plain language.</p>
          </div>
          {image && (
            <button type="button" onClick={onClear} className="focus-ring rounded-full p-2 text-[#88a19b] transition-colors hover:bg-[#edf7f3] hover:text-[#35665d]" aria-label="Clear selected image" data-testid="button-clear-scan">
              <X size={19} />
            </button>
          )}
        </div>

        {image ? (
          <div className="overflow-hidden rounded-2xl border border-[#dcebe5] bg-[#f3f8f6]">
            <div className="relative flex min-h-[220px] items-center justify-center p-3 sm:min-h-[275px]">
              <img src={image.dataUrl} alt="Selected scan preview" className="max-h-[320px] max-w-full rounded-xl object-contain shadow-sm" data-testid="img-scan-preview" />
              <span className="absolute bottom-5 left-5 flex max-w-[calc(100%-40px)] items-center gap-2 rounded-full border border-[#d7e8e1] bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#55756d] shadow-sm">
                <FileImage size={14} className="shrink-0 text-[#2c9278]" />
                <span className="truncate">{image.fileName}</span>
              </span>
            </div>
            <div className="flex flex-col gap-3 border-t border-[#dfebe7] bg-white p-4 dark:border-[#1F4248] dark:bg-[#102A2E] sm:flex-row sm:items-center sm:justify-between">
              <button type="button" onClick={() => inputRef.current?.click()} className="focus-ring flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[#3C6865] transition-colors hover:bg-[#F2F9F8] hover:text-[#0D9488] dark:text-[#A6C8CC] dark:hover:bg-[#0C2125] dark:hover:text-[#2DD4BF]" data-testid="button-change-image">
                <RotateCcw size={16} /> Choose another
              </button>
              <button type="button" onClick={onAnalyze} disabled={isAnalyzing} className="focus-ring flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0D9488] to-[#06B6D4] px-5 py-2.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(6,182,212,0.28)] transition-all hover:-translate-y-0.5 hover:from-[#0F766E] hover:to-[#0891B2] active:translate-y-0 active:brightness-95 disabled:cursor-wait disabled:opacity-70" data-testid="button-analyze-scan">
                {isAnalyzing ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : <ScanLine size={17} />}
                {isAnalyzing ? 'Reading image…' : 'Analyze this image'}
              </button>
            </div>
          </div>
        ) : (
          <div className="dotted-grid rounded-2xl border border-dashed border-[#8CD5CC] bg-[#F8FEFD] p-5 dark:border-[#1F5158] dark:bg-[#0C2125] sm:p-8">
            <div className="mx-auto flex max-w-md flex-col items-center text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-white text-[#0D9488] shadow-[0_8px_24px_rgba(13,148,136,0.14)] dark:bg-[#102A2E] dark:text-[#2DD4BF]">
                <ImagePlus size={27} strokeWidth={1.7} />
              </div>
              <p className="font-display text-base font-bold text-[#113A36] dark:text-[#ECF9F9]">Start with a photo</p>
              <p className="mt-1 text-xs leading-relaxed text-[#587670] dark:text-[#A6C8CC]">For best results, use natural light and keep all text in frame.</p>
              <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row sm:justify-center">
                <button type="button" onClick={() => inputRef.current?.click()} className="focus-ring flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0D9488] to-[#06B6D4] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_24px_rgba(6,182,212,0.28)] transition-all hover:-translate-y-0.5 hover:from-[#0F766E] hover:to-[#0891B2] active:translate-y-0 active:brightness-95" data-testid="button-upload-image">
                  <Upload size={17} /> Upload image
                </button>
                <button type="button" onClick={() => cameraRef.current?.click()} className="focus-ring flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0891B2] to-[#14B8A6] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.24)] transition-all hover:-translate-y-0.5 hover:from-[#0E7490] hover:to-[#0D9488] active:translate-y-0 active:brightness-95" data-testid="button-open-camera">
                  <Camera size={17} /> Use camera
                </button>
              </div>
              <p className="mt-4 text-[11px] text-[#6B8A84] dark:text-[#90B8BD]">JPG, PNG, WEBP · Your image stays private in this session</p>
            </div>
          </div>
        )}
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" onChange={(event) => readFile(event.target.files?.[0])} data-testid="input-upload-image" />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => readFile(event.target.files?.[0])} data-testid="input-camera-capture" />
      </div>
    </section>
  );
}