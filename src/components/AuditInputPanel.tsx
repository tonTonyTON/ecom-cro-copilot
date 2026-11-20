import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Upload,
  X,
  Image as ImageIcon,
  ArrowRight,
  Globe,
  AlertCircle,
  Link2,
  BarChart3,
  ChevronDown,
} from 'lucide-react';
import type { AuditImageInput, AuditLanguage } from '../types/audit.ts';
import { funnelFormError } from '../utils/funnelForm.ts';
import type { FunnelFormValues } from '../utils/funnelForm.ts';
import { optimizeImageViaCanvas, normalizeAuditUrl } from '../utils/imageOptimizer.ts';

interface AuditInputPanelProps {
  url: string;
  onUrlChange: (url: string) => void;
  images: AuditImageInput[];
  onImagesChange: (images: AuditImageInput[]) => void;
  context: string;
  onContextChange: (context: string) => void;
  funnel: FunnelFormValues;
  onFunnelChange: (funnel: FunnelFormValues) => void;
  language: AuditLanguage;
  onLanguageChange: (language: AuditLanguage) => void;
  onRunAudit: () => void;
  isAnalyzing: boolean;
}

const SAMPLE_PRESETS = [
  {
    id: 'pl-pdp',
    label: 'Polish Mobile PDP',
    url: 'https://lumina-skincare.pl/produkty/serum-witamina-c-15',
    imageUrl: '/src/assets/images/sample_pl_mobile_pdp_1795087211286.jpg',
    fileName: 'lumina-skincare-mobile-pdp.jpg',
    context:
      'Mobile product page (iPhone viewport), Polish skincare store, 149 PLN serum. Evaluate above-the-fold CTA contrast, cookie banner intrusion, and PL payment/delivery trust signals.',
  },
  {
    id: 'eu-checkout',
    label: 'EU Checkout Flow',
    url: 'https://urbanblast.pl/checkout',
    imageUrl: '/src/assets/images/sample_eu_checkout_flow_1795087211945.jpg',
    fileName: 'urbanblast-checkout-desktop.jpg',
    context:
      'Desktop checkout page, Polish/EU electronics store, 599 PLN wireless headphones. Evaluate form friction, shipping surprise, and missing BLIK / InPost Paczkomaty.',
  },
];

const FUNNEL_FIELDS: ReadonlyArray<{
  key: 'sessions' | 'productViews' | 'addToCart' | 'checkoutStart' | 'purchases';
  label: string;
}> = [
  { key: 'sessions', label: 'Sessions' },
  { key: 'productViews', label: 'Product views' },
  { key: 'addToCart', label: 'Add to cart' },
  { key: 'checkoutStart', label: 'Checkout started' },
  { key: 'purchases', label: 'Purchases' },
];

