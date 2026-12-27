import React, { useState, useCallback, useRef, useEffect } from "react";
import { Upload, Sparkles, Pencil, Image, Film, X, Loader2, ChevronRight, HelpCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { GrokMode } from "@/hooks/useGrokApi";
import { isImageLike, prepareImage } from "@/lib/prepareImage";
import { toast } from "@/hooks/use-toast";
import { isWeb3 } from "@/lib/edition";
import { costText } from "@/lib/web3";

interface SimpleModeProps {
  onSubmit: (data: { prompt: string; imageUrl?: string; extraImageUrls?: string[] }) => void;
  isLoading: boolean;
  creditCost?: number;
  totalCredits?: number;
  onModeChange: (mode: GrokMode) => void;
  onImageUrlChange: (url: string) => void;
  currentMode: GrokMode;
  /** Set by deep links (Library edit/animate, shared prompts). */
  initialPrompt?: string;
  initialImageUrl?: string;
  /** HD edit toggle. Left out when the active edit engine has no HD option. */
  editHd?: boolean;
  onEditHdChange?: (on: boolean) => void;
  /** Extra credits HD costs over a standard edit (0 = free). */
  editHdExtra?: number;
  /** HD video toggle. Left out when the active video engine has no HD option. */
  videoHd?: boolean;
  onVideoHdChange?: (on: boolean) => void;
  videoHdCost?: number;
}

type SimpleTab = { id: GrokMode; labelKey: string; shortKey: string; icon: React.ElementType; descKey: string };

const SIMPLE_TABS: SimpleTab[] = [
  { id: "edit-image" as GrokMode, labelKey: "simple.editImage", shortKey: "simple.editShort", icon: Pencil, descKey: "simple.descEdit" },
  { id: "text-to-image" as GrokMode, labelKey: "simple.createImage", shortKey: "simple.createShort", icon: Image, descKey: "simple.descCreate" },
  { id: "image-to-video" as GrokMode, labelKey: "simple.makeVideo", shortKey: "simple.videoShort", icon: Film, descKey: "simple.descVideo" },
];

const SIMPLE_SUGGESTION_KEYS: Record<string, string[]> = {
  "edit-image": [
    "simple.suggestEditPainting",
    "simple.suggestEditSunset",
    "simple.suggestEditNeon",
    "simple.suggestEditAnime",
    "simple.suggestEditRemoveBg",
    "simple.suggestEditLighting",
  ],
  "text-to-image": [
    "simple.suggestCreateCyber",
    "simple.suggestCreateLandscape",
    "simple.suggestCreateCat",
    "simple.suggestCreateAbstract",
    "simple.suggestCreateSpace",
    "simple.suggestCreateCoffee",
  ],
  "image-to-video": [
    "simple.suggestVideoZoom",
    "simple.suggestVideoPan",
    "simple.suggestVideoWind",
    "simple.suggestVideoParticles",
  ],
};

/* ── Walkthrough Steps ────────────────────────────────────── */

interface WalkthroughStep {
  target: string;
  titleKey: string;
  descKey: string;
  position: "top" | "bottom";
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  { target: "tour-tabs", titleKey: "simple.tourPickTab", descKey: "simple.tourPickTabDesc", position: "bottom" },
  { target: "tour-upload", titleKey: "simple.tourUpload", descKey: "simple.tourUploadDesc", position: "bottom" },
  { target: "tour-prompt", titleKey: "simple.tourDescribe", descKey: "simple.tourDescribeDesc", position: "top" },
  { target: "tour-generate", titleKey: "simple.tourGenerate", descKey: "simple.tourGenerateDesc", position: "top" },
];

const TOUR_STORAGE_KEY = "simple-walkthrough-done";

const SimpleMode: React.FC<SimpleModeProps> = ({
  onSubmit,
  isLoading,
  creditCost,
  totalCredits,
  onModeChange,
  onImageUrlChange,
  currentMode,
  initialPrompt,
  initialImageUrl,
  editHd,
  onEditHdChange,
  editHdExtra = 0,
  videoHd,
  onVideoHdChange,
  videoHdCost,
}) => {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  // Deep links hand over a prompt or an image; Advanced mode's form already
  // took them, but Quick Create — the default — dropped both.
  useEffect(() => { if (initialPrompt) setPrompt(initialPrompt); }, [initialPrompt]);
  useEffect(() => { if (initialImageUrl) setImagePreview(initialImageUrl); }, [initialImageUrl]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Walkthrough state
  const [tourStep, setTourStep] = useState<number>(() => {
    if (localStorage.getItem(TOUR_STORAGE_KEY)) return -1;
    return 0;
  });
  const isTourActive = tourStep >= 0 && tourStep < WALKTHROUGH_STEPS.length;

  // Ensure tour starts on edit-image so the upload step makes sense
  const tourInitRef = useRef(false);
  useEffect(() => {
    if (tourStep === 0 && !tourInitRef.current) {
      tourInitRef.current = true;
      if (currentMode !== "edit-image") {
        onModeChange("edit-image" as GrokMode);
      }
    }
  }, [tourStep, currentMode, onModeChange]);

  const advanceTour = useCallback(() => {
    setTourStep(prev => {
      const next = prev + 1;
      if (next >= WALKTHROUGH_STEPS.length) {
        localStorage.setItem(TOUR_STORAGE_KEY, "1");
        return -1;
      }
      return next;
    });
  }, []);

  const dismissTour = useCallback(() => {
    setTourStep(-1);
    localStorage.setItem(TOUR_STORAGE_KEY, "1");
  }, []);

  const activeTab = SIMPLE_TABS.find(t => t.id === currentMode) ? currentMode : "edit-image";

  const handleTabChange = useCallback((mode: GrokMode) => {
    onModeChange(mode);
    if (mode === "text-to-image") {
      setImagePreview(null);
      onImageUrlChange("");
    }
  }, [onModeChange, onImageUrlChange]);

  const handleImageUpload = useCallback(async (file: File) => {
    let blob: Blob;
    try {
      blob = await prepareImage(file, { maxDim: 4096 });
    } catch (err: any) {
      console.error("[SimpleMode] normalize failed", err);
      toast({ title: "Couldn't use that image", description: err?.message, variant: "destructive" });
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      setImagePreview(dataUrl);
      onImageUrlChange(dataUrl);
      // Auto-advance tour when image is uploaded
      if (tourStep === 1) advanceTour();
    };
    reader.readAsDataURL(blob);
  }, [onImageUrlChange, tourStep, advanceTour]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) handleImageUpload(file);
  }, [handleImageUpload]);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (await isImageLike(file))) handleImageUpload(file);
  }, [handleImageUpload]);

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      // Accept anything image-ish OR HEIC/MOV (which sometimes report empty type)
      if (item.type.startsWith("image/") || item.type === "" || item.type === "video/quicktime") {
        const file = item.getAsFile();
        if (file) { handleImageUpload(file); break; }
      }
    }
  }, [handleImageUpload]);

  const clearImage = useCallback(() => {
    setImagePreview(null);
    onImageUrlChange("");
  }, [onImageUrlChange]);

  const handleGenerate = useCallback(() => {
    if (!prompt.trim()) return;
    const needsImage = activeTab === "edit-image" || activeTab === "image-to-video";
    if (needsImage && !imagePreview) return;
    onSubmit({ prompt: prompt.trim(), imageUrl: imagePreview || undefined });
    // Finish tour on generate
    if (tourStep === 3) {
      localStorage.setItem(TOUR_STORAGE_KEY, "1");
      setTourStep(-1);
    }
  }, [prompt, imagePreview, activeTab, onSubmit, tourStep]);

  const needsImage = activeTab === "edit-image" || activeTab === "image-to-video";
  const canGenerate = prompt.trim().length > 0 && (!needsImage || !!imagePreview) && !isLoading;
  const insufficientCredits = creditCost !== undefined && totalCredits !== undefined && totalCredits < creditCost;

  const suggestionKeys = SIMPLE_SUGGESTION_KEYS[activeTab] || [];

  return (
    <div className="space-y-4 relative">
      {/* Backdrop overlay when tour is active */}
      {isTourActive && (
        <div
          className="fixed inset-0 bg-background/60 backdrop-blur-[2px] z-40"
          onClick={dismissTour}
        />
      )}

      {/* Tab bar */}
      <div className="relative" data-tour="tour-tabs">
        {isTourActive && tourStep === 0 && <TourTooltip step={WALKTHROUGH_STEPS[0]} onNext={advanceTour} onDismiss={dismissTour} stepNum={0} totalSteps={WALKTHROUGH_STEPS.length} />}
        <div className={`flex gap-1 p-1 bg-card/40 border border-border/50 rounded-lg transition-all ${isTourActive && tourStep === 0 ? "relative z-50 ring-2 ring-primary/50 ring-offset-2 ring-offset-background rounded-lg" : ""}`}>
          {SIMPLE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`
                  flex-1 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 sm:py-2.5 rounded-md transition-all duration-200 font-mono-share text-xs
                  ${isActive
                    ? "bg-primary/10 border border-primary/30 text-primary shadow-sm"
                    : "text-muted-foreground/60 hover:text-foreground/80 hover:bg-card/60"
                  }
                `}
              >
                <Icon className="w-4 h-4" />
                {/* Phones got three unlabelled icons. They now get a short label under
                    the icon; the full label returns from sm: up. */}
                <span className="sm:hidden text-xs leading-none">{t(tab.shortKey, { defaultValue: t(tab.labelKey) })}</span>
                <span className="hidden sm:inline">{t(tab.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Description */}
      <p className="font-mono-share text-xs text-muted-foreground/60 text-center">
        {t(SIMPLE_TABS.find(tb => tb.id === activeTab)?.descKey ?? "")}
      </p>

      {/* Image upload area (for edit & video modes) */}
      {needsImage && (
        <div className="relative" data-tour="tour-upload">
          {isTourActive && tourStep === 1 && <TourTooltip step={WALKTHROUGH_STEPS[1]} onNext={advanceTour} onDismiss={dismissTour} stepNum={1} totalSteps={WALKTHROUGH_STEPS.length} />}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`
              relative rounded-lg border-2 border-dashed transition-all duration-200 overflow-hidden
              ${imagePreview
                ? "border-primary/30 bg-card/30"
                : dragOver
                  ? "border-primary/60 bg-primary/5"
                  : "border-border/50 bg-card/20 hover:border-primary/30"
              }
              ${isTourActive && tourStep === 1 ? "relative z-50 ring-2 ring-primary/50 ring-offset-2 ring-offset-background rounded-lg" : ""}
            `}
          >
            {imagePreview ? (
              <div className="relative">
                <img
                  src={imagePreview}
                  alt="Upload preview"
                  className="w-full max-h-64 object-contain"
                />
                <button
                  onClick={clearImage}
                  className="absolute top-2 right-2 p-1.5 bg-background/80 backdrop-blur-sm rounded-full text-muted-foreground hover:text-destructive transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-12 flex flex-col items-center gap-3 cursor-pointer"
              >
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <Upload className="w-5 h-5 text-primary/60" />
                </div>
                <div className="text-center">
                  <p className="font-mono-share text-sm text-foreground/70">
                    {t("simple.dropImage")}
                  </p>
                  <p className="font-mono-share text-tiny text-muted-foreground/60 mt-1">
                    {t("simple.fileSupport")}
                  </p>
                </div>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif,.hif,.mov,video/quicktime"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>
      )}

      {/* Prompt input */}
      <div className="relative" data-tour="tour-prompt" onPaste={handlePaste}>
        {isTourActive && tourStep === 2 && <TourTooltip step={WALKTHROUGH_STEPS[2]} onNext={advanceTour} onDismiss={dismissTour} stepNum={2} totalSteps={WALKTHROUGH_STEPS.length} />}
        <textarea
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            // Auto-advance when user starts typing
            if (tourStep === 2 && e.target.value.trim().length > 3) advanceTour();
          }}
          placeholder={
            activeTab === "edit-image"
              ? t("simple.placeholderEdit")
              : activeTab === "image-to-video"
                ? t("simple.placeholderAnimate")
                : t("simple.placeholderCreate")
          }
          rows={3}
          className={`w-full bg-card/60 border border-border/50 rounded-lg px-4 py-3 text-sm font-mono-share text-foreground placeholder:text-muted-foreground/60 resize-none outline-none focus:border-primary/50 transition-colors ${isTourActive && tourStep === 2 ? "relative z-50 ring-2 ring-primary/50 ring-offset-2 ring-offset-background" : ""}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && canGenerate) {
              e.preventDefault();
              handleGenerate();
            }
          }}
        />
      </div>

      {/* Suggestion chips */}
      {!prompt && (
        <div className={`flex flex-wrap gap-1.5 ${isTourActive && tourStep === 2 ? "relative z-50" : ""}`}>
          {suggestionKeys.slice(0, 4).map((key) => {
            const label = t(key);
            return (
              <button
                key={key}
                onClick={() => {
                  setPrompt(label);
                  if (tourStep === 2) advanceTour();
                }}
                className="px-2.5 py-1.5 rounded-full border border-border/40 bg-card/30 font-mono-share text-tiny text-muted-foreground/60 hover:text-foreground hover:border-primary/30 hover:bg-primary/5 transition-all"
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* HD toggle (edits only) */}
      {activeTab === "edit-image" && onEditHdChange && (
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/40 bg-card/30 cursor-pointer">
          <span className="font-mono-share text-tiny text-muted-foreground">
            HD (1.5x size, slower)
            <span className="text-primary/70 ml-1.5">{editHdExtra > 0 ? `+${editHdExtra} cr` : "no extra cost"}</span>
          </span>
          <input
            type="checkbox"
            checked={!!editHd}
            onChange={(e) => onEditHdChange(e.target.checked)}
            className="accent-primary w-4 h-4"
          />
        </label>
      )}

      {/* HD toggle (video only) */}
      {activeTab === "image-to-video" && onVideoHdChange && (
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border/40 bg-card/30 cursor-pointer">
          <span className="font-mono-share text-tiny text-muted-foreground">
            HD (1280 wide, about 3x slower)
            {videoHdCost !== undefined && <span className="text-primary/70 ml-1.5">{videoHdCost} cr</span>}
          </span>
          <input
            type="checkbox"
            checked={!!videoHd}
            onChange={(e) => onVideoHdChange(e.target.checked)}
            className="accent-primary w-4 h-4"
          />
        </label>
      )}

      {/* Generate button */}
      <div className="relative" data-tour="tour-generate">
        {isTourActive && tourStep === 3 && <TourTooltip step={WALKTHROUGH_STEPS[3]} onNext={advanceTour} onDismiss={dismissTour} stepNum={3} totalSteps={WALKTHROUGH_STEPS.length} />}
        <button
          onClick={handleGenerate}
          disabled={!canGenerate || insufficientCredits}
          className={`
            w-full flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg font-orbitron text-sm font-bold tracking-wider transition-all duration-200
            ${canGenerate && !insufficientCredits
              ? "bg-primary/20 border border-primary/50 text-primary hover:bg-primary/30 hover:border-primary hover:shadow-glow-live"
              : "bg-card/30 border border-border/30 text-muted-foreground/60 cursor-not-allowed"
            }
            ${isTourActive && tourStep === 3 ? "relative z-50 ring-2 ring-primary/50 ring-offset-2 ring-offset-background" : ""}
          `}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("simple.generatingBtn")}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              {activeTab === "edit-image" ? t("simple.applyEdit") : activeTab === "image-to-video" ? t("simple.animateBtn") : t("simple.generateBtn")}
              {creditCost !== undefined && (
                <span className="ml-1 text-xs font-mono-share opacity-60">
                  ({costText(creditCost, isWeb3)})
                </span>
              )}
            </>
          )}
        </button>
      </div>

      {/* Insufficient credits warning */}
      {insufficientCredits && (
        <p className="text-center font-mono-share text-tiny text-destructive/70">
          {isWeb3 ? `Not enough XRGE — this costs ${costText(creditCost!, true)}. Deposit XRGE in the bank.` : t("simple.insufficientCredits", { cost: creditCost, balance: totalCredits })}
        </p>
      )}

      {/* Restart Tour */}
      {!isTourActive && (
        <button
          onClick={() => {
            localStorage.removeItem(TOUR_STORAGE_KEY);
            localStorage.removeItem("results-tip-seen");
            tourInitRef.current = false;
            onModeChange("edit-image" as GrokMode);
            setTourStep(0);
          }}
          className="mx-auto flex items-center gap-1 font-mono-share text-tiny text-muted-foreground/60 hover:text-primary/60 transition-colors"
        >
          <HelpCircle className="w-3 h-3" />
          {t("simple.restartTour")}
        </button>
      )}
    </div>
  );
};

/* ── Tour Tooltip Component ───────────────────────────────── */

interface TourTooltipProps {
  step: WalkthroughStep;
  onNext: () => void;
  onDismiss: () => void;
  stepNum: number;
  totalSteps: number;
}

const TourTooltip: React.FC<TourTooltipProps> = ({ step, onNext, onDismiss, stepNum, totalSteps }) => {
  const { t } = useTranslation();
  const isLast = stepNum === totalSteps - 1;
  const isTop = step.position === "top";

  return (
    <div className={`absolute left-1/2 -translate-x-1/2 z-[60] animate-slide-up ${isTop ? "bottom-full mb-3" : "top-full mt-3"}`}>
      <div className="relative bg-card border border-primary/40 rounded-lg px-4 py-3 shadow-xl shadow-primary/10 w-[280px] sm:w-[320px]">
        {/* Arrow */}
        <div className={`absolute left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-card border-primary/40 ${
          isTop ? "bottom-[-7px] border-r border-b" : "-top-[7px] border-l border-t"
        }`} />

        {/* Step indicator dots */}
        <div className="flex items-center gap-1.5 mb-2">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                i === stepNum ? "bg-primary" : i < stepNum ? "bg-primary/40" : "bg-border"
              }`}
            />
          ))}
          <span className="ml-auto font-mono-share text-micro text-muted-foreground/60">
            {stepNum + 1}/{totalSteps}
          </span>
        </div>

        {/* Content */}
        <h4 className="font-orbitron text-xs font-bold text-primary tracking-wide mb-1 relative z-10">
          {t(step.titleKey)}
        </h4>
        <p className="font-mono-share text-xs text-foreground/70 leading-relaxed relative z-10">
          {t(step.descKey)}
        </p>

        {/* Actions */}
        <div className="flex items-center justify-between mt-3 relative z-10">
          <button
            onClick={onDismiss}
            className="font-mono-share text-tiny text-muted-foreground/70 hover:text-foreground transition-colors"
          >
            {t("simple.tourSkip")}
          </button>
          <button
            onClick={onNext}
            className="flex items-center gap-1 font-mono-share text-tiny font-bold text-primary hover:text-primary/80 transition-colors"
          >
            {isLast ? t("simple.tourFinish") : t("simple.tourNext")}
            {!isLast && <ChevronRight className="w-3 h-3" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SimpleMode;
