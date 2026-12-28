import { Camera, FileImage, ImagePlus, RotateCcw, ScanLine, ShieldCheck, Upload, X } from 'lucide-react';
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
      className="card-surface rounded-[20px] p-4 sm:p-6"
      data-testid="card-scan-uploader"
    >
      {image ? (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                Ready to read
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Make sure the medicine name, dosage, or lab values are sharp and fully visible.
              </p>
            </div>
            <button
              type="button"
              onClick={onClear}
              className="focus-ring flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              aria-label="Clear selected image"
              data-testid="button-clear-scan"
            >
              <X size={18} />
            </button>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--surface-subtle)]">
            <div className="relative flex min-h-[220px] items-center justify-center p-4 sm:min-h-[280px]">
              <img
                src={image.dataUrl}
                alt="Selected scan preview"
                className="max-h-[320px] max-w-full rounded-xl object-contain"
                data-testid="img-scan-preview"
              />
              <span className="absolute bottom-3 left-3 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium text-[var(--ink)]">
                <FileImage size={14} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
                <span className="truncate">{image.fileName}</span>
              </span>
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--line)] bg-[var(--surface-card)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="focus-ring flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--line-control)] bg-[var(--surface-card)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)]"
                data-testid="button-change-image"
              >
                <RotateCcw size={16} aria-hidden="true" />
                Choose another
              </button>
              <button
                type="button"
                onClick={onAnalyze}
                disabled={isAnalyzing}
                className="focus-ring flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-6 py-2.5 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)] disabled:cursor-wait disabled:opacity-75"
                data-testid="button-analyze-scan"
              >
                {isAnalyzing ? (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                    aria-hidden="true"
                  />
                ) : (
                  <ScanLine size={17} aria-hidden="true" />
                )}
                {isAnalyzing ? 'Reading image…' : 'Analyze this image'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[14px] border border-dashed border-[var(--line-control)] bg-[var(--surface-subtle)]/65 px-5 py-10 text-center sm:px-10 sm:py-14">
          <div className="mx-auto flex max-w-md flex-col items-center">
            <span
              className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-card)] text-[var(--brand)]"
              aria-hidden="true"
            >
              <ImagePlus size={30} strokeWidth={1.75} />
            </span>

            <h2 className="font-display text-2xl font-bold tracking-[-0.025em] text-[var(--ink)] sm:text-[28px]">
              Start with a photo
            </h2>
            <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-[var(--ink-muted)]">
              Take or upload a clear photo of a medicine strip, box, prescription, or lab report.
            </p>

            <div className="mt-7 grid w-full max-w-sm gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="focus-ring flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-5 py-3 text-[15px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-hover)] active:opacity-95"
                data-testid="button-upload-image"
              >
                <Upload size={18} strokeWidth={2.2} aria-hidden="true" />
                Upload image
              </button>
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="focus-ring flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--line-control)] bg-[var(--surface-card)] px-5 py-3 text-[15px] font-bold text-[var(--ink)] transition-colors hover:bg-[var(--surface-hover)] active:opacity-95"
                data-testid="button-open-camera"
              >
                <Camera size={18} strokeWidth={2.2} aria-hidden="true" />
                Use camera
              </button>
            </div>

            <p className="mt-6 flex items-center justify-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
              <ShieldCheck size={15} className="shrink-0 text-[var(--brand)]" aria-hidden="true" />
              <span>JPG, PNG, WEBP · Your photo stays private in this session.</span>
            </p>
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