const FUNNEL_INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-[#DFDFDA] bg-white px-2.5 py-1.5 text-xs tabular-nums text-[#111214] placeholder:text-[#9A9CA2] focus:border-[#111214] focus:outline-none focus:ring-2 focus:ring-[#111214]/10 disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#181A1F] dark:text-white dark:placeholder:text-neutral-500';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AuditInputPanel: React.FC<AuditInputPanelProps> = ({
  url,
  onUrlChange,
  images,
  onImagesChange,
  context,
  onContextChange,
  funnel,
  onFunnelChange,
  language,
  onLanguageChange,
  onRunAudit,
  isAnalyzing,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const trimmedUrl = url.trim();
  const hasValidUrl = normalizeAuditUrl(trimmedUrl) !== null;
  const showUrlInvalidHint = trimmedUrl.length > 0 && !hasValidUrl;
  const funnelError = funnelFormError(funnel);
  const canRunAudit = !isAnalyzing && funnelError === null && (hasValidUrl || images.length > 0);

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      setUploadError(null);
      const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
      const incoming = Array.from(fileList);

      const imageFiles = incoming.filter((f) => validTypes.includes(f.type));
      if (imageFiles.length === 0) {
        setUploadError('Unsupported file type. Upload PNG, JPG, or WebP screenshots.');
        return;
      }

      const remainingSlots = 2 - images.length;
      if (remainingSlots <= 0) {
        setUploadError('Maximum of 2 screenshots reached. Remove one to replace it.');
        return;
      }

      const filesToRead = imageFiles.slice(0, remainingSlots);
      for (const file of filesToRead) {
        if (file.size > 15 * 1024 * 1024) {
          setUploadError('Each screenshot must be under 15 MB before compression.');
          return;
        }
      }

      try {
        const optimized = await Promise.all(
          filesToRead.map((file) =>
            optimizeImageViaCanvas(file, file.name || 'screenshot.jpg'),
          ),
        );
        onImagesChange([...images, ...optimized]);
      } catch {
        setUploadError('Could not process the selected image. Please try another file.');
      }
    },
    [images, onImagesChange],
  );

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isAnalyzing) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        processFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isAnalyzing, processFiles]);

  const handleLoadSample = async (preset: (typeof SAMPLE_PRESETS)[number]) => {
    if (isAnalyzing || loadingSampleId) return;
    setUploadError(null);
    setLoadingSampleId(preset.id);
    try {
      const res = await fetch(preset.imageUrl);
      if (!res.ok) throw new Error('Sample screenshot unavailable.');
      const blob = await res.blob();
      const optimized = await optimizeImageViaCanvas(blob, preset.fileName);
      onUrlChange(preset.url);
      onImagesChange([optimized]);
      onContextChange(preset.context);
    } catch {
      setUploadError('Could not load sample screenshot. Please upload your own image.');
    } finally {
      setLoadingSampleId(null);
    }
  };

  const removeImage = (id: string) => {
    setUploadError(null);
    onImagesChange(images.filter((img) => img.id !== id));
  };

  return (
    <aside className="rounded-2xl border border-[#E5E5E0] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
      <div className="mb-5 border-b border-[#EBEBE6] pb-4 dark:border-white/[0.07]">
        <h2 className="font-display text-base font-semibold text-[#111214] dark:text-white">
          Audit Target
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#6B6E75] dark:text-neutral-400">
          Enter a store or marketplace URL and optionally attach screenshots for a 5-pillar PL/EU
          CRO review.
        </p>
      </div>

      {/* Primary Field: Product or Store URL */}
      <div className="space-y-2">
        <label
          htmlFor="audit-url"
          className="flex items-center gap-1.5 text-xs font-semibold text-[#111214] dark:text-neutral-200"
        >
          <Link2 className="h-3.5 w-3.5 text-[#6B6E75] dark:text-neutral-400" />
          <span>Product or Store URL</span>
        </label>
        <input
          id="audit-url"
          type="url"
          disabled={isAnalyzing}
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canRunAudit) {
              e.preventDefault();
              onRunAudit();
            }
          }}
          placeholder="https://allegro.pl/oferta/... or sklep.pl"
          aria-invalid={showUrlInvalidHint}
          className={`w-full rounded-xl border bg-[#FAFAF8] px-3.5 py-2.5 text-sm text-[#111214] placeholder:text-[#9A9CA2] focus:bg-white focus:outline-none focus:ring-2 disabled:opacity-60 dark:bg-[#181A1F] dark:text-white dark:placeholder:text-neutral-500 dark:focus:bg-[#121417] ${
            showUrlInvalidHint
              ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-500/20 dark:border-amber-600'
              : 'border-[#DFDFDA] focus:border-[#111214] focus:ring-[#111214]/10 dark:border-white/[0.1] dark:focus:border-white/40 dark:focus:ring-white/10'
          }`}
        />
        {showUrlInvalidHint ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Enter a complete URL including domain (e.g., https://sklep.pl/produkt).
          </p>
        ) : (
          <p className="text-[11px] leading-relaxed text-[#7A7D84] dark:text-neutral-400">
            Shopify, WooCommerce, PrestaShop, Allegro, OLX, Amazon, Empik
          </p>
        )}
      </div>

      {/* Secondary Optional Field: Screenshots (0/2) */}
      <div className="mt-5 space-y-3 border-t border-[#EBEBE6] pt-5 dark:border-white/[0.07]">
        <div className="flex items-center justify-between">
          <label
            htmlFor="screenshot-upload"
            className="text-xs font-semibold text-[#111214] dark:text-neutral-200"
          >
            Screenshots ({images.length}/2){' '}
            <span className="font-normal text-[#7A7D84] dark:text-neutral-400">(optional)</span>
          </label>
          <span className="text-[11px] text-[#7A7D84] dark:text-neutral-400">
            1280px JPEG · paste OK
          </span>
        </div>

        {images.length < 2 && (
          <div
            role="button"
            tabIndex={0}
            onClick={() => !isAnalyzing && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isAnalyzing) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isAnalyzing) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (!isAnalyzing && e.dataTransfer.files.length > 0) {
                processFiles(e.dataTransfer.files);
              }
            }}
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              isDragging
                ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                : 'border-[#D9D9D3] bg-[#FAFAF8] hover:border-[#B5B5AE] hover:bg-[#F3F3EF] dark:border-white/[0.12] dark:bg-[#17191E] dark:hover:border-white/25 dark:hover:bg-[#1D2026]'
            } ${isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
          >
            <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full border border-[#E5E5E0] bg-white text-[#6B6E75] transition-colors group-hover:text-[#111214] dark:border-white/[0.1] dark:bg-[#121417] dark:text-neutral-300">
              <Upload className="h-3.5 w-3.5" />
            </div>
            <p className="text-xs font-medium text-[#111214] dark:text-neutral-200">
              {images.length === 0
                ? 'Drop optional screenshots or browse'
                : 'Add second screenshot (optional)'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#7A7D84] dark:text-neutral-400">
              PDP above-the-fold, cart drawer, or checkout
            </p>
            <input
              id="screenshot-upload"
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              disabled={isAnalyzing}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  processFiles(e.target.files);
                  e.target.value = '';
                }
              }}
              className="sr-only"
            />
          </div>
        )}

        {/* Uploaded Image Previews */}
        {images.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
            {images.map((img, index) => (
              <div
                key={img.id}
                className="overflow-hidden rounded-xl border border-[#E5E5E0] bg-[#FAFAF8] dark:border-white/[0.09] dark:bg-[#17191E]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F1F1EE] dark:bg-[#0E1013]">
                  <img
                    src={img.previewUrl}
                    alt={`Uploaded store screenshot ${index + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => removeImage(img.id)}
                    aria-label={`Remove screenshot ${img.name}`}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-[#E5E5E0] bg-white/95 text-[#111214] shadow-xs transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 dark:border-white/[0.12] dark:bg-[#181A1F]/95 dark:text-neutral-200 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#EBEBE6] px-3 py-2 text-xs dark:border-white/[0.07]">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium text-[#37393E] dark:text-neutral-300">
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#8A8D93]" />
                    <span className="truncate">{img.name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#7A7D84] dark:text-neutral-400">
                    {formatBytes(img.sizeBytes)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Sample Loaders when empty */}
        {images.length === 0 && !trimmedUrl && (
          <div className="pt-1">
            <p className="mb-2 text-[11px] font-medium text-[#7A7D84] dark:text-neutral-400">
              Try a sample store capture:
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isAnalyzing || loadingSampleId !== null}
                  onClick={() => handleLoadSample(preset)}
                  className="rounded-full border border-[#E2E2DD] bg-white px-3 py-1 text-xs font-medium text-[#37393E] transition-colors hover:border-[#C9C9C2] hover:bg-[#F5F5F2] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 dark:border-white/[0.12] dark:bg-[#17191E] dark:text-neutral-300 dark:hover:bg-[#1E2128]"
                >
                  {loadingSampleId === preset.id ? 'Loading...' : preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {/* Optional Context Textarea */}
      <div className="mt-5 space-y-2 border-t border-[#EBEBE6] pt-5 dark:border-white/[0.07]">
        <label
          htmlFor="audit-context"
          className="block text-xs font-semibold text-[#111214] dark:text-neutral-200"
        >
          Additional Context{' '}
          <span className="font-normal text-[#7A7D84] dark:text-neutral-400">(optional)</span>
        </label>
        <textarea
          id="audit-context"
          rows={2}
          disabled={isAnalyzing}
          value={context}
          onChange={(e) => onContextChange(e.target.value)}
          placeholder="e.g., Mobile view, Shopify store, high cart abandonment at shipping step"
          className="w-full rounded-xl border border-[#DFDFDA] bg-[#FAFAF8] px-3.5 py-2 text-sm text-[#111214] placeholder:text-[#9A9CA2] focus:border-[#111214] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#111214]/10 disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#181A1F] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-white/40 dark:focus:bg-[#121417]"
        />
      </div>

      {/* Optional collapsible funnel metrics */}
      <details className="group mt-5 rounded-xl border border-[#E5E5E0] bg-[#FAFAF8] open:bg-white dark:border-white/[0.09] dark:bg-[#17191E] dark:open:bg-[#121417]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-[#111214] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-neutral-200 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-1.5">
            <BarChart3 className="h-3.5 w-3.5 text-[#6B6E75] dark:text-neutral-400" />
            Funnel metrics{' '}
            <span className="font-normal text-[#7A7D84] dark:text-neutral-400">(optional)</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-[#6B6E75] transition-transform group-open:rotate-180 dark:text-neutral-400" />
        </summary>
        <div className="space-y-3 border-t border-[#EBEBE6] px-3.5 pb-3.5 pt-3 dark:border-white/[0.07]">
          <p className="text-[11px] leading-relaxed text-[#7A7D84] dark:text-neutral-400">
            Numbers for one period (e.g. last 30 days) from GA4 or your shop admin. The AI will focus on the
            step where you lose the most money. Fill in any fields you have.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            {FUNNEL_FIELDS.map(({ key, label }) => (
              <label key={key} className="block text-[11px] font-medium text-[#37393E] dark:text-neutral-300">
                {label}
                <input
                  type="text"
                  inputMode="decimal"
                  disabled={isAnalyzing}
                  value={funnel[key]}
                  onChange={(e) => onFunnelChange({ ...funnel, [key]: e.target.value })}
                  placeholder="0"
                  className={FUNNEL_INPUT_CLASS}
                />
              </label>
            ))}
            <label className="block text-[11px] font-medium text-[#37393E] dark:text-neutral-300">
              Avg. order value
              <input
                type="text"
                inputMode="decimal"
                disabled={isAnalyzing}
                value={funnel.avgOrderValue}
                onChange={(e) => onFunnelChange({ ...funnel, avgOrderValue: e.target.value })}
                placeholder="0"
                className={FUNNEL_INPUT_CLASS}
              />
            </label>
            <label className="block text-[11px] font-medium text-[#37393E] dark:text-neutral-300">
              Currency
              <input
                type="text"
                maxLength={5}
                disabled={isAnalyzing}
                value={funnel.currency}
                onChange={(e) => onFunnelChange({ ...funnel, currency: e.target.value })}
                placeholder="PLN"
                className={FUNNEL_INPUT_CLASS}
              />
            </label>
          </div>
          {funnelError && (
            <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-400">
              {funnelError}
            </p>
          )}
        </div>
      </details>

      {/* Output Language Dropdown */}
      <div className="mt-4 space-y-2">
        <label
          htmlFor="output-language"
          className="flex items-center gap-1.5 text-xs font-semibold text-[#111214] dark:text-neutral-200"
        >
          <Globe className="h-3.5 w-3.5 text-[#6B6E75] dark:text-neutral-400" />
          Report Language
        </label>
        <select
          id="output-language"
          disabled={isAnalyzing}
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as AuditLanguage)}
          className="w-full rounded-xl border border-[#DFDFDA] bg-[#FAFAF8] px-3.5 py-2.5 text-sm font-medium text-[#111214] focus:border-[#111214] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#111214]/10 disabled:opacity-60 dark:border-white/[0.1] dark:bg-[#181A1F] dark:text-white dark:focus:border-white/40 dark:focus:bg-[#121417]"
        >
          <option value="pl">Polski (Polish)</option>
          <option value="uk">Українська (Ukrainian)</option>
          <option value="en">English</option>
        </select>
      </div>

      {/* Primary Action CTA */}
      <div className="mt-6">
        <button
          type="button"
          disabled={!canRunAudit}
          onClick={onRunAudit}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#E5E5E0] disabled:text-[#8A8D93] dark:disabled:bg-white/[0.08] dark:disabled:text-neutral-500"
        >
          <span>{isAnalyzing ? 'Analyzing Target...' : 'Run CRO Audit'}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
        {!hasValidUrl && images.length === 0 && (
          <p className="mt-2.5 text-center text-[11px] text-[#7A7D84] dark:text-neutral-400">
            Enter a valid URL or attach at least 1 screenshot to run the audit.
          </p>
        )}
      </div>
    </aside>
  );
};
