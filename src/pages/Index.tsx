import React, { useState, useCallback, useRef, useEffect, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Terminal, Key, Coins, Shield, Eye, MessageCircle, HelpCircle, Server, Zap, Cpu, ChevronDown, Film, X, AlertCircle, CheckCircle2, Upload, Users, Image, Code, ToggleLeft, ToggleRight, Gift, Rss, BadgeCheck, MoreHorizontal, Star, LifeBuoy } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CyberLayout from "@/components/CyberLayout";
import EasyMode from "@/components/easy/EasyMode";
import { resolveCreateMode, setCreateMode, type CreateMode } from "@/lib/createMode";
import StoriesBar from "@/components/StoriesBar";
import MobileBottomNav from "@/components/MobileBottomNav";
import MobileCreditsPill from "@/components/MobileCreditsPill";
import DesktopChatLink, { DesktopMessagesLink } from "@/components/DesktopChatLink";
import PreferencesDialog from "@/components/PreferencesDialog";
import SocialProofToast from "@/components/SocialProofToast";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { normalizeToImageBlob } from "@/lib/heicConvert";
// Lazy-load the 3D orb — Three.js is ~800 KB and not needed for initial render
const GrokOrb = lazyWithRetry(() => import("@/components/GrokOrb"), "grok-orb");
import GlitchText from "@/components/GlitchText";
import ModeSelector from "@/components/ModeSelector";
import SimpleMode from "@/components/SimpleMode";
import PromptForm from "@/components/PromptForm";
import SettingsPanel from "@/components/SettingsPanel";
import {
  applyImmersionToRoot,
  DEFAULT_IMMERSION,
  fetchMasterImmersion,
  saveMasterImmersion,
  type ImmersionSettings,
} from "@/lib/immersion";
import PromptHistory from "@/components/PromptHistory";
import GalleryChunkLoader from "@/components/GalleryChunkLoader";
const ResultsGrid = lazyWithRetry(() => import("@/components/ResultsGrid"), "results-grid");
import ApiKeyDialog from "@/components/ApiKeyDialog";
import ApiKeysPanel from "@/components/ApiKeysPanel";
import AuthDialog from "@/components/AuthDialog";
import CreditDisplay from "@/components/CreditDisplay";
import EarnPromoBanner from "@/components/EarnPromoBanner";
import FlashSaleBanner from "@/components/FlashSaleBanner";
import BuyHoldBanner from "@/components/BuyHoldBanner";
import LtxLaunchBanner from "@/components/LtxLaunchBanner";
import Krea2LaunchBanner from "@/components/Krea2LaunchBanner";
import DailyMissionsDialog from "@/components/DailyMissionsDialog";
import { useDailyMissions } from "@/hooks/useDailyMissions";
import LegalDialog from "@/components/LegalDialog";
import HowToUseDialog from "@/components/HowToUseDialog";
import ChangelogDialog, { hasUnseenChangelog, markChangelogSeen } from "@/components/ChangelogDialog";
import EditionsPromoDialog from "@/components/EditionsPromoDialog";
import { prepareImage, blobToDataUrl } from "@/lib/prepareImage";
import ThemePicker from "@/components/ThemePicker";
import PwaInstallBanner from "@/components/PwaInstallBanner";
import SupportBotDialog, { SupportBotLauncher } from "@/components/SupportBotDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useFlashSale } from "@/hooks/useFlashSale";
import { BRAND } from "@/lib/brand";
import { useAuth } from "@/hooks/useAuth";
import { useCredits } from "@/hooks/useCredits";
import { useFolders } from "@/hooks/useFolders";
import { usePromptHistory } from "@/hooks/usePromptHistory";
import { useToast } from "@/hooks/use-toast";
import { useGrokApi, urlToBase64, getImageDimensions, type GrokMode, type GenerationSettings, type VideoSettings, type ApiMode, type VideoLoraEntry, type ComfyJob, DEFAULT_SETTINGS, DEFAULT_VIDEO_SETTINGS } from "@/hooks/useGrokApi";
import { apiFetch, calculateCreditCost, getAdminCharge, setAdminCharge, CREDIT_COSTS, type CreditMode } from "@/lib/api";
import { AGE_VERIFIED_EVENT, isAgeVerified } from "@/lib/ageGate";
import { APP_VERSION } from "@/lib/version";
import { RENDER_SIZES, ZIMAGE_SIZES, ZIMAGE_ORDER, type RenderAspect } from "@/lib/renderSizes";
import { isStudio, isWeb3 } from "@/lib/edition";
import { costText } from "@/lib/web3";
import { claimInterruption } from "@/lib/interruptions";

const ANNOUNCEMENTS: { id: string; message: string; type?: "info" | "warning" | "success" }[] = [
  { id: "gltch-wan-launch", message: "GLTCH Animate now defaults to a simpler WAN 2.2 stable mode for more reliable results.", type: "info" },
];

/* Credit for LoRAs whose licence requires it.
   Civitai's allowNoCredit=false means attribution is a condition of use, not a
   courtesy, so it belongs next to the thing being used rather than buried in a
   legal page. Keyed by filename; anything absent simply shows no credit. */
/* Krea 2 style adapters: display name, and whether it is actually adult.
   The isNsfwLora heuristic used elsewhere treats anything without "skin" or
   "angle" in the filename as adult, which would gate a watercolour LoRA
   behind the XRGE unlock. These are named explicitly instead. */
const KREA2_LORA_META: Record<string, { label: string; nsfw?: boolean }> = {
  "krea2_retroanime.safetensors": { label: "Retro anime" },
  "krea2_darkbrush.safetensors": { label: "Dark brush" },
  "krea2_dotmatrix.safetensors": { label: "Dot matrix" },
  "krea2_kidsdrawing.safetensors": { label: "Kids drawing" },
  "krea2_neondrip.safetensors": { label: "Neon drip" },
  "krea2_rainywindow.safetensors": { label: "Rainy window" },
  "krea2_softwatercolor.safetensors": { label: "Soft watercolour" },
  "krea2_sunsetblur.safetensors": { label: "Sunset blur" },
  "krea2_vintagetarot.safetensors": { label: "Vintage tarot" },
  "realcumk4.safetensors": { label: "Real Cum", nsfw: true },
};

/* Klein edit adapters. Explicit labels because the filenames are training
   artefacts — "bj_20260120_22-22-29epoch15_comfy" is what a user would
   otherwise read in the menu — and explicit nsfw flags because the
   isNsfwLora heuristic treats any name without "skin" or "angle" as adult,
   which would lock the anatomy slider behind the XRGE unlock.
   klein_9B_Turbo_r128 is deliberately absent: it is a step-count accelerator,
   not a style, and belongs in the sampler settings rather than this menu. */
const EDIT_LORA_META: Record<string, { label: string; nsfw?: boolean }> = {
  "klein_snofs_v1_4.safetensors": { label: "SNOFS", nsfw: true },
  "KLEIN-Unchained-V2.safetensors": { label: "Unchained", nsfw: true },
  "klein_slider_anatomy.safetensors": { label: "Anatomy slider" },
  "klein-deepthroat-15epoc-k3nk.safetensors": { label: "Deepthroat", nsfw: true },
  "cowgirl_20260123_04-36-14epoch35.safetensors": { label: "Cowgirl", nsfw: true },
  "bj_20260120_22-22-29epoch15_comfy.safetensors": { label: "Blowjob", nsfw: true },
};

/** Adult LoRAs Studio still offers. Everything else flagged nsfw is Runner-only. */
const STUDIO_ADULT_LORAS = new Set(["klein_snofs_v1_4.safetensors"]);

const LORA_CREDITS: Record<string, string> = {
  "klein_snofs_v1_4.safetensors": "SNOFS by Ashen3",
};

const SFW_LORA_KEYWORDS = ["skin", "angle"];
const isNsfwLora = (name: string) => !SFW_LORA_KEYWORDS.some(k => name.toLowerCase().includes(k));



/** Any trace of an earlier visit: a changelog they saw, or the guide. */
function isReturningUser(): boolean {
  try {
    return localStorage.getItem("changelog-seen-version") !== null || localStorage.getItem("how-to-use-seen") !== null;
  } catch { return false; }
}

/** A launch banner the visitor has closed. The banners write "1" on dismiss. */
function bannerDismissed(key: string): boolean {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

const WAN_AMBIENT_SOUND_UI = false;

const Index = () => {
  const [simpleMode, setSimpleMode] = useState(() => localStorage.getItem("ui-mode") !== "advanced");
  // Keep the ring highlight on first visit, but the popover tooltip itself is gone.
  const [showToggleTooltip, setShowToggleTooltip] = useState(() => !localStorage.getItem("onboarding-toggle-seen"));
  const { sale: activeFlashSale, expired: flashSaleExpired } = useFlashSale();
  const flashSaleActive = !!activeFlashSale && !flashSaleExpired;
  const [showResultsTip, setShowResultsTip] = useState(false);
  // When the user clicks the BYOK pill without a key set, this flips true so a
  // post-render effect can dispatch the open event AFTER `<ApiKeyDialog />` mounts
  // (and its event listener is attached). Avoids the setTimeout race.
  const [pendingOpenApiKey, setPendingOpenApiKey] = useState(false);
  const hasShownResultsTip = useRef(!!localStorage.getItem("results-tip-seen"));
  const [mode, setMode] = useState<GrokMode>("text-to-image");
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("dismissed_announcements") || "[]");
    } catch { return []; }
  });
  const dismissAnnouncement = useCallback((id: string) => {
    setDismissedAnnouncements(prev => {
      const next = [...prev, id];
      localStorage.setItem("dismissed_announcements", JSON.stringify(next));
      return next;
    });
  }, []);
  const visibleAnnouncements = ANNOUNCEMENTS.filter(a => !dismissedAnnouncements.includes(a.id));

  const [settings, setSettings] = useState<GenerationSettings>(() => {
    try {
      const saved = localStorage.getItem("grok-settings");
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [videoSettings, setVideoSettings] = useState<VideoSettings>(() => {
    try {
      const saved = localStorage.getItem("grok-video-settings");
      return saved ? { ...DEFAULT_VIDEO_SETTINGS, ...JSON.parse(saved) } : DEFAULT_VIDEO_SETTINGS;
    } catch {
      return DEFAULT_VIDEO_SETTINGS;
    }
  });

  /** Master immersion (server-backed); sliders sync when admin loads. */
  const [immersionSettings, setImmersionSettings] = useState<ImmersionSettings>(DEFAULT_IMMERSION);

  const handleSettingsChange = (next: GenerationSettings) => {
    setSettings(next);
    localStorage.setItem("grok-settings", JSON.stringify(next));
  };
  const handleVideoSettingsChange = (next: VideoSettings) => {
    setVideoSettings(next);
    localStorage.setItem("grok-video-settings", JSON.stringify(next));
  };

  const { toast } = useToast();
  const { t } = useTranslation();
  const {
    isLoading,
    error,
    results,
    elapsedSeconds,
    storageReady,
    apiMode,
    setApiMode,
    setApiKey: setApiKeyRaw,
    clearApiKey: clearApiKeyRaw,
    hasApiKey,
    generateImage,
    editImage,
    grokEditQueued,
    generateVideo,
    comfyGenerate,
    comfyEdit,
    comfyVideo,
    comfyTextToVideo,
    redoJob,
    getRedoInfo,
    ltxVideo,
    comfyPhase,
    comfyJobs,
    dismissComfyJob,
    cancelComfyJob,
    clearFinishedComfyJobs,
    comfyModels: rawComfyModels,
    fetchComfyModels,
    clearResults,
    deleteResult,
    updateResultFolder,
    addExternalResult,
    clearError,
  } = useGrokApi();

  /* Studio leaves out the explicitly named adult LoRAs (their menu labels are
     the problem, not the feature); Runner keeps them all. Brandon's call
     (2026-10-08): SNOFS stays in Studio. It unlocks the same way as on Runner —
     XRGE holder or the one-time $30 Stripe LoRA unlock (lora_unlocked), which
     the server enforces. The NSFW base models are unaffected. */
  const comfyModels = React.useMemo(
    () =>
      isStudio
        ? {
            ...rawComfyModels,
            editLoras: rawComfyModels.editLoras.filter((l) => !EDIT_LORA_META[l]?.nsfw || STUDIO_ADULT_LORAS.has(l)),
            krea2Loras: rawComfyModels.krea2Loras.filter((l) => !KREA2_LORA_META[l]?.nsfw),
            videoLoras: rawComfyModels.videoLoras.filter((v) => !v.nsfw),
          }
        : rawComfyModels,
    [rawComfyModels],
  );

  const galleryBusy = isLoading || comfyJobs.some(
    (j) => j.status === "submitting" || j.status === "generating",
  );

  useEffect(() => {
    if (galleryBusy) {
      document.documentElement.dataset.galleryBusy = "1";
    } else {
      delete document.documentElement.dataset.galleryBusy;
    }
    return () => {
      delete document.documentElement.dataset.galleryBusy;
    };
  }, [galleryBusy]);

  // Auth & Credits
  const auth = useAuth();
  const creditsHook = useCredits(auth.user);
  const missionsHook = useDailyMissions(auth.user);
  const isAdmin = !!auth.user?.is_admin;
  // Remembered across reloads, and sent on every request (src/lib/api.ts) so
  // the server charges the admin like any user — Easy, Classic, assist, web3.
  const [adminTestCredits, setAdminTestCreditsState] = useState(getAdminCharge);
  const setAdminTestCredits = (next: boolean | ((prev: boolean) => boolean)) => {
    setAdminTestCreditsState((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      setAdminCharge(v);
      return v;
    });
  };
  const adminBypass = isAdmin && !adminTestCredits;
  const applyCreditDiscount = useCallback((cost: number) => {
    const pct = Math.max(0, Math.min(95, creditsHook.creditDiscountPct || 0));
    if (!pct || cost <= 0) return cost;
    // round (not ceil) to match server applyDiscount — low tiers get their real %
    return Math.max(1, Math.round(cost * (1 - pct / 100)));
  }, [creditsHook.creditDiscountPct]);

  const immersionSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleImmersionChange = useCallback(
    (next: ImmersionSettings) => {
      setImmersionSettings(next);
      applyImmersionToRoot(next);
      if (immersionSaveTimer.current) clearTimeout(immersionSaveTimer.current);
      immersionSaveTimer.current = setTimeout(async () => {
        immersionSaveTimer.current = null;
        try {
          await saveMasterImmersion(next);
          toast({ title: t("toast.globalSaved"), description: t("toast.globalSavedDesc") });
        } catch (e) {
          toast({
            title: t("toast.globalSaveError"),
            description: (e as Error).message || "Check API / database.",
            variant: "destructive",
          });
        }
      }, 650);
    },
    [toast],
  );

  useEffect(() => {
    if (!isAdmin) return;
    fetchMasterImmersion().then(setImmersionSettings);
  }, [isAdmin]);

  // Warm the lazy gallery chunk in the background so the chunk loader is brief on fast networks.
  useEffect(() => {
    void import("@/components/ResultsGrid");
  }, []);

  // Folders
  const foldersHook = useFolders();
  const [targetFolderId, setTargetFolderId] = useState<string | null>(null);
  const prevResultsLenRef = useRef(0);

  const { history, addEntry, removeEntry, clearHistory } = usePromptHistory();
  const [activePrompt, setActivePrompt] = useState("");
  const [activeImageUrl, setActiveImageUrl] = useState("");

  /* Easy | Classic. Classic is this file's existing flow, rendered unchanged
     below; Easy is an additional view over the same generate calls. Resolved
     once from ?mode=, then the stored preference, then Classic — so every
     account that existed before Easy shipped keeps what it had, and Library
     deep links (?action=edit|animate) always land on the parameter UI. */
  const [createMode, setCreateModeState] = useState<CreateMode>(() => resolveCreateMode());
  const switchCreateMode = useCallback((m: CreateMode) => {
    setCreateModeState(m);
    setCreateMode(m);
  }, []);

  // Pick up deep-link actions from URL params (Library edit/animate, shared prompts).
  // Create stays mounted between tabs, so this runs on every navigation to it,
  // not only on first mount — otherwise a second "Edit" from Library did nothing.
  const location = useLocation();
  const navigate = useNavigate();
  const createPath = isStudio ? "/" : "/create";
  React.useEffect(() => {
    if (location.pathname !== createPath || !location.search) return;
    const params = new URLSearchParams(location.search);
    // Menu links from pages that don't host these dialogs themselves.
    const open = params.get("open");
    if (open === "guide" || open === "changelog") {
      if (open === "guide") setGuideOpen(true); else setChangelogOpen(true);
      params.delete("open");
      const rest = params.toString();
      navigate(createPath + (rest ? `?${rest}` : ""), { replace: true });
      return;
    }
    const action = params.get("action");
    const sharedPrompt = params.get("prompt");

    if (params.get("store") === "1") {
      setStoreOpen(true);
      params.delete("store");
      const qs = params.toString();
      navigate(createPath + (qs ? `?${qs}` : ""), { replace: true });
    }

    if (action === "edit") {
      const url = sessionStorage.getItem("library-edit-image");
      if (url) {
        setMode("edit-image");
        setActiveImageUrl(url);
        setActivePrompt("");
        sessionStorage.removeItem("library-edit-image");
      }
      navigate(createPath, { replace: true });
    } else if (action === "animate") {
      const url = sessionStorage.getItem("library-animate-image");
      if (url) {
        setMode("image-to-video");
        setActiveImageUrl(url);
        setActivePrompt("");
        sessionStorage.removeItem("library-animate-image");
      }
      navigate(createPath, { replace: true });
    } else if (sharedPrompt) {
      setActivePrompt(sharedPrompt);
      setMode("text-to-image");
      navigate(createPath, { replace: true });
    }
    // A deep link always lands on the parameter UI, as it does on a fresh load.
    if (action === "edit" || action === "animate" || sharedPrompt) {
      setCreateModeState(resolveCreateMode(location.search));
    }
  }, [location.key, location.pathname, location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Engine selectors per mode — persisted per mode across sessions
  type EditEngine = "grok" | "gltch";
  type ComfyEngine = "grok" | "comfy" | "gltch" | "krea2" | "ltx" | "seedance" | "seedance-fast" | "seedance-pro";
  const isSeedanceTier = (v: string | null): v is "seedance" | "seedance-fast" | "seedance-pro" =>
    v === "seedance" || v === "seedance-fast" || v === "seedance-pro";

  const [editEngine, setEditEngineRaw] = useState<EditEngine>(() => {
    const v = localStorage.getItem("engine-edit-image");
    return (v === "gltch") ? v : "gltch";
  });
  const setEditEngine = useCallback((v: EditEngine) => {
    localStorage.setItem("engine-edit-image", v);
    setEditEngineRaw(v);
  }, []);

  const [genEngine, setGenEngineRaw] = useState<ComfyEngine>(() => {
    const v = localStorage.getItem("engine-text-to-image");
    return (v === "comfy" || v === "gltch" || v === "krea2") ? v : "gltch";
  });
  const setGenEngine = useCallback((v: ComfyEngine) => {
    localStorage.setItem("engine-text-to-image", v);
    setGenEngineRaw(v);
  }, []);

  const [renderEngine, setRenderEngineRaw] = useState<ComfyEngine>(() => {
    const v = localStorage.getItem("engine-text-to-video");
    return (v === "comfy" || v === "gltch" || v === "ltx") ? v as ComfyEngine : "comfy";
  });
  const setRenderEngine = useCallback((v: ComfyEngine) => {
    localStorage.setItem("engine-text-to-video", v);
    setRenderEngineRaw(v);
  }, []);

  const [animateEngine, setAnimateEngineRaw] = useState<ComfyEngine>(() => {
    const v = localStorage.getItem("engine-image-to-video");
    // "comfy" was GLTCH PRO / LongLook, retired 2026-09-26. Anyone still carrying
    // it in localStorage falls back to GLTCH WAN instead of selecting an engine
    // with no button — the same stale-preference trap that once left users
    // running a plain animate while the UI showed something else.
    return (v === "gltch" || v === "ltx") ? v as ComfyEngine : "gltch";
  });
  const setAnimateEngine = useCallback((v: ComfyEngine) => {
    localStorage.setItem("engine-image-to-video", v);
    setAnimateEngineRaw(v);
  }, []);

  const [grokPro, setGrokPro] = useState(false);

  const [gltchImage2, setGltchImage2] = useState<string | null>(null);
  const [gltchImage2Name, setGltchImage2Name] = useState("");
  const gltchImage2Ref = useRef<HTMLInputElement>(null);
  const [gltchImage3, setGltchImage3] = useState<string | null>(null);
  const gltchImage3Ref = useRef<HTMLInputElement>(null);

  // ComfyUI settings
  const [comfyCheckpoint, setComfyCheckpoint] = useState("");
  const [comfyLora, setComfyLora] = useState("none");
  const [comfyLoraStrength, setComfyLoraStrength] = useState(0.30);
  const [comfyWidth, setComfyWidth] = useState(832);
  const [comfyHeight, setComfyHeight] = useState(480);
  const [comfyFrameCount, setComfyFrameCount] = useState(81);
  const [videoHd, setVideoHd] = useState(false);

  /* RENDER output shape. Kept apart from comfyWidth/comfyHeight, which belong
     to the GLTCH edit picker and carry a 0x0 "AUTO" sentinel that means
     nothing for a video. Both render engines were pinned to one hardcoded
     pair — COMFY to 832x480, LTX to 768x512 — so this is the first control
     either has had over its shape. */
  const [renderAspect, setRenderAspect] = useState<RenderAspect>("16:9");
  // LTX renders its own, larger pair natively; every other engine uses the
  // WAN-native sizes. ANIMATE is unaffected — it sizes from the source image.
  // HD video is only offered (and only tested) for clips up to ~7s (113 frames).
  const videoHdAllowed = comfyFrameCount <= 113;
  const videoHdOn = videoHd && videoHdAllowed;
  const [renderW, renderH] = RENDER_SIZES[renderAspect][renderEngine === "ltx" ? "ltx" : "comfy"];
  
  const [comfyVideoLora, setComfyVideoLora] = useState("none");
  const [comfyVideoLoraStrength, setComfyVideoLoraStrength] = useState(0.30);
  const [comfyVideoLoraPass, setComfyVideoLoraPass] = useState<"high" | "low" | "both">("high");
  const [comfyAudioMode, setComfyAudioMode] = useState<"none" | "ambient">("none");
  const [comfyAudioPrompt, setComfyAudioPrompt] = useState("");
  
  const [comfyEndFrameUrl, setComfyEndFrameUrl] = useState<string>("");

  // Shared seed (empty = random)
  const [globalSeed, setGlobalSeed] = useState("");

  // Z-Image settings
  const [zimageWidth, setZimageWidth] = useState(1024);
  const [zimageHeight, setZimageHeight] = useState(1024);
  const [krea2Lora, setKrea2Lora] = useState("none");
  const [krea2LoraStrength, setKrea2LoraStrength] = useState(0.8);
  const [zimageLora, setZimageLora] = useState("none");
  const [zimageLoraStrength, setZimageLoraStrength] = useState(0.30);

  // GLTCH edit LoRA settings
  const [editLora, setEditLora] = useState("none");
  const [editHd, setEditHd] = useState(false);
  const [editLoraStrength, setEditLoraStrength] = useState(0.30);

  // Shared negative prompt (all comfy workflows)
  const [negPrompt, setNegPrompt] = useState("");

  // Fetch ComfyUI models on mount
  React.useEffect(() => {
    if (auth.isAuthenticated) fetchComfyModels();
  }, [auth.isAuthenticated, fetchComfyModels]);

  // Auto-select first checkpoint when models load
  React.useEffect(() => {
    if (comfyModels.checkpoints.length > 0 && !comfyCheckpoint) {
      setComfyCheckpoint(comfyModels.checkpoints[0]);
    }
  }, [comfyModels.checkpoints, comfyCheckpoint]);

  // Legal & guide dialog state
  const [tosOpen, setTosOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  // The 9-step guide no longer opens itself. New users get the short tooltip
  // tour inside the generator instead, which points at the actual controls;
  // two tours at once was one too many. The guide stays in the help menu.
  const [guideOpen, setGuideOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(() => {
    if (!isAgeVerified()) return false;
    // The changelog is for people who used an earlier version. Someone with no
    // trace of a previous visit is marked up to date silently — otherwise every
    // new account met a list of fixes to a product it had never used.
    if (!isReturningUser()) { markChangelogSeen(); return false; }
    return hasUnseenChangelog() && claimInterruption();
  });
  const [storeOpen, setStoreOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [apiKeySet, setApiKeySet] = useState(() => hasApiKey());

  React.useEffect(() => {
    if (isAgeVerified()) return;

    const handleAgeVerified = () => {
      // Passing the age gate used this visit's one interruption. A new user goes
      // straight to the generator and its tooltip tour; a returning user with an
      // unseen changelog gets it on their next visit.
      if (!isReturningUser()) markChangelogSeen();
    };

    window.addEventListener(AGE_VERIFIED_EVENT, handleAgeVerified);
    return () => window.removeEventListener(AGE_VERIFIED_EVENT, handleAgeVerified);
  }, []);

  // Auto-switch to credits mode when user logs in without a BYOK key,
  // or when simple mode is active (simple mode always uses credits)
  const canUseCredits = auth.isAuthenticated && creditsHook.enabled;
  React.useEffect(() => {
    // Force credits mode in simple mode (simple mode never uses BYOK).
    // Do NOT auto-switch away from BYOK just because the key isn't set yet —
    // the user needs to stay in BYOK mode to see the "SET_API_KEY" dialog
    // and actually add their key. The useGrokApi hook handles BYOK→credits
    // fallback if the key is later removed.
    if (canUseCredits && apiMode === "byok" && simpleMode) {
      setApiMode("credits");
    }
  }, [canUseCredits, apiMode, setApiMode, simpleMode]);
  // Grok is BYOK-only (the user's own xAI key — billed by xAI, $0 to us). Selecting a
  // Grok engine forces BYOK mode; everything else stays on credits.
  const grokEngineSelected =
    editEngine === "grok" || genEngine === "grok" ||
    renderEngine === "grok" || animateEngine === "grok";
  const effectiveApiMode = apiMode;

  /* Which render_config fields the selected mode+engine actually sends.
     `<SettingsPanel />` is keyed on mode alone, so it used to show all of them
     for all engines — ASPECT_RATIO on a comfy render did nothing but relabel
     the summary, because that submit path passes a hardcoded 832×480, and the
     comfy image paths render one image whatever BATCH_COUNT says. Mirrors
     `handleSubmit` below; keep the two in step when an engine starts or stops
     honouring a field. */
  const renderConfigFields = React.useMemo(() => {
    const grokish = (e: string) => e === "grok" || isSeedanceTier(e);
    const isT2I = mode === "text-to-image";
    const isT2V = mode === "text-to-video";
    const isI2V = mode === "image-to-video";
    return {
      // generateImage sends aspect_ratio; generateVideo only sends it when there
      // is no source image, so image-to-video never uses the picker.
      aspectRatio: (isT2I && genEngine === "grok") || (isT2V && grokish(renderEngine)),
      // resolution rides along on both Grok generate calls, but grokEditQueued
      // omits it (it only changes the pre-flight credit estimate).
      resolution: (isT2I && genEngine === "grok")
        || (isT2V && grokish(renderEngine))
        || (isI2V && grokish(animateEngine)),
      count: (isT2I && genEngine === "grok") || (mode === "edit-image" && editEngine === "grok"),
      duration: (isT2V && grokish(renderEngine)) || (isI2V && grokish(animateEngine)),
    };
  }, [mode, genEngine, editEngine, renderEngine, animateEngine]);

  // When Grok is selected without a key, open `<ApiKeyDialog />` (mounted while a Grok
  // engine is active). Dispatch from a post-render effect so the dialog's listener is
  // attached before the event fires.
  useEffect(() => {
    if (!pendingOpenApiKey) return;
    if (simpleMode || !grokEngineSelected) return;
    window.dispatchEvent(new Event("open-api-key-dialog"));
    setPendingOpenApiKey(false);
  }, [pendingOpenApiKey, simpleMode, grokEngineSelected]);

  const handleSaveApiKey = useCallback((key: string) => {
    setApiKeyRaw(key);
    setApiKeySet(true);
    // Auto-switch to BYOK so the key takes effect immediately, even if the
    // user discovered the dialog from simple mode.
    setApiMode("byok");
  }, [setApiKeyRaw, setApiMode]);

  const handleClearApiKey = useCallback(() => {
    clearApiKeyRaw();
    setApiKeySet(false);
  }, [clearApiKeyRaw]);

  const handleSelectPrompt = useCallback((prompt: string) => {
    setActivePrompt(prompt);
  }, []);

  /** Redo: send a finished or failed job's exact request again (new seed). */
  const handleRedo = (jobId: string) => {
    const info = getRedoInfo(jobId);
    if (!info) {
      toast({ title: "Can't redo this one", description: "Redo works for jobs started since the page was last loaded.", variant: "destructive" });
      return;
    }
    const p = info.params || {};
    const raw =
      info.kind === "generate" ? calculateCreditCost("comfy-image")
      : info.kind === "edit" ? calculateCreditCost(p.upscale ? "comfy-edit-hd" : "comfy-edit")
      : info.kind === "ltx" ? calculateCreditCost("comfy-ltx", 1, Math.max(1, Math.round((p.frameCount || 81) / 24)))
      : calculateCreditCost(p.hdVideo ? "comfy-video-hd" : "comfy-video");
    const cost = applyCreditDiscount(raw);
    if (!adminBypass && effectiveApiMode === "credits") {
      if (!creditsHook.hasEnoughCredits(cost)) {
        toast({
          title: isWeb3 ? "Not enough XRGE" : t("toast.insufficientCredits"),
          description: isWeb3 ? `This costs ${costText(cost, true)}.` : t("toast.insufficientCreditsDesc", { cost }),
          variant: "destructive",
        });
        return;
      }
      creditsHook.deductCreditsLocally(cost);
    }
    if (redoJob(jobId)) toast({ title: t("toast.jobQueued"), description: `Redo sent (${costText(cost, isWeb3)}).` });
  };

  const handleEditImage = useCallback((imageUrl: string) => {
    setMode("edit-image");
    setActiveImageUrl(imageUrl);
    setActivePrompt("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast({ title: t("toast.editMode"), description: t("toast.editModeDesc") });
  }, [toast]);

  const handleAnimateImage = useCallback((imageUrl: string) => {
    setMode("image-to-video");
    setActiveImageUrl(imageUrl);
    setActivePrompt("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast({ title: t("toast.animateMode"), description: t("toast.animateModeDesc") });
  }, [toast]);

  const handleGltchImage2 = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      e.target.value = "";
      setGltchImage2(await blobToDataUrl(await prepareImage(file, { maxDim: 1024 })));
      setGltchImage2Name(file.name.replace(/\.[^.]+$/, "") + ".jpg");
    } catch (err: any) {
      console.error("[Index] gltch image2 normalize failed", err);
      toast({ title: t("toast.imageError"), description: err?.message || t("toast.imageErrorDesc"), variant: "destructive" });
    }
  }, [toast, t]);

  const handleGltchImage3 = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      e.target.value = "";
      setGltchImage3(await blobToDataUrl(await prepareImage(file, { maxDim: 1024 })));
    } catch (err: any) {
      console.error("[Index] gltch image3 normalize failed", err);
      toast({ title: t("toast.imageError"), description: err?.message || t("toast.imageErrorDesc"), variant: "destructive" });
    }
  }, [toast, t]);

  const clearGltchImage3 = useCallback(() => {
    setGltchImage3(null);
    if (gltchImage3Ref.current) gltchImage3Ref.current.value = "";
  }, []);

  // Removing the second image promotes the third into its place, so the
  // slots never have a gap.
  const clearGltchImage2 = useCallback(() => {
    setGltchImage2(gltchImage3);
    setGltchImage2Name(gltchImage3 ? "reference_2.jpg" : "");
    setGltchImage3(null);
    if (gltchImage2Ref.current) gltchImage2Ref.current.value = "";
    if (gltchImage3Ref.current) gltchImage3Ref.current.value = "";
  }, [gltchImage3]);

  // When a result is moved to a folder, persist to IndexedDB + update React state
  const handleMoveToFolder = useCallback(async (resultId: string, folderId: string | null) => {
    try {
      await foldersHook.moveToFolder(resultId, folderId);
      updateResultFolder(resultId, folderId);
    } catch {
      toast({ title: t("toast.folderError"), description: t("toast.folderErrorDesc"), variant: "destructive" });
    }
  }, [foldersHook, updateResultFolder, toast]);

  const handleBulkMoveToFolder = useCallback(async (ids: string[], folderId: string | null) => {
    try {
      await foldersHook.bulkMoveToFolder(ids, folderId);
      for (const id of ids) updateResultFolder(id, folderId);
    } catch {
      toast({ title: t("toast.folderError"), description: t("toast.folderErrorBulkDesc"), variant: "destructive" });
    }
  }, [foldersHook, updateResultFolder, toast]);

  const handleBulkDelete = useCallback(async (ids: string[]) => {
    try {
      await foldersHook.bulkDelete(ids);
      for (const id of ids) deleteResult(id);
    } catch {
      toast({ title: t("toast.deleteError"), description: t("toast.deleteErrorDesc"), variant: "destructive" });
    }
  }, [foldersHook, deleteResult, toast]);

  const handleEmptyTrash = useCallback(async () => {
    try {
      const deletedIds = await foldersHook.emptyTrashFolder();
      for (const id of deletedIds) deleteResult(id);
    } catch {
      toast({ title: t("toast.trashError"), description: t("toast.trashErrorDesc"), variant: "destructive" });
    }
  }, [foldersHook, deleteResult, toast]);

  // Auto-move newly generated results into the selected target folder
  React.useEffect(() => {
    if (!targetFolderId || !storageReady) return;
    const newCount = results.length;
    const prevCount = prevResultsLenRef.current;
    if (newCount > prevCount) {
      const added = results.slice(0, newCount - prevCount);
      for (const r of added) {
        if (!r.folderId) {
          handleMoveToFolder(r.id, targetFolderId);
        }
      }
    }
    prevResultsLenRef.current = newCount;
  }, [results.length, targetFolderId, storageReady, results, handleMoveToFolder]);

  // Sync ref when storage first loads
  React.useEffect(() => {
    if (storageReady) prevResultsLenRef.current = results.length;
  }, [storageReady, results.length]);

  // Show results walkthrough tip after first generation in simple mode
  const prevResultsCountForTip = useRef(results.length);
  React.useEffect(() => {
    if (!simpleMode || hasShownResultsTip.current) return;
    if (results.length > prevResultsCountForTip.current && results.length > 0) {
      setShowResultsTip(true);
      hasShownResultsTip.current = true;
      localStorage.setItem("results-tip-seen", "1");
      // Auto-scroll to results
      setTimeout(() => {
        document.getElementById("results-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 300);
    }
    prevResultsCountForTip.current = results.length;
  }, [results.length, simpleMode]);

  // Preview credit cost shown on the GENERATE button
  const rawPreviewCreditCost = React.useMemo((): number | undefined => {
    if (effectiveApiMode !== "credits") return undefined;
    const isGrokEdit = mode === "edit-image" && editEngine === "grok";
    const isGltchEdit = mode === "edit-image" && editEngine === "gltch";
    const isZimage = mode === "text-to-image" && genEngine === "gltch";
    const isComfyGen = mode === "text-to-image" && genEngine === "comfy";
    const isGrokRender = mode === "text-to-video" && renderEngine === "grok";
    const isComfyRender = mode === "text-to-video" && renderEngine === "comfy";
    const isGltchWan = mode === "image-to-video" && animateEngine === "gltch";
    const isGrokAnimate = mode === "image-to-video" && animateEngine === "grok";
    const isComfyAnimate = mode === "image-to-video" && animateEngine === "comfy";

    // No 2K tier: grokEditQueued never sends `resolution`, so xAI renders at 1K
    // and the server prices it at 1K. Quoting the 2K rate here only ever
    // overstated the cost — and did it off a stale value, since RESOLUTION is
    // not shown on this path.
    if (isGrokEdit) {
      return calculateCreditCost(grokPro ? "edit-image-pro" : "edit-image", settings.count);
    }
    if (isGltchEdit) return calculateCreditCost(editHd ? "comfy-edit-hd" : "comfy-edit");
    if (isZimage || isComfyGen) return calculateCreditCost("comfy-image");
    const seedTier = mode === "text-to-video" ? renderEngine : (mode === "image-to-video" ? animateEngine : null);
    if (seedTier === "seedance") return 3 * videoSettings.duration;        // SEEDANCE Lite: 3 cr/s
    if (seedTier === "seedance-fast") return 8 * videoSettings.duration;   // SEEDANCE 2.0 Fast: 8 cr/s
    if (seedTier === "seedance-pro") return 25 * videoSettings.duration;   // SEEDANCE 2.0 Pro: 25 cr/s
    if (seedTier === "ltx") return calculateCreditCost("comfy-ltx", 1, Math.max(1, Math.round(comfyFrameCount / 24))); // LTX-2.3 — per second of output (24fps), CREDIT_COSTS.comfyLtxPerSec
    if (isComfyRender || isComfyAnimate || isGltchWan) return calculateCreditCost(videoHdOn && !isComfyAnimate ? "comfy-video-hd" : "comfy-video");
    if (isGrokRender || isGrokAnimate) return calculateCreditCost("text-to-video", 1, videoSettings.duration);
    // Grok generate (text-to-image)
    const is2k = (settings.resolution || "1k") === "2k";
    const cm: CreditMode = grokPro && is2k ? "text-to-image-pro-2k" : grokPro ? "text-to-image-pro" : is2k ? "text-to-image-2k" : "text-to-image";
    return calculateCreditCost(cm, settings.count);
  }, [mode, editEngine, genEngine, renderEngine, animateEngine, settings, grokPro, editHd, videoHdOn, comfyFrameCount, videoSettings.duration, effectiveApiMode]);
  const previewCreditCost = React.useMemo(
    () => rawPreviewCreditCost == null ? undefined : applyCreditDiscount(rawPreviewCreditCost),
    [rawPreviewCreditCost, applyCreditDiscount],
  );

  const handleSubmit = async (data: { prompt: string; imageUrl?: string; extraImageUrls?: string[] }) => {
    // Determine which engine pathway
    const isGrokEdit = mode === "edit-image" && editEngine === "grok";
    const isGltchEdit = mode === "edit-image" && editEngine === "gltch";
    const isZimage = mode === "text-to-image" && genEngine === "gltch";
    const isKrea2 = mode === "text-to-image" && genEngine === "krea2";
    const isComfyGen = mode === "text-to-image" && genEngine === "comfy";
    const isComfyRender = mode === "text-to-video" && renderEngine === "comfy";
    const isLtxRender = mode === "text-to-video" && renderEngine === "ltx";
    const isLtxAnimate = mode === "image-to-video" && animateEngine === "ltx";
    const isGltchWan = mode === "image-to-video" && animateEngine === "gltch";
    const isComfyAnimate = mode === "image-to-video" && animateEngine === "comfy";
    const isComfy = isZimage || isKrea2 || isComfyGen || isGltchEdit || isGltchWan || isComfyRender || isComfyAnimate || isLtxRender || isLtxAnimate;
    // Grok edit in BYOK mode uses the user's own API key directly — no credits needed
    const isGrokEditByok = isGrokEdit && effectiveApiMode === "byok" && apiKeySet;
    const isQueued = isGrokEdit || isGltchEdit || isComfy;

    // Grok is BYOK-only: block any Grok generation unless the user has set their xAI key.
    const activeGrok =
      (mode === "edit-image" && editEngine === "grok") ||
      (mode === "text-to-image" && genEngine === "grok") ||
      (mode === "text-to-video" && renderEngine === "grok") ||
      (mode === "image-to-video" && animateEngine === "grok");
    if (activeGrok && !apiKeySet) {
      setApiMode("byok");
      setPendingOpenApiKey(true);
      toast({
        title: "Grok needs your xAI key",
        description: "Grok runs on your own xAI API key (BYOK) — billed by xAI, not GltchRunner. Add your key to continue.",
        variant: "destructive",
      });
      return;
    }

    // Check access: need either API key (BYOK) or credits
    if (!isQueued && effectiveApiMode === "byok" && !apiKeySet) {
      toast({
        title: t("toast.apiKeyRequired"),
        description: t("toast.apiKeyRequiredDesc"),
        variant: "destructive",
      });
      return;
    }

    // Grok edit in BYOK mode — just need an API key, no auth/credits
    if (isGrokEditByok) {
      // Skip auth and credit checks — falls through to the queued job section below
    } else if (isQueued) {
      // All other queued jobs require auth (server-side processing)
      if (!auth.isAuthenticated) {
        toast({
          title: t("toast.accountRequired"),
          description: t("toast.accountRequiredDesc"),
          variant: "destructive",
        });
        return;
      }
    }

    if ((effectiveApiMode === "credits" || isQueued) && !isGrokEditByok && !adminBypass) {
      if (!auth.isAuthenticated) {
        toast({ title: t("toast.accessDenied"), description: t("toast.accessDeniedDesc"), variant: "destructive" });
        return;
      }

      // Calculate cost
      let cost: number;
      if (isGrokEdit) {
        // Same 1K rate the deduction below and the server both use, so the gate
        // can no longer refuse a job the user has the credits to run.
        cost = calculateCreditCost(grokPro ? "edit-image-pro" : "edit-image", settings.count);
      } else if (isGltchEdit) {
        cost = calculateCreditCost("comfy-image");
      } else if (isZimage || isKrea2 || isComfyGen) {
        cost = calculateCreditCost("comfy-image");
      } else if (isGltchWan) {
        cost = calculateCreditCost("comfy-video");
      } else if (isComfyRender || isComfyAnimate || isLtxRender || isLtxAnimate) {
        cost = calculateCreditCost("comfy-video");
      } else {
        const isImageMode = mode === "text-to-image" || mode === "edit-image";
        const imageCount = isImageMode ? settings.count : 1;
        const videoDuration = (mode === "text-to-video" || mode === "image-to-video") ? videoSettings.duration : 0;
        const is2k = (settings.resolution || "1k") === "2k";
        let creditMode: CreditMode;
        if (isImageMode && grokPro && is2k) creditMode = (mode === "text-to-image" ? "text-to-image-pro-2k" : "edit-image-pro-2k") as CreditMode;
        else if (isImageMode && grokPro) creditMode = (mode === "text-to-image" ? "text-to-image-pro" : "edit-image-pro") as CreditMode;
        else if (isImageMode && is2k) creditMode = (mode === "text-to-image" ? "text-to-image-2k" : "edit-image-2k") as CreditMode;
        else creditMode = mode;
        cost = calculateCreditCost(creditMode, imageCount, videoDuration);
      }

      const discountedCost = applyCreditDiscount(cost);
      if (!creditsHook.hasEnoughCredits(discountedCost)) {
        if (isWeb3) {
          toast({
            title: "Not enough XRGE",
            description: `This costs ${costText(discountedCost, true)}. Deposit XRGE in the bank to keep going.`,
            variant: "destructive",
          });
          setStoreOpen(true);
          return;
        }
        toast({
          title: t("toast.insufficientCredits"),
          description: t("toast.insufficientCreditsDesc", { cost: discountedCost }),
          variant: "destructive",
        });
        return;
      }
    }

    addEntry(data.prompt, mode);
    setActivePrompt("");

    // Yield to browser so loading UI paints before heavy image processing
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    // ── Queued jobs (fire-and-forget with optimistic credit deduction) ──
    if (isQueued) {
      // Deduct credits optimistically before firing the job (skip for BYOK grok edit)
      if (!adminBypass && !isGrokEditByok) {
        let cost: number;
        if (isGrokEdit) cost = calculateCreditCost(grokPro ? "edit-image-pro" : "edit-image", settings.count);
        else if (isGltchEdit) cost = calculateCreditCost(editHd ? "comfy-edit-hd" : "comfy-edit");
        else if (isGltchWan) cost = calculateCreditCost(videoHdOn ? "comfy-video-hd" : "comfy-video");
        else if (isZimage || isKrea2 || isComfyGen) cost = calculateCreditCost("comfy-image");
        else cost = calculateCreditCost(videoHdOn && isComfyRender ? "comfy-video-hd" : "comfy-video");
        creditsHook.deductCreditsLocally(applyCreditDiscount(cost));
      }

      try {
        if (isGrokEdit) {
          grokEditQueued({
            prompt: data.prompt,
            image_url: data.imageUrl!,
            extra_image_urls: data.extraImageUrls,
            settings,
            pro: grokPro,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isGltchEdit) {
          const imageBase64 = data.imageUrl!.startsWith("data:")
            ? data.imageUrl!
            : await urlToBase64(data.imageUrl!);
          const round8 = (v: number) => Math.round(v / 8) * 8;
          let w: number, h: number;
          if (comfyWidth > 0 && comfyHeight > 0) {
            w = comfyWidth;
            h = comfyHeight;
          } else {
            const dim = await getImageDimensions(imageBase64);
            const maxDim = 1024;
            w = dim.width;
            h = dim.height;
            if (w > maxDim || h > maxDim) {
              const scale = maxDim / Math.max(w, h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
          }
          const parsedSeed = globalSeed ? Number(globalSeed) : undefined;
          comfyEdit({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            imageBase64,
            imageBase64_2: gltchImage2 || undefined,
            imageFilename2: gltchImage2Name || undefined,
            imageBase64_3: (gltchImage2 && gltchImage3) || undefined,
            upscale: editHd || undefined,
            width: round8(Math.max(256, w)),
            height: round8(Math.max(256, h)),
            steps: 4, cfg: 1,
            seed: parsedSeed,
            loras: editLora !== "none" ? [{ name: editLora, strengthModel: editLoraStrength, strengthClip: editLoraStrength }] : undefined,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isKrea2) {
          comfyGenerate({
            prompt: data.prompt,
            workflow: "krea2",
            lora: krea2Lora !== "none" ? krea2Lora : undefined,
            loraStrength: krea2LoraStrength,
            // Shares the Z-Image size picker: same ~1MP buckets, and Krea 2
            // Turbo is likewise trained around 1024.
            width: zimageWidth,
            height: zimageHeight,
            steps: 8,
            cfg: 1,
            seed: globalSeed ? Number(globalSeed) : undefined,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isZimage) {
          const parsedSeed = globalSeed ? Number(globalSeed) : undefined;
          comfyGenerate({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            workflow: "zimage",
            width: zimageWidth,
            height: zimageHeight,
            steps: 8,
            cfg: 1,
            seed: parsedSeed,
            lora: zimageLora !== "none" ? zimageLora : undefined,
            loraStrength: zimageLoraStrength,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isComfyGen) {
          const parsedSeed = globalSeed ? Number(globalSeed) : undefined;
          comfyGenerate({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            checkpoint: comfyCheckpoint,
            lora: comfyLora !== "none" ? comfyLora : undefined,
            loraStrength: comfyLoraStrength,
            width: 832, height: 1024,
            steps: 4, cfg: 1,
            seed: parsedSeed,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isComfyRender) {
          comfyTextToVideo({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            // Sets the Z-Image start frame, which is what the WAN step scales
            // to get the video's shape; `resolution` is the box it scales into.
            width: renderW, height: renderH,
            steps: 4, cfg: 1,
            frameCount: comfyFrameCount,
            resolution: Math.max(renderW, renderH), shift: 8,
            useRife: true, useUpscale: false, hdVideo: videoHdOn,
            videoLora: comfyVideoLora !== "none" ? comfyVideoLora : undefined,
            videoLoraStrength: comfyVideoLoraStrength,
            videoLoraPass: comfyVideoLoraPass,
            audioMode: comfyAudioMode,
            audioPrompt: comfyAudioPrompt || undefined,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isLtxRender) {
          ltxVideo({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            width: renderW, height: renderH,
            frameCount: comfyFrameCount,
            frameRate: 24,
            seed: globalSeed ? Number(globalSeed) : undefined,
            audio: true,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isLtxAnimate) {
          const imageBase64 = data.imageUrl?.startsWith("data:")
            ? data.imageUrl
            : data.imageUrl ? await urlToBase64(data.imageUrl) : "";
          if (!imageBase64) throw new Error("Image is required for LTX animate");
          const dim = await getImageDimensions(imageBase64);
          const round32 = (v: number) => Math.round(v / 32) * 32;
          const maxDim = 1024;
          let w = dim.width, h = dim.height;
          if (w > maxDim || h > maxDim) { const s = maxDim / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
          ltxVideo({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            imageBase64,
            imageFilename: "ltx_input.png",
            width: round32(Math.max(64, w)), height: round32(Math.max(64, h)),
            frameCount: comfyFrameCount,
            frameRate: 24,
            seed: globalSeed ? Number(globalSeed) : undefined,
            audio: true,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        } else if (isGltchWan) {
          const imageBase64 = data.imageUrl?.startsWith("data:")
            ? data.imageUrl
            : data.imageUrl ? await urlToBase64(data.imageUrl) : "";
          const parsedSeedWan = globalSeed ? Number(globalSeed) : undefined;

          if (imageBase64) {
            // Process optional end frame
            const endFrameBase64 = comfyEndFrameUrl?.startsWith("data:")
              ? comfyEndFrameUrl
              : comfyEndFrameUrl ? await urlToBase64(comfyEndFrameUrl) : "";

            // Image-to-Video: direct WAN I2V
            comfyVideo({
              prompt: data.prompt,
              negativePrompt: negPrompt || undefined,
              imageBase64,
              ...(endFrameBase64 ? { imageBase64_2: endFrameBase64, imageFilename2: "end_frame.png" } : {}),
              width: 832, height: 832,
              frameCount: comfyFrameCount,
              steps: 4, cfg: 1,
              seed: parsedSeedWan,
              useRife: false, useUpscale: false, hdVideo: videoHdOn,
              workflow: "gltch-wan",
              resolution: 832, shift: 8,
              videoLora: comfyVideoLora !== "none" ? comfyVideoLora : undefined,
              videoLoraStrength: comfyVideoLoraStrength,
              videoLoraPass: comfyVideoLoraPass,
              audioMode: comfyAudioMode,
              audioPrompt: comfyAudioPrompt || undefined,
              ...(adminTestCredits ? { testCredits: true } : {}),
            });
          } else {
            // Text-to-Video: Z-Image Turbo → GLTCH WAN I2V
            comfyTextToVideo({
              prompt: data.prompt,
              negativePrompt: negPrompt || undefined,
              width: 832, height: 480,
              frameCount: comfyFrameCount,
              steps: 4, cfg: 1,
              resolution: 832, shift: 8,
              useRife: false, useUpscale: false, hdVideo: videoHdOn,
              videoLora: comfyVideoLora !== "none" ? comfyVideoLora : undefined,
              videoLoraStrength: comfyVideoLoraStrength,
              videoLoraPass: comfyVideoLoraPass,
              audioMode: comfyAudioMode,
              audioPrompt: comfyAudioPrompt || undefined,
              ...(adminTestCredits ? { testCredits: true } : {}),
            });
          }
        } else if (isComfyAnimate) {
          const imageBase64 = data.imageUrl?.startsWith("data:")
            ? data.imageUrl
            : data.imageUrl ? await urlToBase64(data.imageUrl) : "";
          if (!imageBase64) throw new Error("Image is required for animation");
          const dim = await getImageDimensions(imageBase64);
          const round8 = (v: number) => Math.round(v / 8) * 8;
          const maxDim = 1024;
          let w = dim.width, h = dim.height;
          if (w > maxDim || h > maxDim) { const s = maxDim / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
          const parsedSeedAnim = globalSeed ? Number(globalSeed) : undefined;
          comfyVideo({
            prompt: data.prompt,
            negativePrompt: negPrompt || undefined,
            imageBase64,
            width: round8(Math.max(256, w)),
            height: round8(Math.max(256, h)),
            frameCount: comfyFrameCount,
            steps: 4, cfg: 1,
            seed: parsedSeedAnim,
            useRife: true, useUpscale: true,
            videoLora: comfyVideoLora !== "none" ? comfyVideoLora : undefined,
            videoLoraStrength: comfyVideoLoraStrength,
            videoLoraPass: comfyVideoLoraPass,
            audioMode: comfyAudioMode,
            audioPrompt: comfyAudioPrompt || undefined,
            ...(adminTestCredits ? { testCredits: true } : {}),
          });
        }
        toast({ title: t("toast.jobQueued"), description: t("toast.jobQueuedDesc") });
      } catch (err: any) {
        toast({ title: t("toast.systemError"), description: err.message || t("toast.systemErrorDefault"), variant: "destructive" });
      }
      return;
    }

    // ── Grok (blocking) ────────────────────────────────────────────────
    try {
      switch (mode) {
        case "text-to-image":
          await generateImage({ prompt: data.prompt, settings, pro: grokPro, ...(adminTestCredits ? { testCredits: true } : {}) });
          break;
        case "text-to-video":
          await generateVideo({ prompt: data.prompt, videoSettings, ...(isSeedanceTier(renderEngine) ? { provider: renderEngine as "seedance" | "seedance-fast" | "seedance-pro" } : {}), ...(adminTestCredits ? { testCredits: true } : {}) });
          break;
        case "image-to-video":
          await generateVideo({ prompt: data.prompt, image_url: data.imageUrl, videoSettings, ...(isSeedanceTier(animateEngine) ? { provider: animateEngine as "seedance" | "seedance-fast" | "seedance-pro" } : {}), ...(adminTestCredits ? { testCredits: true } : {}) });
          break;
      }

      // Optimistically deduct credits on success (admin bypass skips deduction)
      if (effectiveApiMode === "credits" && !adminBypass) {
        const isImageMode = mode === "text-to-image" || mode === "edit-image";
        const imageCount = isImageMode ? settings.count : 1;
        const videoDuration = (mode === "text-to-video" || mode === "image-to-video") ? videoSettings.duration : 0;
        const is2k = (settings.resolution || "1k") === "2k";
        let creditMode: CreditMode;
        if (isImageMode && grokPro && is2k) creditMode = (mode === "text-to-image" ? "text-to-image-pro-2k" : "edit-image-pro-2k") as CreditMode;
        else if (isImageMode && grokPro) creditMode = (mode === "text-to-image" ? "text-to-image-pro" : "edit-image-pro") as CreditMode;
        else if (isImageMode && is2k) creditMode = (mode === "text-to-image" ? "text-to-image-2k" : "edit-image-2k") as CreditMode;
        else creditMode = mode;
        const cost = calculateCreditCost(creditMode, imageCount, videoDuration);
        creditsHook.deductCreditsLocally(applyCreditDiscount(cost));
      }

      toast({
        title: t("toast.renderComplete"),
        description: t("toast.renderCompleteDesc"),
      });
    } catch (err: any) {
      const msg = err.message || "Generation failed.";
      const lines = msg.split("\n").filter((l: string) => l.trim());
      toast({
        title: t("toast.systemError"),
        description: lines[0],
        variant: "destructive",
        duration: lines.length > 1 ? 12000 : 5000,
      });
      if (lines.length > 1) {
        setTimeout(() => {
          toast({
            title: t("toast.hint"),
            description: lines.slice(1).join(" "),
            duration: 15000,
          });
        }, 500);
      }
    }
  };

  /* The toggle. Rendered in both views so either one can reach the other. */
  const modeToggle = (
    <div className="flex justify-center items-center gap-2">
      <div className="inline-flex rounded-full border border-border/50 bg-muted/30 p-0.5">
        {(["easy", "classic"] as const).map((m) => (
          <button
            key={m}
            onClick={() => switchCreateMode(m)}
            aria-pressed={createMode === m}
            className={`px-4 py-1 rounded-full font-mono-share text-xs tracking-wider transition-colors ${createMode === m
              ? "bg-primary/20 text-primary"
              : "text-muted-foreground hover:text-foreground"
              }`}
          >
            {m === "easy" ? "Easy" : "Classic"}
          </button>
        ))}
      </div>
      {isAdmin && (
        <button
          type="button"
          onClick={() => setAdminTestCredits((v) => !v)}
          className={`px-2.5 py-1 rounded-full border font-mono text-xs transition-colors ${adminTestCredits
            ? "border-yellow-500/60 bg-yellow-500/15 text-yellow-300"
            : "border-border/50 text-muted-foreground hover:text-foreground"}`}
          title={adminTestCredits ? "You are charged like a normal user" : "Admin: generations are free"}
        >
          {adminTestCredits ? "Charging me: ON" : "Charging me: OFF"}
        </button>
      )}
    </div>
  );

  // A job that fails is refunded on the server; show the refund straight away
  // on every balance instead of at the next refresh.
  const erroredJobsRef = useRef(new Set<string>());
  useEffect(() => {
    let refunded = false;
    for (const j of comfyJobs) {
      if (j.status === "error" && !erroredJobsRef.current.has(j.id)) {
        erroredJobsRef.current.add(j.id);
        refunded = true;
      }
    }
    if (refunded) window.dispatchEvent(new Event("credits-changed"));
  }, [comfyJobs]);

  /* The credits pill + store and the sign-in dialog. Classic shows them in its
     header; Easy needs the same dialogs (the top bar's balance pill and a
     "Not enough credits" both open the store), so they're built once here. */
  const accountControls = (
    <>
      {/* Credits — primary, always visible for authenticated users */}
      {canUseCredits && (
        <CreditDisplay
          totalCredits={creditsHook.totalCredits}
          dailyCredits={creditsHook.dailyCredits}
          subCredits={creditsHook.subCredits}
          packCredits={creditsHook.packCredits}
          subscriptionTier={creditsHook.subscriptionTier}
          subscriptionRenewsAt={creditsHook.subscriptionRenewsAt}
          subscriptionCancelAt={creditsHook.subscriptionCancelAt}
          subscriptionDiscountPct={creditsHook.subscriptionDiscountPct}
          loading={creditsHook.loading}
          purchasing={creditsHook.purchasing}
          purchaseError={creditsHook.purchaseError}
          clearPurchaseError={creditsHook.clearPurchaseError}
          packages={creditsHook.packages}
          subscriptionTiers={creditsHook.subscriptionTiers}
          onPurchase={creditsHook.purchaseCredits}
          onSubscribe={creditsHook.subscribeToPlan}
          onManageSubscription={creditsHook.manageSubscription}
          onCreditsRefresh={creditsHook.refreshCredits}
          externalOpen={storeOpen}
          onExternalOpenChange={setStoreOpen}
          freeCreditsDisabled={creditsHook.freeCreditsDisabled}
          maintenanceMessage={creditsHook.maintenanceMessage}
          subscriberOnlyFreeCredits={creditsHook.subscriberOnlyFreeCredits}
        />
      )}

      {/* Auth — primary */}
      {auth.enabled && (
        <AuthDialog
          isAuthenticated={auth.isAuthenticated}
          userEmail={auth.user?.email}
          onSignIn={auth.signIn}
          onSignUp={auth.signUp}
          onSignOut={auth.signOut}
          pendingVerificationEmail={auth.pendingVerificationEmail}
          onVerify={auth.verifyEmail}
          onResendCode={auth.resendCode}
          onCancelVerification={auth.cancelVerification}
          pendingTwoFactorEmail={auth.pendingTwoFactorEmail}
          onVerifyTwoFactor={auth.verifyTwoFactor}
          onCancelTwoFactor={auth.cancelTwoFactor}
          onForgotPassword={auth.forgotPassword}
          onResetPassword={auth.resetPassword}
          onDeleteAccount={auth.deleteAccount}
        />
      )}
    </>
  );

  /* Easy renders instead of the Classic body, never over it. Every hook above
     has already run, so this early return changes nothing about Classic's own
     tree — which is left byte-identical below. */
  if (createMode === "easy") {
    return (
      <CyberLayout ownBottomNav onOpenStore={() => setStoreOpen(true)}>
        <div className="max-w-5xl mx-auto px-3 sm:px-4 pt-4">{modeToggle}</div>
        {/* Leaves room for the mobile bottom nav under the composer. */}
        <div className="px-0 sm:px-4 [--easy-chrome:184px] sm:[--easy-chrome:120px]">
          <EasyMode
            engines={{
              comfyGenerate,
              comfyEdit,
              comfyVideo,
              ltxVideo,
              results,
              comfyJobs,
              cancelComfyJob,
              onEditImage: (url) => { switchCreateMode("classic"); handleEditImage(url); },
              onAnimateImage: (url) => { switchCreateMode("classic"); handleAnimateImage(url); },
              // Every balance display (top bar, bottom nav) has its own
              // useCredits; the broadcast reaches them all. Refreshing only
              // this one left the web3 pill stale after an XRGE charge.
              onBalanceChange: () => { window.dispatchEvent(new Event("credits-changed")); },
              deductLocally: (credits) => { if (!adminBypass) creditsHook.deductCreditsLocally(applyCreditDiscount(credits)); },
              onNeedFunds: () => setStoreOpen(true),
              onNeedSignIn: () => navigate(`${location.pathname}?signin=1`),
            }}
          />
        </div>
        {/* Dialogs only: the pill and sign-in button live in the top bar here. */}
        <div className="hidden">{accountControls}</div>
        <MobileBottomNav
          isAuthenticated={auth.isAuthenticated}
          onOpenStore={() => setStoreOpen(true)}
          onOpenGuide={() => setGuideOpen(true)}
          onOpenChangelog={() => setChangelogOpen(true)}
          onOpenTos={() => setTosOpen(true)}
          onOpenPrivacy={() => setPrivacyOpen(true)}
          onOpenSettings={() => setPrefsOpen(true)}
        />
        <PreferencesDialog open={prefsOpen} onOpenChange={setPrefsOpen} />
        <HowToUseDialog open={guideOpen} onOpenChange={setGuideOpen} />
        <ChangelogDialog open={changelogOpen} onOpenChange={setChangelogOpen} />
        <EditionsPromoDialog enabled={auth.isAuthenticated} />
        <LegalDialog type="tos" open={tosOpen} onOpenChange={setTosOpen} />
        <LegalDialog type="privacy" open={privacyOpen} onOpenChange={setPrivacyOpen} />
      </CyberLayout>
    );
  }

  return (
    <CyberLayout ownBottomNav onOpenStore={() => setStoreOpen(true)}>
      <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-8 pb-24 sm:pb-8 space-y-4 sm:space-y-6">
        {modeToggle}

        {/* Top tabs replaced by global hamburger MENU (GlobalNavMenu).
            Keep the inline credits pill so mobile users still see balance. */}
        <div className="flex items-center justify-end gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            aria-label="Help"
            className="sm:hidden w-8 h-8 rounded-full border border-primary/30 bg-card/80 flex items-center justify-center text-primary active:scale-95 transition"
          >
            <LifeBuoy className="w-4 h-4" />
          </button>
          {!isStudio && <DesktopChatLink />}
          {!isStudio && <DesktopMessagesLink />}
        </div>

        {/* Verify email — compact inline pill (no longer a full-width banner) */}
        {auth.isAuthenticated && auth.user && !auth.user.email_verified && (
          <div className="flex justify-center animate-slide-up">
            <button
              onClick={() => auth.requestVerification()}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/10 border border-secondary/30 hover:bg-secondary/20 transition-colors"
            >
              <AlertCircle className="w-3 h-3 text-secondary shrink-0" />
              <span className="font-mono-share text-tiny text-secondary">
                {t("header.verifyEmailNotice")}
              </span>
              <span className="font-mono-share text-tiny text-secondary/80 underline underline-offset-2">
                {t("header.verifyNow")}
              </span>
            </button>
          </div>
        )}

        {simpleMode ? (
          /* ── SIMPLE MODE ─────────────────────────────────────── */
          <section className="animate-slide-up border border-border rounded bg-card/40 backdrop-blur-sm overflow-hidden" style={{ animationDelay: "100ms" }}>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-border/50 bg-card/60">
              <span className="font-orbitron text-sm sm:text-base font-bold text-foreground tracking-wide leading-tight">
                Quick Create
              </span>
              <div className={`w-2 h-2 rounded-full transition-colors duration-500 shrink-0 ml-auto ${isLoading ?"bg-secondary" :"bg-primary -glow"}`} />
            </div>
            <div className="p-3 sm:p-5">
              <SimpleMode
                onSubmit={handleSubmit}
                isLoading={isLoading}
                creditCost={previewCreditCost}
                totalCredits={effectiveApiMode === "credits" ? creditsHook.totalCredits : undefined}
                onModeChange={(m) => { setMode(m); setActiveImageUrl(""); }}
                onImageUrlChange={setActiveImageUrl}
                currentMode={mode}
                initialPrompt={activePrompt}
                initialImageUrl={activeImageUrl}
                {...(editEngine === "gltch" ? {
                  editHd,
                  onEditHdChange: setEditHd,
                  editHdExtra: CREDIT_COSTS.comfyEditHd - CREDIT_COSTS.comfyEdit,
                } : {})}
                {...(animateEngine === "gltch" && videoHdAllowed ? {
                  videoHd: videoHdOn,
                  onVideoHdChange: setVideoHd,
                  videoHdCost: CREDIT_COSTS.comfyVideoHd,
                } : {})}
              />
            </div>
          </section>
        ) : (
          /* ── ADVANCED MODE ───────────────────────────────────── */
          <>
        {/* Mode selector */}
        <section className="animate-slide-up" style={{ animationDelay: "100ms" }}>
          <div className="flex items-center gap-2 mb-3">
            <span className="font-mono-share text-primary/40 text-xs">❯</span>
            <GlitchText
              text={"Choose a mode"}
              className="font-orbitron text-tiny tracking-widest text-muted-foreground"
              glitchIntensity="low"
            />
            <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
          </div>
          <ModeSelector activeMode={mode} onModeChange={(m) => { setMode(m); setActiveImageUrl(""); }} isAuthenticated={auth.isAuthenticated} />
        </section>

        {/* Prompt form — Terminal block */}
        <section
          className="relative border border-border rounded bg-card/40 backdrop-blur-sm animate-slide-up overflow-hidden"
          style={{ animationDelay: "200ms" }}
        >
          {/* Terminal title bar */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border/50 bg-card/60">
            <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 ml-1">
              <span className="font-orbitron text-sm sm:text-base font-bold text-foreground tracking-wide leading-tight">
                Describe what you want to create
              </span>
              <span className="font-mono-share text-tiny text-muted-foreground/70 hidden sm:inline">
                — images, video, edits
              </span>
            </div>
            <div className={`w-2 h-2 rounded-full transition-colors duration-500 shrink-0 ${isLoading ?"bg-secondary" :"bg-primary -glow"}`} />
          </div>

          {/* Terminal body */}
          <div className="p-3 sm:p-5 space-y-3 sm:space-y-4">


            <SettingsPanel 
              settings={settings} 
              videoSettings={videoSettings} 
              immersionSettings={immersionSettings}
              onChange={handleSettingsChange} 
              onVideoChange={handleVideoSettingsChange}
              onImmersionChange={isAdmin ? handleImmersionChange : undefined}
              isAdmin={isAdmin}
              mode={mode}
              showAspectRatio={renderConfigFields.aspectRatio}
              showResolution={renderConfigFields.resolution}
              showCount={renderConfigFields.count}
              showDuration={renderConfigFields.duration}
            />

            {/* 3-step flow guide */}
            <div className="flex items-center gap-0 font-mono-share text-tiny select-none overflow-x-auto">
              {[
                { n: "1", label: "Mode" },
                { n: "2", label: "Prompt" },
                { n: "3", label: "Engine → Generate" },
              ].map((step, i) => (
                <React.Fragment key={step.n}>
                  <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded shrink-0 ${
                    i === 0 ? "bg-primary/10 border border-primary/25 text-primary/80"
                    : i === 1 ? "bg-primary/5 border border-primary/15 text-primary/50"
                    : "bg-secondary/5 border border-secondary/20 text-secondary/70"
                  }`}>
                    <span className={`w-4 h-4 rounded-full flex items-center justify-center text-micro font-bold shrink-0 ${
                      i === 0 ? "bg-primary/20 text-primary"
                      : i === 1 ? "bg-primary/10 text-primary/60"
                      : "bg-secondary/20 text-secondary"
                    }`}>
                      {step.n}
                    </span>
                    <span className="tracking-wider">{step.label}</span>
                  </div>
                  {i < 2 && <span className="text-border/60 px-1 shrink-0">→</span>}
                </React.Fragment>
              ))}
            </div>

            {/* Engine + mode settings (collapsible) */}
            <Collapsible defaultOpen={false} className="rounded-md overflow-hidden">
              <CollapsibleTrigger className="flex items-center gap-2 w-full group py-1.5">
                <span className="font-mono-share text-primary/40 text-tiny group-data-[state=open]:text-primary/60">▸</span>
                <Zap className="w-3 h-3 text-muted-foreground group-hover:text-primary transition-colors group-data-[state=open]:text-primary" />
                <span className="font-mono-share text-tiny tracking-widest text-muted-foreground group-hover:text-primary transition-colors group-data-[state=open]:text-primary">
                  {"Engine settings"}
                </span>
                <div className="h-px flex-1 bg-primary/10" />
                <span className="font-mono-share text-tiny text-muted-foreground/60">
                  {mode === "edit-image" ? editEngine : mode === "text-to-image" ? genEngine : mode === "text-to-video" ? renderEngine : animateEngine}
                </span>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 space-y-3 animate-slide-up">

            {/* Engine selector — shows in edit-image mode */}
            {mode === "edit-image" && (
              <div className="space-y-2">
                <label className="font-orbitron text-tiny tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Zap className="w-3 h-3" />
                  {"Engine"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setEditEngine("gltch"); fetchComfyModels(); }}
                    className={`
                      p-2.5 border rounded text-left transition-all duration-200
                      ${editEngine === "gltch"
                        ? "border-secondary neon-border bg-secondary/5"
                        : "border-border bg-card/30 hover:border-secondary/40"
                      }
                    `}
                  >
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${editEngine === "gltch" ? "text-secondary" : "text-foreground"}`}>
                      GLTCH
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-red-400/80 border-red-500/30 bg-red-500/10">Raw</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>Edit + LoRA</span>
                      <span className={editEngine === "gltch" ? "text-secondary/70" : "text-muted-foreground/70"}>
                        3 cr
                      </span>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setEditEngine("grok"); setApiMode("byok"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${editEngine === "grok" ? "border-primary neon-border bg-primary/5" : "border-border bg-card/30 hover:border-primary/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${editEngine === "grok" ? "text-primary" : "text-foreground"}`}>
                      GROK
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-primary/80 border-primary/30 bg-primary/10">BYOK</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>xAI · your key</span>
                      <span className={editEngine === "grok" ? "text-primary/70" : "text-muted-foreground/70"}>free</span>
                    </div>
                  </button>
                </div>

                {/* GLTCH edit controls — LoRA selector + upscale */}
                {editEngine === "gltch" && (
                  <>
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-secondary/5 border border-secondary/20 rounded">
                      <div className="w-1.5 h-1.5 rounded-full bg-secondary" />
                      <span className="font-mono-share text-tiny text-secondary/70">
                        {CREDIT_COSTS.comfyEdit} cr/edit — Flux 2 Klein Edit + LoRA
                      </span>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">{"Output size"}</label>
                      <div className="grid grid-cols-4 gap-1">
                        {([
                          [0, 0, "AUTO"],
                          [1024, 1024, "1:1"],
                          [768, 1024, "3:4"],
                          [1024, 768, "4:3"],
                          [768, 1360, "9:16"],
                          [1360, 768, "16:9"],
                          [832, 1216, "2:3"],
                          [1216, 832, "3:2"],
                        ] as [number, number, string][]).map(([w, h, label]) => (
                          <button key={`qe-${w}x${h}`} type="button"
                            onClick={() => { setComfyWidth(w); setComfyHeight(h); }}
                            className={`px-1.5 py-1 rounded text-center font-mono-share text-tiny border transition-all
                              ${comfyWidth === w && comfyHeight === h
                                ? "border-purple-500 bg-purple-500/10 text-purple-400"
                                : "border-border bg-card/30 text-muted-foreground hover:border-purple-500/40"
                              }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="font-mono-share text-micro text-muted-foreground/70 mt-1">AUTO = match input image</p>
                    </div>
                    
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground mb-1 block">{"Second image (optional)"}</label>
                      {gltchImage2 ? (
                        <div className="relative">
                          <img
                            src={gltchImage2}
                            alt="Reference 2"
                            className="w-full max-h-36 object-contain rounded border border-purple-500/20 bg-black/60"
                          />
                          <button
                            type="button"
                            onClick={clearGltchImage2}
                            className="absolute top-1 right-1 p-1 bg-black/80 rounded-full text-red-400 hover:text-red-300"
                            title="Remove second image"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => gltchImage2Ref.current?.click()}
                          className={`w-full flex items-center justify-center gap-2 px-3 py-3 ${isStudio ? "bg-card/60" : "bg-black/60"} border border-dashed border-purple-500/30 rounded text-xs font-mono-share text-purple-400/60 hover:border-purple-400/50 hover:text-purple-300 transition-colors`}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Add reference image
                        </button>
                      )}
                      <input
                        ref={gltchImage2Ref}
                        type="file"
                        accept="image/*,.heic,.heif,.hif,.mov,video/quicktime"
                        onChange={handleGltchImage2}
                        className="hidden"
                      />
                    </div>

                    {gltchImage2 && (
                      <div>
                        <label className="font-mono-share text-tiny text-muted-foreground mb-1 block">{"Third image (optional)"}</label>
                        {gltchImage3 ? (
                          <div className="relative">
                            <img
                              src={gltchImage3}
                              alt="Reference 3"
                              className="w-full max-h-36 object-contain rounded border border-purple-500/20 bg-black/60"
                            />
                            <button
                              type="button"
                              onClick={clearGltchImage3}
                              className="absolute top-1 right-1 p-1 bg-black/80 rounded-full text-red-400 hover:text-red-300"
                              title="Remove third image"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => gltchImage3Ref.current?.click()}
                            className={`w-full flex items-center justify-center gap-2 px-3 py-3 ${isStudio ? "bg-card/60" : "bg-black/60"} border border-dashed border-purple-500/30 rounded text-xs font-mono-share text-purple-400/60 hover:border-purple-400/50 hover:text-purple-300 transition-colors`}
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Add another reference image
                          </button>
                        )}
                        <input
                          ref={gltchImage3Ref}
                          type="file"
                          accept="image/*,.heic,.heif,.hif,.mov,video/quicktime"
                          onChange={handleGltchImage3}
                          className="hidden"
                        />
                      </div>
                    )}

                    <label className="flex items-center justify-between gap-2 px-3 py-2 border border-purple-500/20 rounded cursor-pointer">
                      <span className="font-mono-share text-tiny text-muted-foreground">
                        HD (1.5x size, slower)
                        <span className="text-secondary/70 ml-1.5">
                          {CREDIT_COSTS.comfyEditHd > CREDIT_COSTS.comfyEdit
                            ? `+${CREDIT_COSTS.comfyEditHd - CREDIT_COSTS.comfyEdit} cr`
                            : "no extra cost"}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={editHd}
                        onChange={(e) => setEditHd(e.target.checked)}
                        className="accent-purple-500 w-4 h-4"
                      />
                    </label>

                    {comfyModels.editLoras.length > 0 && (
                      <div>
                        <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">LoRA (optional)</label>
                        <select value={editLora} onChange={(e) => {
                          const meta = EDIT_LORA_META[e.target.value];
                          if (meta?.nsfw && !comfyModels.xrgeHolder && e.target.value !== "none") return;
                          setEditLora(e.target.value);
                        }}
                          className="w-full bg-card/60 border border-border rounded px-2 py-1.5 text-tiny font-mono-share text-foreground">
                          <option value="none">None</option>
                          {comfyModels.editLoras.map((l) => {
                            const meta = EDIT_LORA_META[l];
                            const locked = !!meta?.nsfw && !comfyModels.xrgeHolder;
                            return (
                              <option key={l} value={l} disabled={locked}
                                style={locked ? { color: '#666', fontStyle: 'italic' } : undefined}>
                                {locked ? "🔒 " : ""}{meta?.label || l.replace(/\.[^.]+$/, "")}
                              </option>
                            );
                          })}
                        </select>
                        {editLora !== "none" && LORA_CREDITS[editLora] && (
                          <div className="font-mono-share text-micro text-muted-foreground/70 mt-1">
                            {LORA_CREDITS[editLora]}
                          </div>
                        )}
                        {editLora !== "none" && (
                          <div className="mt-1.5">
                            <label className="font-mono-share text-micro text-muted-foreground/60 flex items-center justify-between">
                              <span>{"Strength"}</span>
                              <span>{editLoraStrength.toFixed(1)}</span>
                            </label>
                            <input type="range" min="0" max="2" step="0.1" value={editLoraStrength}
                              onChange={(e) => setEditLoraStrength(Number(e.target.value))}
                              className="w-full h-1 accent-secondary" />
                          </div>
                        )}
                        {!comfyModels.xrgeHolder && comfyModels.editLoras.some((l) => EDIT_LORA_META[l]?.nsfw) && (
                          <div className="font-mono-share text-micro text-pink-400/60 mt-1 space-y-1">
                            <p>🔒 Adult LoRAs need the one-time unlock</p>
                            <button
                              onClick={() => (isWeb3 ? setStoreOpen(true) : creditsHook.purchaseLoraUnlock())}
                              disabled={creditsHook.purchasing}
                              className="px-2 py-1 rounded text-tiny font-mono-share bg-pink-500/20 border border-pink-500/40 text-pink-300 hover:bg-pink-500/30 transition-colors disabled:opacity-50"
                            >
                              {isWeb3 ? "Deposit XRGE to unlock" : creditsHook.purchasing ? "..." : "Unlock all LoRAs — $30"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Engine selector — GENERATE mode */}
            {mode === "text-to-image" && (
              <div className="space-y-2">
                <label className="font-orbitron text-tiny tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Zap className="w-3 h-3" />
                  {"Engine"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setGenEngine("gltch")}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${genEngine === "gltch" ? "border-secondary neon-border bg-secondary/5" : "border-border bg-card/30 hover:border-secondary/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${genEngine === "gltch" ? "text-secondary" : "text-foreground"}`}>
                      GLTCH
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-red-400/80 border-red-500/30 bg-red-500/10">Raw</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>Z-Image Turbo</span>
                      <span className={genEngine === "gltch" ? "text-secondary/70" : "text-muted-foreground/70"}>3 cr</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => setGenEngine("krea2")}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${genEngine === "krea2" ? "border-cyan-400 bg-cyan-400/5 shadow-glow-focus" : "border-border bg-card/30 hover:border-cyan-400/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${genEngine === "krea2" ? "text-cyan-300" : "text-foreground"}`}>
                      KREA 2
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-cyan-300/80 border-cyan-400/30 bg-cyan-400/10">New</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>Krea 2 Turbo</span>
                      <span className={genEngine === "krea2" ? "text-cyan-300/70" : "text-muted-foreground/70"}>3 cr</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setGenEngine("grok"); setApiMode("byok"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${genEngine === "grok" ? "border-primary neon-border bg-primary/5" : "border-border bg-card/30 hover:border-primary/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${genEngine === "grok" ? "text-primary" : "text-foreground"}`}>
                      GROK
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-primary/80 border-primary/30 bg-primary/10">BYOK</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>xAI · your key</span>
                      <span className={genEngine === "grok" ? "text-primary/70" : "text-muted-foreground/70"}>free</span>
                    </div>
                  </button>
                  {isAdmin && (
                    <button type="button" onClick={() => setGenEngine("comfy")}
                      className={`p-2.5 border rounded text-left transition-all duration-200 ${genEngine === "comfy" ? "border-purple-500 bg-purple-500/5 shadow-glow-focus" : "border-border bg-card/30 hover:border-purple-500/40"}`}>
                      <div className={`font-orbitron text-xs ${genEngine === "comfy" ? "text-purple-400" : "text-foreground"}`}>Comfy</div>
                      <div className="font-mono-share text-tiny text-muted-foreground mt-0.5">Admin</div>
                    </button>
                  )}
                </div>

                {/* Z-Image was locked to 1024x1024 — the only size it was ever
                    given, since render_config's ASPECT_RATIO never reached this
                    path. These are the standard ~1MP aspect buckets: every one
                    is a multiple of 64 (EmptyLatentImage floors to /8, and the
                    model is trained at 1MP, so going far off either sends the
                    composition sideways or wastes the latent). */}
                {(genEngine === "gltch" || genEngine === "krea2") && (
                  <div>
                    <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">{"Output size"}</label>
                    <div className="grid grid-cols-4 gap-1">
                      {ZIMAGE_ORDER.map((label) => {
                        const [w, h] = ZIMAGE_SIZES[label];
                        return (
                        <button key={`zi-${w}x${h}`} type="button"
                          onClick={() => { setZimageWidth(w); setZimageHeight(h); }}
                          className={`px-1.5 py-1 rounded text-center font-mono-share text-tiny border transition-all
                            ${zimageWidth === w && zimageHeight === h
                              ? "border-secondary bg-secondary/10 text-secondary"
                              : "border-border bg-card/30 text-muted-foreground hover:border-secondary/40"
                            }`}
                        >
                          {label}
                        </button>
                        );
                      })}
                    </div>
                    <p className="font-mono-share text-micro text-muted-foreground/70 mt-1">
                      {zimageWidth}×{zimageHeight} — 3 cr at any size
                    </p>
                  </div>
                )}

                {genEngine === "krea2" && comfyModels.krea2Loras.length > 0 && (
                  <div>
                    <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">{"Style (optional)"}</label>
                    <select value={krea2Lora}
                      onChange={(e) => {
                        const meta = KREA2_LORA_META[e.target.value];
                        if (meta?.nsfw && !comfyModels.xrgeHolder) return;
                        setKrea2Lora(e.target.value);
                      }}
                      className="w-full bg-card/60 border border-border rounded px-2 py-1.5 text-tiny font-mono-share text-foreground">
                      <option value="none">None</option>
                      {comfyModels.krea2Loras.map((l) => {
                        const meta = KREA2_LORA_META[l];
                        const locked = !!meta?.nsfw && !comfyModels.xrgeHolder;
                        return (
                          <option key={l} value={l} disabled={locked}
                            style={locked ? { color: "#666", fontStyle: "italic" } : undefined}>
                            {locked ? "🔒 " : ""}{meta?.label || l.replace(/\.[^.]+$/, "")}
                          </option>
                        );
                      })}
                    </select>
                    {krea2Lora !== "none" && (
                      <div className="mt-1.5">
                        <label className="font-mono-share text-micro text-muted-foreground/60 flex items-center justify-between">
                          <span>{"Strength"}</span>
                          <span>{krea2LoraStrength.toFixed(1)}</span>
                        </label>
                        <input type="range" min="0" max="1.5" step="0.1" value={krea2LoraStrength}
                          onChange={(e) => setKrea2LoraStrength(Number(e.target.value))}
                          className="w-full h-1 accent-cyan-400" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Engine selector — RENDER (text-to-video) mode */}
            {mode === "text-to-video" && (
              <div className="space-y-2">
                <label className="font-orbitron text-tiny tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Zap className="w-3 h-3" />
                  {"Engine"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setRenderEngine("comfy")}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${renderEngine === "comfy" ? "border-purple-500 bg-purple-500/5 shadow-glow-focus" : "border-border bg-card/30 hover:border-purple-500/40"}`}>
                    <div className={`font-orbitron text-xs ${renderEngine === "comfy" ? "text-purple-400" : "text-foreground"}`}>Comfy</div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>WAN Video</span>
                      <span className={renderEngine === "comfy" ? "text-purple-400/70" : "text-muted-foreground/70"}>15 cr</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setRenderEngine("grok"); setApiMode("byok"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${renderEngine === "grok" ? "border-primary neon-border bg-primary/5" : "border-border bg-card/30 hover:border-primary/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${renderEngine === "grok" ? "text-primary" : "text-foreground"}`}>
                      GROK
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-primary/80 border-primary/30 bg-primary/10">BYOK</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>xAI · your key</span>
                      <span className={renderEngine === "grok" ? "text-primary/70" : "text-muted-foreground/70"}>free</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => setRenderEngine("ltx")}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${renderEngine === "ltx" ? "border-amber-400 bg-amber-400/5 shadow-glow-focus" : "border-border bg-card/30 hover:border-amber-400/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${renderEngine === "ltx" ? "text-amber-300" : "text-foreground"}`}>
                      LTX
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-amber-300/90 border-amber-400/40 bg-amber-400/10">New</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>LTX-2.3 • with sound</span>
                      <span className={renderEngine === "ltx" ? "text-amber-300/70" : "text-muted-foreground/70"}>{CREDIT_COSTS.comfyLtxPerSec} cr/s</span>
                    </div>
                  </button>
                </div>

                {/* Comfy RENDER settings */}
                {renderEngine === "comfy" && (
                  <div className="space-y-2">
                    <label className={`flex items-center justify-between gap-2 px-3 py-2 border border-purple-500/20 rounded ${videoHdAllowed ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}>
                      <span className="font-mono-share text-tiny text-muted-foreground">
                        HD (1280 wide, about 3x slower)
                        <span className="text-secondary/70 ml-1.5">
                          {videoHdAllowed ? `${CREDIT_COSTS.comfyVideoHd} cr` : "clips up to 7s only"}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={videoHdOn}
                        disabled={!videoHdAllowed}
                        onChange={(e) => setVideoHd(e.target.checked)}
                        className="accent-purple-500 w-4 h-4"
                      />
                    </label>
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-500/5 border border-purple-500/20 rounded">
                      <div className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                      <span className="font-mono-share text-tiny text-purple-400/70">
                        WAN 2.2 advanced mode — heavier post-processing
                      </span>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">
                        Aspect
                        <span className="text-muted-foreground/60 ml-1.5">{renderW}×{renderH}</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(RENDER_SIZES) as RenderAspect[]).map((a) => (
                          <button key={`ra-${a}`} type="button" onClick={() => setRenderAspect(a)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${renderAspect === a ? "bg-purple-500/20 border-purple-500/50 text-purple-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-purple-500/30"}`}>
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Duration</label>
                      <div className="flex flex-wrap gap-1.5">
                        {[{ label: "~2s", value: 33 }, { label: "~3s", value: 49 }, { label: "~5s", value: 81 }, { label: "~7s", value: 113 }, { label: "~10s", value: 161 }, { label: "~15s", value: 241 }].map((p) => (
                          <button key={p.value} type="button" onClick={() => setComfyFrameCount(p.value)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyFrameCount === p.value ? "bg-purple-500/20 border-purple-500/50 text-purple-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-purple-500/30"}`}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {comfyModels.videoLoras.length > 0 && (
                      <div>
                        <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Video LoRA (optional)</label>
                        <select value={comfyVideoLora} onChange={(e) => {
                          const entry = comfyModels.videoLoras.find(v => v.name === e.target.value);
                          if (entry?.nsfw && !comfyModels.xrgeHolder) return;
                          setComfyVideoLora(e.target.value);
                        }}
                          className="w-full bg-card/60 border border-border rounded px-2 py-1.5 text-tiny font-mono-share text-foreground">
                          <option value="none">None</option>
                          {comfyModels.videoLoras.map((entry) => (
                            <option key={entry.name} value={entry.name}
                              disabled={!!entry.nsfw && !comfyModels.xrgeHolder}
                              style={entry.nsfw && !comfyModels.xrgeHolder ? { color: '#666', fontStyle: 'italic' } : undefined}>
                              {entry.nsfw && !comfyModels.xrgeHolder ? `🔒 ${entry.displayName || entry.name.replace(/_/g, " ")}` : (entry.displayName || entry.name.replace(/_/g, " "))}{entry.high && entry.low ? " (paired)" : ""}
                            </option>
                          ))}
                        </select>
                        {!comfyModels.xrgeHolder && comfyModels.videoLoras.some(v => v.nsfw) && (
                          <div className="mt-1 font-mono-share text-micro text-pink-400/70 space-y-1">
                            <p>🔒 Adult LoRAs need the one-time unlock</p>
                            <button
                              onClick={() => (isWeb3 ? setStoreOpen(true) : creditsHook.purchaseLoraUnlock())}
                              disabled={creditsHook.purchasing}
                              className="px-2 py-1 rounded text-tiny font-mono-share bg-pink-500/20 border border-pink-500/40 text-pink-300 hover:bg-pink-500/30 transition-colors disabled:opacity-50"
                            >
                              {isWeb3 ? "Deposit XRGE to unlock" : creditsHook.purchasing ? "..." : "Unlock all LoRAs — $30"}
                            </button>
                          </div>
                        )}
                        {comfyVideoLora !== "none" && (() => {
                          const selected = comfyModels.videoLoras.find((e) => e.name === comfyVideoLora);
                          const isPaired = selected?.high && selected?.low;
                          return (
                            <div className="mt-1.5 space-y-1.5">
                              <div>
                                <label className="font-mono-share text-tiny text-muted-foreground/70">Strength: {comfyVideoLoraStrength.toFixed(2)}</label>
                                <input type="range" min={0} max={2} step={0.05} value={comfyVideoLoraStrength}
                                  onChange={(e) => setComfyVideoLoraStrength(Number(e.target.value))}
                                  className="w-full accent-purple-500 mt-0.5" />
                              </div>
                              {isPaired ? (
                                <div className="flex items-center gap-2 px-2 py-1 bg-purple-500/5 border border-purple-500/20 rounded">
                                  <span className="font-mono-share text-tiny text-purple-400/70">
                                    Auto-paired: high + low noise files detected
                                  </span>
                                </div>
                              ) : (
                                <div>
                                  <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Apply to pass</label>
                                  <div className="flex gap-1.5">
                                    {(["high", "low", "both"] as const).map((p) => (
                                      <button key={p} type="button" onClick={() => setComfyVideoLoraPass(p)}
                                        className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyVideoLoraPass === p ? "bg-purple-500/20 border-purple-500/50 text-purple-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-purple-500/30"}`}>
                                        {p === "high" ? "High Noise" : p === "low" ? "Low Noise" : "Both"}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-500/5 border border-purple-500/20 rounded">
                      <Film className="w-3 h-3 text-purple-400/70" />
                      <span className="font-mono-share text-tiny text-purple-400/70">
                        Auto-generates start frame, then animates — {videoHdOn ? CREDIT_COSTS.comfyVideoHd : CREDIT_COSTS.comfyVideo} cr flat
                      </span>
                    </div>
                  </div>
                )}

                {/* LTX RENDER settings — duration (priced per second) */}
                {renderEngine === "ltx" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-400/5 border border-amber-400/20 rounded">
                      <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      <span className="font-mono-share text-tiny text-amber-300/70">
                        LTX-2.3 — native sound · {Math.max(1, Math.round(comfyFrameCount / 24))}s · {CREDIT_COSTS.comfyLtxPerSec} cr/s
                      </span>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">
                        Aspect
                        {/* The x2 spatial tail doubles what LTX delivers, so label the
                            delivered size. The factor comes from the server — the tail is
                            an env switch, and a hardcoded 2 would go stale the moment it
                            was turned off. */}
                        <span className="text-muted-foreground/60 ml-1.5">
                          {renderW * comfyModels.ltxUpscaleFactor}×{renderH * comfyModels.ltxUpscaleFactor}
                        </span>
                        {comfyModels.ltxUpscaleFactor > 1 && (
                          <span className="text-amber-300/50 ml-1.5">upscaled ×{comfyModels.ltxUpscaleFactor}</span>
                        )}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {(Object.keys(RENDER_SIZES) as RenderAspect[]).map((a) => (
                          <button key={`ral-${a}`} type="button" onClick={() => setRenderAspect(a)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${renderAspect === a ? "bg-amber-400/20 border-amber-400/50 text-amber-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-amber-400/30"}`}>
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Duration</label>
                      <div className="flex flex-wrap gap-1.5">
                        {[{ label: "~2s", value: 49 }, { label: "~3s", value: 73 }, { label: "~5s", value: 121 }, { label: "~7s", value: 169 }, { label: "~10s", value: 257 }, { label: "~15s", value: 361 }].map((p) => (
                          <button key={p.value} type="button" onClick={() => setComfyFrameCount(p.value)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyFrameCount === p.value ? "bg-amber-400/20 border-amber-400/50 text-amber-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-amber-400/30"}`}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Engine selector — ANIMATE (image-to-video) mode */}
            {mode === "image-to-video" && (
              <div className="space-y-2">
                <label className="font-orbitron text-tiny tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Zap className="w-3 h-3" />
                  {"Engine"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setAnimateEngine("gltch"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${animateEngine === "gltch" ? "border-secondary neon-border bg-secondary/5" : "border-border bg-card/30 hover:border-secondary/40"}`}>
                    <div className={`font-orbitron text-xs ${animateEngine === "gltch" ? "text-secondary" : "text-foreground"}`}>GLTCH</div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>WAN 2.2 I2V / T2V</span>
                      <span className={animateEngine === "gltch" ? "text-secondary/70" : "text-muted-foreground/70"}>15 cr</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setAnimateEngine("grok"); setApiMode("byok"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${animateEngine === "grok" ? "border-primary neon-border bg-primary/5" : "border-border bg-card/30 hover:border-primary/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${animateEngine === "grok" ? "text-primary" : "text-foreground"}`}>
                      GROK
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-primary/80 border-primary/30 bg-primary/10">BYOK</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>xAI · your key</span>
                      <span className={animateEngine === "grok" ? "text-primary/70" : "text-muted-foreground/70"}>free</span>
                    </div>
                  </button>
                  <button type="button" onClick={() => { setAnimateEngine("ltx"); }}
                    className={`p-2.5 border rounded text-left transition-all duration-200 ${animateEngine === "ltx" ? "border-amber-400 bg-amber-400/5 shadow-glow-focus" : "border-border bg-card/30 hover:border-amber-400/40"}`}>
                    <div className={`font-orbitron text-xs flex items-center gap-1.5 ${animateEngine === "ltx" ? "text-amber-300" : "text-foreground"}`}>
                      LTX
                      <span className="font-mono-share text-micro px-1 py-px border rounded-sm tracking-widest text-amber-300/90 border-amber-400/40 bg-amber-400/10">New</span>
                    </div>
                    <div className="font-mono-share text-tiny text-muted-foreground mt-0.5 flex items-center justify-between">
                      <span>LTX-2.3 • with sound</span>
                      <span className={animateEngine === "ltx" ? "text-amber-300/70" : "text-muted-foreground/70"}>{CREDIT_COSTS.comfyLtxPerSec} cr/s</span>
                    </div>
                  </button>
                </div>

                {/* GLTCH WAN settings */}
                {animateEngine === "gltch" && (
                  <div className="space-y-2">
                    <label className={`flex items-center justify-between gap-2 px-3 py-2 border border-purple-500/20 rounded ${videoHdAllowed ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}>
                      <span className="font-mono-share text-tiny text-muted-foreground">
                        HD (1280 wide, about 3x slower)
                        <span className="text-secondary/70 ml-1.5">
                          {videoHdAllowed ? `${CREDIT_COSTS.comfyVideoHd} cr` : "clips up to 7s only"}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={videoHdOn}
                        disabled={!videoHdAllowed}
                        onChange={(e) => setVideoHd(e.target.checked)}
                        className="accent-purple-500 w-4 h-4"
                      />
                    </label>
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-secondary/5 border border-secondary/20 rounded">
                      <div className="w-1.5 h-1.5 rounded-full bg-secondary" />
                      <span className="font-mono-share text-tiny text-secondary/70">
                        Native WAN baseline — simpler, cheaper, and more reliable
                      </span>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Duration</label>
                      <div className="flex flex-wrap gap-1.5">
                        {[{ label: "~2s", value: 33 }, { label: "~3s", value: 49 }, { label: "~5s", value: 81 }, { label: "~7s", value: 113 }, { label: "~10s", value: 161 }, { label: "~15s", value: 241 }].map((p) => (
                          <button key={p.value} type="button" onClick={() => setComfyFrameCount(p.value)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyFrameCount === p.value ? "bg-secondary/20 border-secondary/50 text-secondary border" : "bg-card/30 border border-border text-muted-foreground hover:border-secondary/30"}`}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {/* End Frame — disabled until workers update to ComfyUI 0.7+ */}
                    
                    {comfyModels.videoLoras.length > 0 && (
                      <div>
                        <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Video LoRA (optional)</label>
                        <select value={comfyVideoLora} onChange={(e) => {
                          const entry = comfyModels.videoLoras.find(v => v.name === e.target.value);
                          if (entry?.nsfw && !comfyModels.xrgeHolder) return;
                          setComfyVideoLora(e.target.value);
                        }}
                          className="w-full bg-card/60 border border-border rounded px-2 py-1.5 text-tiny font-mono-share text-foreground">
                          <option value="none">None</option>
                          {comfyModels.videoLoras.map((entry) => (
                            <option key={entry.name} value={entry.name}
                              disabled={!!entry.nsfw && !comfyModels.xrgeHolder}
                              style={entry.nsfw && !comfyModels.xrgeHolder ? { color: '#666', fontStyle: 'italic' } : undefined}>
                              {entry.nsfw && !comfyModels.xrgeHolder ? "🔒 " : ""}{entry.displayName || entry.name.replace(/_/g, " ")}{entry.high && entry.low ? " (paired)" : ""}
                            </option>
                          ))}
                        </select>
                        {!comfyModels.xrgeHolder && comfyModels.videoLoras.some(v => v.nsfw) && (
                          <div className="mt-1 font-mono-share text-micro text-pink-400/70 space-y-1">
                            <p>🔒 Adult LoRAs need the one-time unlock</p>
                            <button
                              onClick={() => (isWeb3 ? setStoreOpen(true) : creditsHook.purchaseLoraUnlock())}
                              disabled={creditsHook.purchasing}
                              className="px-2 py-1 rounded text-tiny font-mono-share bg-pink-500/20 border border-pink-500/40 text-pink-300 hover:bg-pink-500/30 transition-colors disabled:opacity-50"
                            >
                              {isWeb3 ? "Deposit XRGE to unlock" : creditsHook.purchasing ? "..." : "Unlock all LoRAs — $30"}
                            </button>
                          </div>
                        )}
                        {comfyVideoLora !== "none" && (() => {
                          const selected = comfyModels.videoLoras.find((e) => e.name === comfyVideoLora);
                          const isPaired = selected?.high && selected?.low;
                          return (
                            <div className="mt-1.5 space-y-1.5">
                              <div>
                                <label className="font-mono-share text-tiny text-muted-foreground/70">Strength: {comfyVideoLoraStrength.toFixed(2)}</label>
                                <input type="range" min={0} max={2} step={0.05} value={comfyVideoLoraStrength}
                                  onChange={(e) => setComfyVideoLoraStrength(Number(e.target.value))}
                                  className="w-full accent-secondary mt-0.5" />
                              </div>
                              {!isPaired && (
                                <div>
                                  <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Apply to pass</label>
                                  <div className="flex gap-1.5">
                                    {(["high", "low", "both"] as const).map((p) => (
                                      <button key={p} type="button" onClick={() => setComfyVideoLoraPass(p)}
                                        className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyVideoLoraPass === p ? "bg-secondary/20 border-secondary/50 text-secondary border" : "bg-card/30 border border-border text-muted-foreground hover:border-secondary/30"}`}>
                                        {p === "high" ? "High Noise" : p === "low" ? "Low Noise" : "Both"}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {/* LTX ANIMATE settings — duration (priced per second) */}
                {animateEngine === "ltx" && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-400/5 border border-amber-400/20 rounded">
                      <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      <span className="font-mono-share text-tiny text-amber-300/70">
                        LTX-2.3 — native sound · {Math.max(1, Math.round(comfyFrameCount / 24))}s · {CREDIT_COSTS.comfyLtxPerSec} cr/s
                      </span>
                    </div>
                    <div>
                      <label className="font-mono-share text-tiny text-muted-foreground/70 mb-1 block">Duration</label>
                      <div className="flex flex-wrap gap-1.5">
                        {[{ label: "~2s", value: 49 }, { label: "~3s", value: 73 }, { label: "~5s", value: 121 }, { label: "~7s", value: 169 }, { label: "~10s", value: 257 }, { label: "~15s", value: 361 }].map((p) => (
                          <button key={p.value} type="button" onClick={() => setComfyFrameCount(p.value)}
                            className={`px-2 py-1 rounded text-tiny font-mono-share transition-all ${comfyFrameCount === p.value ? "bg-amber-400/20 border-amber-400/50 text-amber-300 border" : "bg-card/30 border border-border text-muted-foreground hover:border-amber-400/30"}`}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

              </div>
            )}


            {/* Seed control — shared across all GLTCH/Comfy engine modes */}
            {auth.isAuthenticated && (
              (mode === "edit-image" && editEngine === "gltch") ||
              (mode === "text-to-image" && (genEngine === "comfy" || genEngine === "gltch")) ||
              (mode === "image-to-video" && (animateEngine === "gltch" || animateEngine === "comfy"))
            ) && (
                <div className="flex items-center gap-2">
                  <label className="font-mono-share text-tiny text-muted-foreground/70 whitespace-nowrap">{"Seed"}</label>
                  <input
                    type="text"
                    value={globalSeed}
                    onChange={(e) => setGlobalSeed(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="random"
                    className="flex-1 bg-card/60 border border-border rounded px-2 py-1 text-tiny font-mono-share text-foreground placeholder-muted-foreground/40 max-w-[140px]"
                  />
                  {globalSeed && (
                    <button
                      type="button"
                      onClick={() => setGlobalSeed("")}
                      className="font-mono-share text-micro text-muted-foreground/70 hover:text-foreground transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}

            {/* Ambient sound (MMAudio). Hidden: the worker no longer has the node and
                the feature is not wanted. The server ignores the flag as well. */}
            {WAN_AMBIENT_SOUND_UI && auth.isAuthenticated && (
              (mode === "text-to-video" && renderEngine === "comfy") ||
              (mode === "image-to-video" && (animateEngine === "gltch" || animateEngine === "comfy"))
            ) && (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-mono-share text-tiny text-muted-foreground/70 flex items-center gap-1.5">
                      <Film className="w-3 h-3 opacity-70" />
                      Ambient sound
                      <span className="text-muted-foreground/60">MMAudio</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setComfyAudioMode(comfyAudioMode === "ambient" ? "none" : "ambient")}
                      className={`flex items-center gap-1 px-2 py-1 rounded text-tiny font-mono-share transition-all border ${comfyAudioMode === "ambient" ? "bg-purple-500/20 border-purple-500/50 text-purple-300" : "bg-card/30 border-border text-muted-foreground hover:border-purple-500/30"}`}
                    >
                      {comfyAudioMode === "ambient" ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                      {comfyAudioMode === "ambient" ? "ON" : "OFF"}
                    </button>
                  </div>
                  {comfyAudioMode === "ambient" && (
                    <>
                      <input
                        type="text"
                        value={comfyAudioPrompt}
                        onChange={(e) => setComfyAudioPrompt(e.target.value)}
                        placeholder="Sound description (defaults to your prompt)"
                        className="w-full bg-card/60 border border-border rounded px-2 py-1.5 text-tiny font-mono-share text-foreground placeholder-muted-foreground/40"
                      />
                      <p className="font-mono-share text-micro text-muted-foreground/70">
                        Synced ambient sound / SFX generated from the video — not spoken dialogue. Adds a little render time.
                      </p>
                    </>
                  )}
                </div>
              )}

            {/* Grok BYOK — set/manage your xAI key (Grok is BYOK-only) */}
            {grokEngineSelected && (
              <div className="space-y-1">
                <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/5 border border-primary/20 rounded">
                  <Key className="w-3 h-3 text-primary/70" />
                  <span className="font-mono-share text-tiny text-primary/70">
                    Grok runs on your own xAI key — billed by xAI, 0 credits.
                  </span>
                </div>
                <ApiKeyDialog hasKey={apiKeySet} onSave={handleSaveApiKey} onClear={handleClearApiKey} />
              </div>
            )}

            {/* Negative prompt — shared across all comfy workflows */}
            {(editEngine === "gltch"
              || genEngine === "comfy" || genEngine === "gltch"
              || renderEngine === "comfy" || animateEngine === "comfy" || animateEngine === "gltch") && (
              <div className="mt-2 space-y-1">
                <label className="font-mono-share text-tiny text-muted-foreground/60 flex items-center justify-between">
                  <span>{"Negative prompt"}</span>
                  {negPrompt && (
                    <button onClick={() => setNegPrompt("")}
                      className="font-mono-share text-micro text-muted-foreground/70 hover:text-red-400 transition-colors">
                      Clear
                    </button>
                  )}
                </label>
                <input
                  type="text"
                  value={negPrompt}
                  onChange={(e) => setNegPrompt(e.target.value)}
                  placeholder="ugly, blurry, watermark... (leave empty for defaults)"
                  className="w-full bg-card/60 border border-border/50 rounded px-2.5 py-1.5 text-tiny font-mono-share text-foreground/80 placeholder:text-muted-foreground/60 outline-none focus:border-primary/50 transition-colors"
                />
              </div>
            )}

              </CollapsibleContent>
            </Collapsible>

            <PromptHistory history={history} onSelect={handleSelectPrompt} onRemove={removeEntry} onClear={clearHistory} />
            <PromptForm
              mode={mode}
              isLoading={isLoading}
              onSubmit={handleSubmit}
              settings={settings}
              initialPrompt={activePrompt}
              initialImageUrl={activeImageUrl}
              hideExtraImages={mode === "edit-image" && editEngine === "gltch"}
              creditCost={previewCreditCost}
              totalCredits={effectiveApiMode === "credits" ? creditsHook.totalCredits : undefined}
              videoDuration={videoSettings.duration}
              hasSubscription={creditsHook.hasSubscription}
              onOpenStore={effectiveApiMode === "credits" ? () => setStoreOpen(true) : undefined}
              enhanceMode={
                (mode === "text-to-video" && renderEngine === "ltx") ||
                (mode === "image-to-video" && animateEngine === "ltx")
                  ? "ltx"
                  : undefined
              }
            />

            {/* Target folder selector */}
            {foldersHook.folders.length > 0 && (
              <div className="flex items-center gap-2 mt-2">
                <span className="font-mono-share text-tiny text-muted-foreground/60 tracking-wider">Save to:</span>
                <select
                  value={targetFolderId || ""}
                  onChange={(e) => setTargetFolderId(e.target.value || null)}
                  className="bg-card/60 border border-border/50 rounded px-2 py-1 text-tiny font-mono-share text-foreground/70 outline-none focus:border-primary/50 transition-colors cursor-pointer min-w-[100px]"
                >
                  <option value="">Unfiled</option>
                  {foldersHook.folders.filter(f => !f.hidden).map(f => (
                    <option key={f.id} value={f.id}>{(f.name ?? "").toUpperCase()}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </section>
          </>
        )}

        {/*
          ONE banner, under the generator. This page used to open with three
          stacked banners (flash sale, Krea 2, LTX), then two more further down,
          and the prompt box sat 1,264px down on a phone — a screen and a half
          of announcements before anyone could type. Priority: a running flash
          sale (it earns money), then the newest launch not yet dismissed, then
          Buy & Hold. Dismissing one reveals the next on the following render.
        */}
        {/* Studio carries no XRGE (crypto) promotions — out of place in a plain
            consumer app — so it skips the flash sale and Buy & Hold. */}
          {!isStudio && !isWeb3 && flashSaleActive ? (
          <FlashSaleBanner onClick={() => setStoreOpen(true)} />
        ) : !bannerDismissed("gltch-krea2-launch-dismissed-v1") ? (
          <Krea2LaunchBanner onClick={() => { setMode("text-to-image"); setGenEngine("krea2"); }} />
        ) : !bannerDismissed("gltch-ltx-launch-dismissed-v2") ? (
          <LtxLaunchBanner onClick={() => { setMode("text-to-video"); setRenderEngine("ltx"); }} />
        ) : !isStudio ? (
          <BuyHoldBanner />
        ) : null}

        {/* Error display */}
        {error && (
          <div className="border border-destructive/50 rounded overflow-hidden animate-slide-up">
            <div className="flex items-center gap-2 px-4 py-1.5 bg-destructive/10 border-b border-destructive/20">
              <span className="font-mono-share text-tiny text-destructive">stderr</span>
            </div>
            <div className="p-4">
              <p className="font-mono-share text-sm text-destructive/80">
                <span className="text-destructive/50">error: </span>{error}
              </p>
              <button
                onClick={clearError}
                className="font-mono-share text-xs text-muted-foreground hover:text-foreground mt-2 underline"
              >
                $ clear
              </button>
            </div>
          </div>
        )}

        {/* ComfyUI Job Queue */}
        {comfyJobs.length > 0 && (
          <Collapsible defaultOpen={true} asChild>
          <section className="animate-slide-up space-y-2">
            <div className="flex items-center justify-between">
              <CollapsibleTrigger className="flex items-center gap-2 group cursor-pointer">
                <span className="font-mono-share text-purple-400/40 text-tiny group-data-[state=open]:text-purple-400/60">▸</span>
                <span className="font-orbitron text-tiny tracking-widest text-purple-400/80">
                  Comfy queue
                </span>
                <span className="font-mono-share text-tiny text-muted-foreground/70">
                  [{comfyJobs.filter(j => j.status === "submitting" || j.status === "generating").length} active]
                </span>
              </CollapsibleTrigger>
              {comfyJobs.some(j => j.status === "done" || j.status === "error") && (
                <button
                  onClick={clearFinishedComfyJobs}
                  className="font-mono-share text-tiny text-muted-foreground/70 hover:text-purple-400 transition-colors"
                >
                  Clear finished
                </button>
              )}
            </div>
            <CollapsibleContent>

            <div className="grid gap-2 sm:grid-cols-2">
              {comfyJobs.map(job => {
                const isActive = job.status === "submitting" || job.status === "generating" || job.status === "cancelling";
                const isDone = job.status === "done";
                const isError = job.status === "error";
                const mins = Math.floor(job.elapsed / 60).toString().padStart(2, "0");
                const secs = (job.elapsed % 60).toString().padStart(2, "0");

                  return (
                  <div
                    key={job.id}
                    className={`relative border rounded-lg p-3 transition-all overflow-hidden min-w-0 ${isActive
                      ? "border-purple-500/40 bg-purple-500/5 shadow-glow-live"
                      : isDone
                        ? "border-green-500/30 bg-green-500/5"
                        : "border-red-500/30 bg-red-500/5"
                      }`}
                  >
                    {/* Dismiss / Cancel button */}
                    {!isActive ? (
                      <button
                        onClick={() => dismissComfyJob(job.id)}
                        className="absolute top-2 right-2 p-0.5 rounded hover:bg-background/50 transition-colors text-muted-foreground/60 hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : job.status !== "cancelling" && (
                      <button
                        onClick={() => cancelComfyJob(job.id)}
                        className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-micro font-orbitron tracking-wider border border-red-500/30 text-red-400/70 hover:bg-red-500/10 hover:text-red-400 transition-colors"
                      >
                        Cancel
                      </button>
                    )}

                    {/* Mobile: CSS ring loader while generating */}
                    {isActive && (
                      <div className="sm:hidden w-20 h-20 mx-auto mb-2 relative flex items-center justify-center">
                        <svg className="absolute inset-0 w-full h-full loader-ring-spin" viewBox="0 0 80 80" fill="none">
                          <circle cx="40" cy="40" r="36" stroke="hsl(270 100% 65% / 0.15)" strokeWidth="2" />
                          <circle cx="40" cy="40" r="36" stroke="hsl(270 100% 65%)" strokeWidth="2" strokeLinecap="round" strokeDasharray="60 166" style={{ filter: "drop-shadow(0 0 4px hsl(270 100% 65% / 0.8))" }} />
                        </svg>
                        <svg className="absolute inset-2 w-[calc(100%-16px)] h-[calc(100%-16px)] loader-ring-counter" viewBox="0 0 48 48" fill="none">
                          <circle cx="24" cy="24" r="20" stroke="hsl(300 100% 60% / 0.5)" strokeWidth="1" strokeLinecap="round" strokeDasharray="20 105" />
                        </svg>
                        <div className="w-2 h-2 rounded-full loader-dot-pulse" style={{ background: "hsl(var(--accent))" }} />
                      </div>
                    )}

                    {/* Status row */}
                    <div className="flex items-center gap-2 mb-1.5">
                      {isActive && (
                        <div className="relative w-3.5 h-3.5 shrink-0 flex items-center justify-center">
                          <svg className="absolute inset-0 w-full h-full loader-ring-spin" viewBox="0 0 14 14" fill="none">
                            <circle cx="7" cy="7" r="6" stroke="hsl(180 100% 50% / 0.2)" strokeWidth="1.5" />
                            <circle cx="7" cy="7" r="6" stroke="hsl(180 100% 50%)" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="10 28" />
                          </svg>
                        </div>
                      )}
                      {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />}
                      {isError && <AlertCircle className="w-3.5 h-3.5 text-red-400" />}

                      <span className={`font-orbitron text-tiny tracking-widest uppercase ${isActive ? "text-cyan-400" : isDone ? "text-green-400" : "text-red-400"
                        }`}>
                        {job.status === "submitting" ? "SUBMITTING" : (job.status ?? "unknown").toUpperCase()}
                      </span>

                      {/* Timer */}
                      <span className={`font-mono-share text-xs tabular-nums ml-auto ${isActive ? "text-purple-300" : "text-muted-foreground/70"
                        }`}>
                        {mins}:{secs}
                      </span>
                      {!isActive && getRedoInfo(job.id) && (
                        <button
                          type="button"
                          onClick={() => handleRedo(job.id)}
                          title="Run this job again with the same settings"
                          className="mr-5 px-1.5 py-0.5 rounded text-micro font-orbitron tracking-wider border border-purple-500/40 text-purple-300 hover:bg-purple-500/10 transition-colors"
                        >
                          REDO
                        </button>
                      )}
                    </div>

                    {/* Phase */}
                    {isActive && job.phase && (
                      <div className="font-mono-share text-tiny text-purple-300/80 mb-1 animate-flicker">
                        {job.phase}
                      </div>
                    )}

                    {/* Progress bar for active jobs */}
                    {isActive && (
                      <div className="w-full h-0.5 bg-border/30 rounded-full overflow-hidden mb-1.5">
                        <div className="h-full bg-purple-500/50 rounded-full" style={{ width: "100%", animation: "pulse 1.5s ease-in-out infinite" }} />
                      </div>
                    )}

                    {/* Prompt preview */}
                    <div className="font-mono-share text-tiny text-muted-foreground/60 truncate">
                      {job.prompt}
                    </div>

                    {/* Workflow badge + seed */}
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono-share text-micro text-purple-400/50 uppercase bg-purple-500/10 px-1.5 py-0.5 rounded">
                        {job.workflowType}
                      </span>
                      {job.seed && (
                        <span className="font-mono-share text-micro text-muted-foreground/60">
                          seed: {job.seed}
                        </span>
                      )}
                    </div>

                    {/* Error message */}
                    {isError && job.error && (
                      <div className="font-mono-share text-tiny text-red-400/80 mt-1.5 line-clamp-2">
                        {job.error}
                      </div>
                    )}

                    {/* Hint text for active */}
                    {isActive && (
                      <div className="font-mono-share text-micro text-muted-foreground/60 mt-1">
                        {job.elapsed > 120 ? "Complex renders can take 3-5 min" : job.elapsed > 30 ? "GPU is working hard..." : "Processing..."}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            </CollapsibleContent>
          </section>
          </Collapsible>
        )}

        {/* Results */}
        <Collapsible defaultOpen={true} asChild>
        <section id="results-section" className="animate-slide-up relative" style={{ animationDelay: "300ms" }}>
          {/* Post-generation walkthrough tip */}
          {showResultsTip && simpleMode && results.length > 0 && (
            <div className="mb-4 animate-slide-up">
              <div className="relative bg-card border border-primary/40 rounded-lg px-4 py-3 shadow-lg shadow-primary/10">
                {/* Step dots showing this is step 5 */}
                <div className="flex items-center gap-1.5 mb-2">
                  {[0,1,2,3,4].map(i => (
                    <div key={i} className={`w-1.5 h-1.5 rounded-full ${i < 4 ? "bg-primary/40" : "bg-primary"}`} />
                  ))}
                  <span className="ml-auto font-mono-share text-micro text-muted-foreground/60">5/5</span>
                </div>
                <h4 className="font-orbitron text-xs font-bold text-primary tracking-wide mb-1">
                  🎉 5. Your result is ready!
                </h4>
                <p className="font-mono-share text-xs text-foreground/70 leading-relaxed mb-1">
                  Here's what you can do with it:
                </p>
                <ul className="font-mono-share text-tiny text-foreground/60 leading-relaxed space-y-1 ml-1">
                  <li className="flex items-start gap-1.5">
                    <span className="text-primary/60 mt-px">▸</span>
                    <span><span className="text-foreground/80 font-bold">Download</span> — click the image, then hit the download icon</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-secondary/60 mt-px">▸</span>
                    <span><span className="text-foreground/80 font-bold">Edit again</span> — click "Edit" on any result to refine it further</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-accent/60 mt-px">▸</span>
                    <span><span className="text-foreground/80 font-bold">Animate</span> — turn your image into a short video clip</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-muted-foreground/60 mt-px">▸</span>
                    <span><span className="text-foreground/80 font-bold">Library</span> — all your creations are saved automatically</span>
                  </li>
                </ul>
                <div className="flex items-center justify-end mt-3">
                  <button
                    onClick={() => setShowResultsTip(false)}
                    className="font-mono-share text-tiny font-bold text-primary hover:text-primary/80 transition-colors"
                  >
                    GOT IT ✓
                  </button>
                </div>
              </div>
            </div>
          )}
          <CollapsibleTrigger className="flex items-center gap-2 mb-4 w-full group cursor-pointer">
            <span className="font-mono-share text-secondary/40 text-tiny group-data-[state=open]:text-secondary/60">▸</span>
            <GlitchText
              text={"Your creations"}
              className="font-orbitron text-tiny tracking-widest text-muted-foreground"
              glitchIntensity="low"
            />
            {results.length > 0 && (
              <span className="font-mono-share text-tiny text-muted-foreground/60">[{results.length}]</span>
            )}
            <div className="h-px flex-1 bg-gradient-to-r from-border to-transparent" />
            <Link
              to="/library"
              onClick={(e) => e.stopPropagation()}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded border border-primary/20 hover:border-primary/50 bg-primary/5 hover:bg-primary/10 transition-all font-mono-share text-tiny text-primary/70 hover:text-primary tracking-wider"
            >
              <Image className="w-3 h-3" />
              Full library
            </Link>
          </CollapsibleTrigger>
          <CollapsibleContent>
          <Suspense fallback={<GalleryChunkLoader />}>
            <ResultsGrid
              results={results}
              isLoading={isLoading}
              elapsedSeconds={elapsedSeconds}
              loadingPhase={comfyPhase}
              onClear={clearResults}
              onDelete={deleteResult}
              onEditImage={handleEditImage}
              onAnimateImage={handleAnimateImage}
              onRedo={handleRedo}
              canRedo={(jobId) => !!getRedoInfo(jobId)}
              folders={foldersHook.folders}
              selectedFilter={foldersHook.selectedFilter}
              onSelectFilter={foldersHook.selectFilter}
              onCreateFolder={foldersHook.createFolder}
              onRenameFolder={foldersHook.renameFolder}
              onDeleteFolder={foldersHook.deleteFolder}
              onToggleFolderHidden={foldersHook.toggleFolderHidden}
              onMoveToFolder={handleMoveToFolder}
              onBulkMoveToFolder={handleBulkMoveToFolder}
              onBulkDelete={handleBulkDelete}
              onEmptyTrash={handleEmptyTrash}
            />
          </Suspense>

          {/* Post-first-result upsell — shown once user has generated something */}
          {results.length > 0 && !creditsHook.hasSubscription && creditsHook.enabled && (
            <div className="mt-4 flex items-center justify-between gap-3 px-4 py-3 rounded border border-secondary/25 bg-secondary/5">
              <div className="space-y-0.5 min-w-0">
                <p className="font-orbitron text-xs text-secondary font-bold tracking-wider">Want more?</p>
                <p className="font-mono-share text-tiny text-muted-foreground/70 leading-relaxed">
                  Faster renders · Priority queue · Unlimited credits from $9.99/mo
                </p>
              </div>
              <button
                onClick={() => setStoreOpen(true)}
                className="shrink-0 font-orbitron text-tiny font-bold px-4 py-2 rounded border border-secondary/50 bg-secondary/10 text-secondary hover:bg-secondary/20 hover:border-secondary transition-all tracking-wider whitespace-nowrap"
              >
                GET CREDITS →
              </button>
            </div>
          )}
          </CollapsibleContent>
        </section>
        </Collapsible>

        {/*
          Moved below the generator and its results: announcements, the earn
          promo, stories, the orb-and-wordmark header with its action row, and
          the value-prop strip. All still here — just no longer between a
          visitor and the thing they came to do.
        */}
        {/* Announcements */}
        {visibleAnnouncements.length > 0 && (
          <div className="space-y-2 mb-4 animate-slide-up">
            {visibleAnnouncements.map(a => (
              <div
                key={a.id}
                className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded border font-mono-share text-tiny ${a.type === "warning"
                  ? "bg-amber-500/5 border-amber-500/30 text-amber-300"
                  : a.type === "success"
                    ? "bg-green-500/5 border-green-500/30 text-green-300"
                    : "bg-secondary/5 border-secondary/30 text-secondary"
                  }`}
              >
                <span className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-current flex-shrink-0" />
                  {a.message}
                </span>
                <button
                  onClick={() => dismissAnnouncement(a.id)}
                  className="text-current/50 hover:text-current transition-colors flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <EarnPromoBanner className="mb-4" />

        {/* Stories — Runner only; Studio has no stories. */}
        {!isStudio && <StoriesBar currentUserId={auth.user?.id} isAdmin={auth.user?.is_admin} />}

        {/* Header — minimal: orb (desktop) · title · status dot · primary actions · overflow menu */}
        <header className="text-center space-y-2 animate-slide-up">
          {/* Grok Orb — desktop only, lazy-loaded */}
          <div className="hidden sm:block sm:w-48 sm:h-48 md:w-64 md:h-64 mx-auto">
            <Suspense fallback={<div className="w-full h-full rounded-full bg-primary/5 animate-pulse" />}>
              <GrokOrb isGenerating={isLoading} />
            </Suspense>
          </div>

          <GlitchText
            text={isStudio ? "GLTCH Studio" : BRAND.nameHeader}
            as="h1"
            className="font-orbitron text-2xl sm:text-3xl md:text-5xl font-black tracking-wider neon-text-cyan"
            glitchIntensity="medium"
          />

          {/* Compact action row — only essentials are inline; everything else lives behind "More". */}
          <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
            {/* Status indicator (just the dot — no text) */}
            <span
              aria-label={t("header.sysOnline")}
              title={t("header.sysOnline")}
              className={`w-1.5 h-1.5 rounded-full transition-colors duration-500 ${
                isLoading ?"bg-secondary" :"bg-primary -glow"
              }`}
            />

            {accountControls}

            {/* Overflow menu — everything secondary lives here */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title={t("header.more", "More")}
                  aria-label={t("header.more", "More")}
                  className={`flex items-center justify-center w-7 h-7 rounded border border-border/50 bg-card/40 text-muted-foreground/70 hover:text-foreground hover:border-primary/40 transition-colors ${
                    showToggleTooltip ? "ring-2 ring-primary/50 ring-offset-1 ring-offset-background animate-pulse" : ""
                  }`}
                  onClick={() => {
                    if (showToggleTooltip) {
                      setShowToggleTooltip(false);
                      localStorage.setItem("onboarding-toggle-seen", "1");
                    }
                  }}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60 p-3 space-y-3">
                {/* Simple / Advanced toggle */}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-share text-tiny text-muted-foreground/70 uppercase tracking-wider">
                    {t("header.mode", "Mode")}
                  </span>
                  <button
                    onClick={() => {
                      const next = !simpleMode;
                      setSimpleMode(next);
                      localStorage.setItem("ui-mode", next ? "simple" : "advanced");
                      localStorage.setItem("onboarding-toggle-seen", "1");
                      setShowToggleTooltip(false);
                      if (next && !["edit-image", "text-to-image", "image-to-video"].includes(mode)) {
                        setMode("edit-image");
                      }
                    }}
                    className={`flex items-center gap-1 px-2 py-1 text-tiny font-mono-share transition-colors rounded border ${
                      simpleMode
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : "border-border/50 bg-card/40 text-muted-foreground/60 hover:text-muted-foreground"
                    }`}
                  >
                    {simpleMode ? <ToggleLeft className="w-3 h-3" /> : <ToggleRight className="w-3 h-3" />}
                    {simpleMode ? t("header.simple") : t("header.advanced")}
                  </button>
                </div>

                {/* BYOK key dialog now lives in the always-visible action row above. */}

                {/* Daily Missions */}
                {auth.isAuthenticated && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-share text-tiny text-muted-foreground/70 uppercase tracking-wider">
                      {t("header.missions", "Missions")}
                    </span>
                    <DailyMissionsDialog
                      status={missionsHook.status}
                      loading={missionsHook.loading}
                      claiming={missionsHook.claiming}
                      onClaim={missionsHook.claimMission}
                      onClaimStreak={missionsHook.claimStreakBonus}
                      onCreditsRefresh={creditsHook.refreshCredits}
                      user={auth.user}
                    />
                  </div>
                )}

                {/* Theme — Runner only; Studio's look is fixed, so a picker there does nothing */}
                {!isStudio && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-share text-tiny text-muted-foreground/70 uppercase tracking-wider">
                    {t("header.theme", "Theme")}
                  </span>
                  <ThemePicker />
                </div>
                )}

                {/* Admin: test credit spending toggle */}
                {isAdmin && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/30">
                    <span className="font-mono-share text-tiny text-muted-foreground/70 uppercase tracking-wider">
                      Admin
                    </span>
                    <button
                      onClick={() => setAdminTestCredits(prev => !prev)}
                      className={`px-2 py-1 rounded text-tiny font-mono border transition-colors ${
                        adminTestCredits
                          ? "border-yellow-500/60 bg-yellow-500/20 text-yellow-300"
                          : "border-white/10 bg-white/5 text-white/40 hover:text-white/60"
                      }`}
                      title={adminTestCredits ? "Credits WILL be deducted (testing mode)" : "Credits are bypassed (admin mode)"}
                    >
                      {adminTestCredits ? "TEST CR: ON" : "TEST CR: OFF"}
                    </button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          </div>
        </header>

        {/* Value prop strip */}
        <Collapsible defaultOpen={false}>
          <CollapsibleTrigger className="flex items-center gap-2 w-full group py-1">
            <span className="font-mono-share text-primary/40 text-tiny group-data-[state=open]:text-primary/60">▸</span>
            <span className="font-mono-share text-tiny tracking-widest text-muted-foreground/60 group-hover:text-muted-foreground/60 transition-colors">Status</span>
            <div className="h-px flex-1 bg-primary/5" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-1.5 animate-slide-up">
              {[
                { icon: "⚡", label: t("header.valueFast") },
                { icon: "🔞", label: t("header.valueNsfw") },
                { icon: "🎬", label: t("header.valueMedia") },
                { icon: "💳", label: t("header.valuePayPerCredit") },
              ].map(({ icon, label }) => (
                <span key={label} className="flex items-center gap-1 font-mono-share text-tiny text-muted-foreground/70">
                  <span className="text-primary/60">{icon}</span>
                  {label}
                </span>
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* Footer */}
        <Collapsible defaultOpen={false}>
        <footer className="text-center py-4 border-t border-border/30 overflow-hidden">
          <CollapsibleTrigger className="flex items-center gap-2 w-full justify-center group cursor-pointer py-1">
            <span className="font-mono-share text-primary/30 text-tiny group-data-[state=open]:text-primary/50">▸</span>
            <span className="font-mono-share text-tiny tracking-widest text-muted-foreground/60 group-hover:text-muted-foreground/70 transition-colors">
              SYSTEM_INFO v{APP_VERSION}
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 mt-2 animate-slide-up">
          <p className="font-mono-share text-tiny text-muted-foreground/60 animate-flicker">
            <span className="text-primary/30">$</span>{" "}
            echo "POWERED BY xAI // {effectiveApiMode === "credits" ? "CREDIT-BASED" : "CLIENT-SIDE"} RENDERING"
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 font-mono-share text-tiny px-4">
            <button
              onClick={() => setGuideOpen(true)}
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-primary transition-colors"
            >
              <HelpCircle className="w-3 h-3" />
              Guide
            </button>
            <span className="text-border/50">|</span>
            <button
              onClick={() => setChangelogOpen(true)}
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-accent transition-colors"
            >
              <Zap className="w-3 h-3" />
              Changelog
            </button>
            <span className="text-border/50">|</span>
            <button
              onClick={() => setTosOpen(true)}
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-primary transition-colors"
            >
              <Shield className="w-3 h-3" />
              Terms
            </button>
            <span className="text-border/50">|</span>
            <button
              onClick={() => setPrivacyOpen(true)}
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-secondary transition-colors"
            >
              <Eye className="w-3 h-3" />
              Privacy
            </button>
            <span className="text-border/50">|</span>
            <a
              href="https://discord.gg/Ge9AxRgCmM"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-accent transition-colors"
            >
              <MessageCircle className="w-3 h-3" />
              DISCORD
            </a>
            <span className="text-border/50">|</span>
            <a
              href="https://dexscreener.com/base/0xa36f942a5ee23030ac66fb0677540365c0939e662df33f729c5fa5a301eea6d2"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-green-400 transition-colors"
            >
              <span className="text-micro font-bold leading-none border border-current rounded-sm px-0.5">$</span>
              GLTCHRUN
            </a>
            <span className="text-border/50">|</span>
            <Link
              to="/library"
              className="flex items-center gap-1 text-muted-foreground/60 hover:text-cyan-400 transition-colors"
            >
              <Image className="w-3 h-3" />
              Library
            </Link>
            {auth.isAuthenticated && (
              <>
                <span className="text-border/50">|</span>
                <Link
                  to="/characters"
                  className="flex items-center gap-1 text-muted-foreground/60 hover:text-purple-400 transition-colors"
                >
                  <Users className="w-3 h-3" />
                  Characters
                </Link>
                <span className="text-border/50">|</span>
                <Link
                  to="/verification"
                  className="flex items-center gap-1 text-muted-foreground/60 hover:text-primary transition-colors"
                >
                  <BadgeCheck className="w-3 h-3" />
                  Verification
                </Link>
              </>
            )}
            {effectiveApiMode === "credits" && canUseCredits && (
              <>
                <span className="text-border/50">|</span>
                <Link
                  to="/docs"
                  className="flex items-center gap-1 text-muted-foreground/60 hover:text-cyan-400 transition-colors"
                >
                  <Code className="w-3 h-3" />
                  API docs
                </Link>
                <span className="text-border/50">|</span>
                <ApiKeysPanel triggerClassName="flex items-center gap-1 text-muted-foreground/60 hover:text-primary transition-colors" />
              </>
            )}
            {auth.user?.is_admin && (
              <>
                <span className="text-border/50">|</span>
                <Link
                  to="/admin"
                  className="flex items-center gap-1 text-muted-foreground/60 hover:text-primary transition-colors"
                >
                  <Server className="w-3 h-3" />
                  Admin
                </Link>
              </>
            )}
          </div>
          </CollapsibleContent>
        </footer>
        </Collapsible>

        {/* Dialogs */}
        <HowToUseDialog open={guideOpen} onOpenChange={setGuideOpen} />
        <ChangelogDialog open={changelogOpen} onOpenChange={setChangelogOpen} />
        <EditionsPromoDialog enabled={auth.isAuthenticated} />
        <LegalDialog type="tos" open={tosOpen} onOpenChange={setTosOpen} />
        <LegalDialog type="privacy" open={privacyOpen} onOpenChange={setPrivacyOpen} />
      </div>

      {/* PWA install prompt (mobile only) */}
      <PwaInstallBanner />

      {/* Temu-style social proof */}
      <SocialProofToast />

      {/* Credits pill is rendered inline in the FEED/CREATE row above on
          this page to avoid overlapping the toggle. */}

      {/* Mobile bottom navigation */}
      <MobileBottomNav
        isAuthenticated={auth.isAuthenticated}
        onOpenStore={() => setStoreOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenChangelog={() => setChangelogOpen(true)}
        onOpenTos={() => setTosOpen(true)}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onOpenSettings={() => setPrefsOpen(true)}
      />
      <PreferencesDialog open={prefsOpen} onOpenChange={setPrefsOpen} />

      {/* Preset-only AI support bot */}
      {auth.isAuthenticated && (
        <>
          <SupportBotLauncher onClick={() => setSupportOpen(true)} />
          <SupportBotDialog
            open={supportOpen}
            onOpenChange={setSupportOpen}
            username={auth.user?.email?.split("@")[0]}
            onRefunded={() => creditsHook.refreshCredits?.()}
          />
        </>
      )}
    </CyberLayout>
  );
};

export default Index;
