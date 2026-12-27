import { useTabActive } from "@/hooks/useTabActive";
import React, { useState, useCallback, useRef, useEffect } from "react";
import { Switch } from "@/components/ui/switch";
import { videoPosterUrl } from "@/lib/videoPoster";
import { createPortal } from "react-dom";
import { useNavigate, useLocation } from "react-router-dom";
import { Download, Maximize2, X, Trash2, ExternalLink, ChevronLeft, ChevronRight, Pencil, Film, Copy, Check, FolderPlus, FolderOpen, MoreVertical, FolderInput, Lock, LockOpen, ShieldCheck, Eye, EyeOff, ChevronDown, Send, Archive, Loader2, Link2, CheckSquare, Square, ListChecks, RotateCcw, XCircle, Search, CirclePlus, Lightbulb, Volume2, VolumeX, LayoutGrid, Repeat } from "lucide-react";
import { toast } from "sonner";
import { isNativeApp, nativeSaveMedia } from "@/lib/nativeApp";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { GrokResult } from "@/hooks/useGrokApi";
import type { Folder } from "@/lib/storage";
import { exportLibraryAsZip, getResultDataUrl } from "@/lib/storage";
import type { FolderFilter } from "@/hooks/useFolders";
import { useSwipe } from "@/hooks/useSwipe";
import ShareCTA from "@/components/ShareCTA";
import { isStudio } from "@/lib/edition";
import PostToFeedDialog, { type PostToFeedValues } from "@/components/PostToFeedDialog";
import { isPermanentPublicMediaUrl, uploadPublicMedia } from "@/lib/mediaUpload";
import { BRAND } from "@/lib/brand";
import { apiFetch, apiUrl } from "@/lib/api";
import { recordShareLink } from "@/lib/shareLinks";
import { getThumbUrl, peekThumb } from "@/lib/thumbs";

// ── PIN Utilities ────────────────────────────────────────────────────────

const PIN_STORAGE_KEY = "folder-pins";

async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function loadPinHashes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PIN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Fired on window whenever a folder PIN is set or removed. */
export const FOLDER_PINS_CHANGED = "folder-pins-changed";

function savePinHashes(pins: Record<string, string>) {
  localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(pins));
  window.dispatchEvent(new Event(FOLDER_PINS_CHANGED));
}

export function folderHasPin(folderId: string): boolean {
  return !!loadPinHashes()[folderId];
}

async function verifyPin(folderId: string, pin: string): Promise<boolean> {
  const hashes = loadPinHashes();
  const stored = hashes[folderId];
  if (!stored) return true;
  const attempt = await hashPin(pin);
  return attempt === stored;
}

async function setFolderPin(folderId: string, pin: string): Promise<void> {
  const hashes = loadPinHashes();
  hashes[folderId] = await hashPin(pin);
  savePinHashes(hashes);
}

function removeFolderPin(folderId: string): void {
  const hashes = loadPinHashes();
  delete hashes[folderId];
  savePinHashes(hashes);
}

// ── PIN Dialog Component ─────────────────────────────────────────────────

function PinDialog({
  mode,
  folderName,
  onSubmit,
  onCancel,
}: {
  mode: "set" | "unlock" | "remove";
  folderName: string;
  onSubmit: (pin: string) => void;
  onCancel: () => void;
}) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState("");
  const inputRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  useEffect(() => {
    inputRefs[0].current?.focus();
  }, []);

  const handleChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const newDigits = [...digits];
    newDigits[index] = value.slice(-1);
    setDigits(newDigits);
    setError("");
    if (value && index < 3) {
      inputRefs[index + 1].current?.focus();
    }
    // Auto-submit when all 4 digits entered
    if (value && index === 3 && newDigits.every((d) => d !== "")) {
      onSubmit(newDigits.join(""));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs[index - 1].current?.focus();
    }
    if (e.key === "Escape") onCancel();
    if (e.key === "Enter" && digits.every((d) => d !== "")) {
      onSubmit(digits.join(""));
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
    if (pasted.length === 4) {
      const newDigits = pasted.split("");
      setDigits(newDigits);
      onSubmit(newDigits.join(""));
    }
  };

  const title =
    mode === "set" ? "SET_SECURITY_PIN" :
      mode === "remove" ? "REMOVE_SECURITY_PIN" :
        "ENTER_ACCESS_CODE";

  const subtitle =
    mode === "set" ? `Arm folder "${folderName}" with a 4-digit lock` :
      mode === "remove" ? `Enter current PIN to disarm "${folderName}"` :
        `Folder "${folderName}" is locked — enter PIN to decrypt`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="bg-card border border-primary/40 rounded-lg p-6 w-80 shadow-lg shadow-primary/10 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center space-y-3">
          <div className="flex items-center justify-center gap-2">
            {mode === "unlock" ? (
              <Lock className="w-5 h-5 text-secondary" />
            ) : mode === "remove" ? (
              <LockOpen className="w-5 h-5 text-destructive" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-primary" />
            )}
            <h3 className="font-orbitron text-sm tracking-wider text-primary">
              {title}
            </h3>
          </div>
          <p className="font-mono-share text-tiny text-muted-foreground/60">
            {subtitle}
          </p>

          <div className="flex justify-center gap-3 py-3" onPaste={handlePaste}>
            {digits.map((digit, i) => (
              <input
                key={i}
                ref={inputRefs[i]}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                aria-label={`PIN digit ${i + 1}`}
                className="w-12 h-14 text-center text-xl font-orbitron bg-background border-2 border-primary/30 rounded-md text-primary outline-none focus:border-primary focus:shadow-glow-focus transition-all"
              />
            ))}
          </div>

          {error && (
            <p className="font-mono-share text-tiny text-destructive animate-flicker">
              {error}
            </p>
          )}

          <div className="flex justify-center gap-2 pt-1">
            <button
              onClick={onCancel}
              className="px-4 py-1.5 text-tiny font-mono-share text-muted-foreground/60 hover:text-muted-foreground border border-border/50 rounded transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ResultsGridProps {
  results: GrokResult[];
  isLoading: boolean;
  elapsedSeconds?: number;
  loadingPhase?: string | null;
  onClear: () => void;
  onDelete: (id: string) => void;
  onEditImage?: (imageUrl: string) => void;
  onAnimateImage?: (imageUrl: string) => void;
  /** Redo: run the job that made a result again. Only offered while the
   *  page still remembers that job's request. */
  onRedo?: (jobId: string) => void;
  canRedo?: (jobId: string | undefined) => boolean;
  // Folder props
  folders?: Folder[];
  selectedFilter?: FolderFilter;
  onSelectFilter?: (filter: FolderFilter) => void;
  onCreateFolder?: (name: string) => Promise<any>;
  onRenameFolder?: (id: string, name: string) => Promise<void>;
  onDeleteFolder?: (id: string) => Promise<void>;
  onToggleFolderHidden?: (id: string) => Promise<void>;
  onMoveToFolder?: (resultId: string, folderId: string | null) => Promise<any>;
  // Bulk / Trash props
  onBulkMoveToFolder?: (ids: string[], folderId: string | null) => Promise<void>;
  onBulkDelete?: (ids: string[]) => Promise<void>;
  onEmptyTrash?: () => Promise<void>;
  // Search / filter props (rendered sticky inside the grid)
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  typeFilter?: "all" | "image" | "video";
  onTypeFilterChange?: (t: "all" | "image" | "video") => void;
}

const isMobile = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);

/** True if the URL is a local data: or blob: URL that can be fetched without CORS. */
const isLocalUrl = (url: string) => url.startsWith("data:") || url.startsWith("blob:");

/** Safely fetch a URL as a Blob; returns null on CORS / network errors. */
async function fetchBlob(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

/**
 * For external URLs (like vidgen.x.ai) that block CORS, route through
 * our server-side proxy which fetches and returns the file with proper headers.
 * Uses the Vercel `/api/download` route (or `VITE_API_URL` when split-hosted).
 */
function getProxyDownloadUrl(url: string, filename: string): string {
  return `${apiUrl("/download")}?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`;
}

/**
 * Download / save media.
 */
async function downloadMedia(url: string, type: "image" | "video"): Promise<boolean> {
  const ext = type === "image" ? "png" : "mp4";
  const mime = type === "image" ? "image/png" : "video/mp4";
  const filename = `gltch-${type}-${Date.now()}.${ext}`;

  // In the iPhone app a browser download goes nowhere; the app saves to Photos.
  if (isNativeApp()) {
    const r = await nativeSaveMedia(url, type);
    if (r.ok) toast.success(type === "video" ? "Video saved to Photos" : "Image saved to Photos");
    else if (r.error !== "cancelled") toast.error(r.error === "permission" ? "Allow Photos access in Settings to save" : "Couldn't save — try again");
    return r.ok;
  }

  if (isLocalUrl(url)) {
    const blob = await fetchBlob(url);
    if (blob && blob.size > 0) {
      if (navigator.share && isMobile()) {
        try {
          const file = new File([blob], filename, { type: blob.type || mime });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file] });
            return false;
          }
        } catch (err: any) {
          if (err?.name === "AbortError") return false;
        }
      }
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
      return false;
    }
  }

  const proxyUrl = getProxyDownloadUrl(url, filename);

  if (navigator.share && isMobile()) {
    try {
      const proxyBlob = await fetchBlob(proxyUrl);
      if (proxyBlob && proxyBlob.size > 0) {
        const file = new File([proxyBlob], filename, { type: proxyBlob.type || mime });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          return false;
        }
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return false;
    }

    if (isIOS()) {
      try {
        await navigator.share({ url: proxyUrl, title: filename });
        return false;
      } catch (err: any) {
        if (err?.name === "AbortError") return false;
      }
    }
  }

  const a = document.createElement("a");
  a.href = proxyUrl;
  a.download = filename;
  a.target = "_blank";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return false;
}

// ── Large-library rendering helpers ─────────────────────────────────────

/** How many tiles to mount at a time; more are added as the user scrolls. */
const GRID_PAGE_SIZE = 24;

/** Tracks the Tailwind `sm` breakpoint so only ONE of the mobile / desktop
 *  layouts is mounted. With CSS-only hiding, the hidden desktop grid still
 *  mounted a <video> per clip on phones, and each one fetched metadata. */
function useIsSmUp(): boolean {
  const query = "(min-width: 640px)";
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : true,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return matches;
}

/**
 * Grid image tile. Paints a small cached thumbnail instead of the full-size
 * original (see lib/thumbs.ts); the original is only used if no thumbnail can
 * be made. Until the thumbnail exists the tile is an empty box, so the first
 * visit never decodes a page of full-resolution images at once.
 */
function ThumbImage({
  id,
  url,
  alt,
  className,
  style,
}: {
  id: string;
  url: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [src, setSrc] = useState<string | null | undefined>(() => peekThumb(id));
  useEffect(() => {
    let alive = true;
    setSrc(peekThumb(id));
    getThumbUrl(id, url).then((t) => { if (alive) setSrc(t); });
    return () => { alive = false; };
  }, [id, url]);

  if (src === undefined) return <div className={className} style={style} aria-label={alt} />;
  return (
    <img
      src={src ?? url}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      decoding="async"
      // A thumbnail that fails to paint (evicted storage) falls back to the original.
      onError={() => { if (src) setSrc(null); }}
    />
  );
}

/** Lets the browser skip layout and paint for tiles that are off screen. */
const OFFSCREEN_TILE: React.CSSProperties = { contentVisibility: "auto", containIntrinsicSize: "auto 300px" };

/**
 * Desktop grid video tile. The <video> element only exists while the tile is
 * near the viewport; scrolled-away tiles fall back to the poster still (or an
 * empty box of the same height). Browsers cap live media elements and each one
 * holds a decoder plus buffered data, so a folder with a few hundred clips
 * could take the tab down.
 */
function LazyTileVideo({
  url,
  poster,
  controls,
  loop,
}: {
  url: string;
  poster?: string;
  controls: boolean;
  loop: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const heightRef = useRef(0);
  const [near, setNear] = useState(false);
  const [posterOk, setPosterOk] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) heightRef.current = el.offsetHeight;
        setNear(entry.isIntersecting);
      },
      { rootMargin: "500px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const usablePoster = poster && posterOk ? poster : undefined;

  return (
    <div
      ref={ref}
      className="w-full bg-black/40 flex items-center justify-center"
      style={{ minHeight: near ? 150 : Math.max(150, heightRef.current) }}
    >
      {near ? (
        <video
          src={url}
          poster={usablePoster}
          className="w-full object-contain"
          style={{ minHeight: "150px", maxHeight: "400px" }}
          controls={controls}
          loop={loop}
          muted
          playsInline
          // @ts-ignore
          webkit-playsinline="true"
          preload="metadata"
        />
      ) : usablePoster ? (
        <img
          src={usablePoster}
          alt=""
          className="w-full object-contain"
          style={{ maxHeight: "400px" }}
          loading="lazy"
          decoding="async"
          onError={() => setPosterOk(false)}
        />
      ) : (
        <Film className="w-6 h-6 text-muted-foreground/40" />
      )}
    </div>
  );
}

// ── Folder Bar Component ────────────────────────────────────────────────

function FolderBar({
  folders,
  selectedFilter,
  onSelectFilter,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderHidden,
  resultCounts,
  unlockedFolders,
  onRequestUnlock,
  onSetPin,
  onRemovePin,
  onLockFolder,
}: {
  folders: Folder[];
  selectedFilter: FolderFilter;
  onSelectFilter: (filter: FolderFilter) => void;
  onCreateFolder: (name: string) => Promise<any>;
  onRenameFolder?: (id: string, name: string) => Promise<void>;
  onDeleteFolder?: (id: string) => Promise<void>;
  onToggleFolderHidden?: (id: string) => Promise<void>;
  resultCounts: Record<string, number>;
  unlockedFolders: Set<string>;
  onRequestUnlock: (folderId: string) => void;
  onSetPin: (folderId: string) => void;
  onRemovePin: (folderId: string) => void;
  onLockFolder: (folderId: string) => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string; count: number } | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const createInputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  const visibleFolders = folders.filter((f) => !f.hidden);
  const hiddenFolders = folders.filter((f) => f.hidden);

  useEffect(() => { if (isCreating) createInputRef.current?.focus(); }, [isCreating]);
  useEffect(() => { if (editingId) editInputRef.current?.focus(); }, [editingId]);

  const handleCreate = async () => {
    const name = newFolderName.trim();
    if (!name) { setIsCreating(false); return; }
    try { await onCreateFolder(name); setNewFolderName(""); setIsCreating(false); }
    catch (err: any) { console.error("[FolderBar] Create failed:", err.message); }
  };

  const handleRename = async (id: string) => {
    const name = editingName.trim();
    if (!name || !onRenameFolder) { setEditingId(null); return; }
    try { await onRenameFolder(id, name); } catch (err: any) { console.error("[FolderBar] Rename failed:", err.message); }
    setEditingId(null);
  };

  const currentFilterName = () => {
    if (selectedFilter === "unfiled") return "Unfiled";
    if (selectedFilter === "all") return "ALL";
    if (selectedFilter === "__trash") return "Trash";
    if (selectedFilter === "none") return "Locked";
    return folders.find((f) => f.id === selectedFilter)?.name?.toUpperCase() || "ALL";
  };

  const currentCount = () => {
    if (selectedFilter === "unfiled") return resultCounts["__unfiled"] ?? 0;
    if (selectedFilter === "all") return resultCounts["__total"] ?? 0;
    if (selectedFilter === "__trash") return resultCounts["__trash"] ?? 0;
    if (selectedFilter === "none") return 0;
    return resultCounts[selectedFilter] ?? 0;
  };

  // Mobile folder row
  const renderMobileRow = (id: string, label: string, countKey: string, isBuiltIn: boolean, folder?: Folder) => {
    const pinId = isBuiltIn ? `__${id}` : id;
    const filterValue = id;
    const hasPin = folderHasPin(pinId);
    const isUnlocked = unlockedFolders.has(pinId);
    const isLocked = hasPin && !isUnlocked;
    const isActive = selectedFilter === filterValue;
    const count = resultCounts[countKey] ?? 0;

    return (
      <div key={pinId} className={`flex items-center justify-between px-3 py-2.5 rounded transition-all ${isActive ? "bg-primary/10 border border-primary/30" : "border border-transparent hover:bg-muted/30"}`}>
        <button className="flex items-center gap-2 flex-1 min-w-0 text-left" onClick={() => {
          if (isLocked) { onRequestUnlock(pinId); }
          else { onSelectFilter(filterValue); setMobileOpen(false); }
        }}>
          {hasPin ? (isLocked ? <Lock className="w-3.5 h-3.5 flex-shrink-0 text-secondary" /> : <LockOpen className="w-3.5 h-3.5 flex-shrink-0 text-primary/50" />) : !isBuiltIn ? <FolderOpen className="w-3.5 h-3.5 flex-shrink-0 text-muted-foreground/60" /> : null}

          {editingId === id ? (
            <input ref={editInputRef} value={editingName} onChange={(e) => setEditingName(e.target.value)} onBlur={() => handleRename(id)}
              onKeyDown={(e) => { if (e.key === "Enter") handleRename(id); if (e.key === "Escape") setEditingId(null); }}
              onClick={(e) => e.stopPropagation()} className="bg-input border border-primary/50 rounded px-1.5 py-0.5 text-xs font-mono-share w-28 outline-none text-primary" />
          ) : (
            <span className={`font-mono-share text-xs tracking-wider truncate ${isActive ? "text-primary font-semibold" : isLocked ? "text-muted-foreground/70" : "text-foreground/80"}`}>{label}</span>
          )}
          <span className={`font-mono-share text-tiny flex-shrink-0 ${isActive ? "text-primary/60" : "text-muted-foreground/60"}`}>{isLocked ? "•••" : count}</span>
        </button>

        <div className="flex items-center gap-0.5 ml-1">
          {!isBuiltIn && !isLocked && (
            <button className="p-1.5 text-muted-foreground/60 hover:text-primary transition-colors" onClick={(e) => { e.stopPropagation(); setEditingId(id); setEditingName(folder?.name || ""); }} title="Rename">
              <Pencil className="w-3 h-3" />
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-1.5 text-muted-foreground/60 hover:text-muted-foreground transition-colors"><MoreVertical className="w-3 h-3" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[140px] bg-card border-border">
              {hasPin ? (
                <DropdownMenuItem className="text-xs min-h-[40px] py-2 font-mono-share text-secondary focus:bg-secondary/10 cursor-pointer" onSelect={() => onRemovePin(pinId)}>
                  <LockOpen className="w-3 h-3 mr-1.5" /> Remove PIN
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem className="text-xs min-h-[40px] py-2 font-mono-share text-primary focus:bg-primary/10 cursor-pointer" onSelect={() => onSetPin(pinId)}>
                  <Lock className="w-3 h-3 mr-1.5" /> Set PIN
                </DropdownMenuItem>
              )}
              {!isBuiltIn && onToggleFolderHidden && (
                <DropdownMenuItem className="text-xs min-h-[40px] py-2 font-mono-share text-muted-foreground focus:bg-muted/50 cursor-pointer" onSelect={() => onToggleFolderHidden(id)}>
                  <ShieldCheck className="w-3 h-3 mr-1.5" /> Locked folder
                </DropdownMenuItem>
              )}
              {!isBuiltIn && onDeleteFolder && (
                <DropdownMenuItem className="text-xs min-h-[40px] py-2 font-mono-share text-destructive focus:bg-destructive/10 cursor-pointer"
                  onSelect={() => setDeleteConfirm({ id, name: folder?.name || label, count: resultCounts[id] ?? 0 })}>
                  <Trash2 className="w-3 h-3 mr-1.5" /> Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    );
  };

  const tabClass = (active: boolean) =>
    `px-2.5 py-1.5 text-tiny font-mono-share tracking-wider whitespace-nowrap transition-colors rounded-t border-b-2 flex items-center ${active
      ? "border-primary text-primary bg-primary/10"
      : "border-transparent text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/30"
    }`;

  // Desktop: built-in tab (UNFILED / ALL)
  const renderDesktopBuiltIn = (id: string, label: string, countKey: string) => {
    const pinId = `__${id}`;
    const hasPin = folderHasPin(pinId);
    const isUnlocked = unlockedFolders.has(pinId);
    const isLocked = hasPin && !isUnlocked;
    return (
      <div key={pinId} className="flex items-center">
        <button className={tabClass(selectedFilter === id)} onClick={() => { if (isLocked) onRequestUnlock(pinId); else onSelectFilter(id); }}>
          {hasPin && (isLocked ? <Lock className="w-3 h-3 inline-block mr-1 -mt-0.5 text-secondary" /> : <LockOpen className="w-3 h-3 inline-block mr-1 -mt-0.5 text-primary/50" />)}
          {label}
          <span className="ml-1 text-muted-foreground/60">{isLocked ? "***" : (resultCounts[countKey] ?? 0)}</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button className="p-0.5 text-muted-foreground/60 hover:text-muted-foreground transition-colors"><MoreVertical className="w-3 h-3" /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[120px] bg-card border-border">
            {hasPin ? (<>
              {isUnlocked && <DropdownMenuItem className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={() => onLockFolder(pinId)}><Lock className="w-3 h-3 mr-1.5" /> Lock</DropdownMenuItem>}
              <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-secondary cursor-pointer" onSelect={() => onRemovePin(pinId)}><LockOpen className="w-3 h-3 mr-1.5" /> Remove PIN</DropdownMenuItem>
            </>) : (
              <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-primary cursor-pointer" onSelect={() => onSetPin(pinId)}><Lock className="w-3 h-3 mr-1.5" /> Set PIN</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  return (
    <>
      {/* ── Mobile: Collapsible dropdown ── */}
      <div className="sm:hidden">
        <button onClick={() => setMobileOpen(!mobileOpen)}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded border transition-all ${mobileOpen ? "border-primary/40 bg-primary/5" : "border-border/50 bg-card/60 hover:border-primary/30"}`}>
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-primary/60" />
            <span className="font-orbitron text-xs tracking-wider text-primary">{currentFilterName()}</span>
            <span className="font-mono-share text-tiny text-muted-foreground/70 bg-muted/30 px-1.5 py-0.5 rounded">{currentCount()}</span>
          </div>
          <ChevronDown className={`w-4 h-4 text-muted-foreground/70 transition-transform ${mobileOpen ? "rotate-180" : ""}`} />
        </button>

        {mobileOpen && (
          <div className="mt-1 border border-border/50 rounded bg-card/80 backdrop-blur-sm py-1 space-y-0.5 animate-slide-up max-h-[50vh] overflow-y-auto">
            {renderMobileRow("unfiled", "Unfiled", "__unfiled", true)}
            {visibleFolders.map((f) => renderMobileRow(f.id, (f.name ?? "").toUpperCase(), f.id, false, f))}
            {renderMobileRow("all", "ALL", "__total", true)}
            {/* Trash tab (mobile) */}
            <button
              className={`w-full flex items-center gap-2 px-3 py-2 text-left transition-colors ${selectedFilter === "__trash" ? "bg-destructive/10 text-destructive" : "hover:bg-muted/30 text-muted-foreground/60"}`}
              onClick={() => { onSelectFilter?.("__trash"); setMobileOpen(false); }}
            >
              <Trash2 className="w-3 h-3" />
              <span className="font-mono-share text-tiny">Trash</span>
              <span className="font-mono-share text-tiny text-muted-foreground/60 ml-auto">{resultCounts.__trash ?? 0}</span>
            </button>

            {hiddenFolders.length > 0 && (() => {
              const vaultHasPin = folderHasPin("__vault");
              const vaultUnlocked = unlockedFolders.has("__vault");
              const vaultLocked = vaultHasPin && !vaultUnlocked;
              return (
                <div className="border-t border-border/30 pt-1 mt-1">
                  <div className="px-3 py-1 text-micro font-orbitron tracking-wider text-muted-foreground/60 flex items-center gap-1.5">
                    VAULT
                    {vaultHasPin && (vaultLocked
                      ? <Lock className="w-2.5 h-2.5 text-secondary" />
                      : <LockOpen className="w-2.5 h-2.5 text-muted-foreground/60" />
                    )}
                  </div>
                  {vaultLocked ? (
                    <button className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/30 transition-colors" onClick={() => { onRequestUnlock("__vault"); setMobileOpen(false); }}>
                      <Lock className="w-3 h-3 text-secondary" />
                      <span className="font-mono-share text-tiny text-secondary">Tap to unlock</span>
                    </button>
                  ) : (<>
                    {hiddenFolders.map((f) => (
                      <button key={f.id} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/30 transition-colors" onClick={() => onToggleFolderHidden?.(f.id)}>
                        <Eye className="w-3 h-3 text-muted-foreground/60" />
                        <span className="font-mono-share text-tiny text-muted-foreground/60">{(f.name ?? "").toUpperCase()}</span>
                        <span className="font-mono-share text-micro text-muted-foreground/60 ml-auto">Restore</span>
                      </button>
                    ))}
                    {vaultHasPin ? (
                      <button className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/30 transition-colors" onClick={() => { onLockFolder("__vault"); setMobileOpen(false); }}>
                        <Lock className="w-3 h-3 text-muted-foreground/60" />
                        <span className="font-mono-share text-tiny text-muted-foreground/60">Lock folder</span>
                      </button>
                    ) : (
                      <button className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/30 transition-colors" onClick={() => { onSetPin("__vault"); setMobileOpen(false); }}>
                        <Lock className="w-3 h-3 text-muted-foreground/60" />
                        <span className="font-mono-share text-tiny text-muted-foreground/60">Set PIN</span>
                      </button>
                    )}
                  </>)}
                </div>
              );
            })()}

            <div className="border-t border-border/30 pt-1 mt-1 px-2">
              {isCreating ? (
                <input ref={createInputRef} value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} onBlur={handleCreate}
                  onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") { setIsCreating(false); setNewFolderName(""); } }}
                  placeholder="folder name..." className="w-full bg-input border border-primary/50 rounded px-2 py-1.5 text-xs font-mono-share outline-none text-primary placeholder:text-muted-foreground/60" />
              ) : (
                <button className="w-full flex items-center gap-2 px-1 py-2 text-muted-foreground/70 hover:text-primary transition-colors" onClick={() => setIsCreating(true)}>
                  <FolderPlus className="w-3.5 h-3.5" /><span className="font-mono-share text-tiny">New folder</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Desktop: Horizontal tab bar ── */}
      <div className="hidden sm:flex items-center gap-0.5 overflow-x-auto scrollbar-hide pb-px border-b border-border/50 -mb-px">
        {renderDesktopBuiltIn("unfiled", "Unfiled", "__unfiled")}
        {visibleFolders.map((folder) => {
          const hasPin = folderHasPin(folder.id);
          const isUnlocked = unlockedFolders.has(folder.id);
          const isLocked = hasPin && !isUnlocked;
          return (
            <div key={folder.id} className="flex items-center">
              {editingId === folder.id ? (
                <input ref={editInputRef} value={editingName} onChange={(e) => setEditingName(e.target.value)} onBlur={() => handleRename(folder.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleRename(folder.id); if (e.key === "Escape") setEditingId(null); }}
                  className="bg-input border border-primary/50 rounded px-1.5 py-1 text-tiny font-mono-share w-20 outline-none text-primary" />
              ) : (
                <button className={tabClass(selectedFilter === folder.id)} onClick={() => { if (isLocked) onRequestUnlock(folder.id); else onSelectFilter(folder.id); }}
                  onDoubleClick={() => { if (!isLocked) { setEditingId(folder.id); setEditingName(folder.name); } }}>
                  {hasPin ? (isLocked ? <Lock className="w-3 h-3 inline-block mr-1 -mt-0.5 text-secondary" /> : <LockOpen className="w-3 h-3 inline-block mr-1 -mt-0.5 text-primary/50" />) : <FolderOpen className="w-3 h-3 inline-block mr-1 -mt-0.5" />}
                  {(folder.name ?? "").toUpperCase()}
                  <span className="ml-1 text-muted-foreground/60">{isLocked ? "***" : (resultCounts[folder.id] ?? 0)}</span>
                </button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild><button className="p-0.5 text-muted-foreground/60 hover:text-muted-foreground transition-colors"><MoreVertical className="w-3 h-3" /></button></DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-[120px] bg-card border-border">
                  <DropdownMenuItem className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={() => { setEditingId(folder.id); setEditingName(folder.name); }}><Pencil className="w-3 h-3 mr-1.5" /> Rename</DropdownMenuItem>
                  {hasPin ? (<>
                    {isUnlocked && <DropdownMenuItem className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={() => onLockFolder(folder.id)}><Lock className="w-3 h-3 mr-1.5" /> Lock</DropdownMenuItem>}
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-secondary cursor-pointer" onSelect={() => onRemovePin(folder.id)}><LockOpen className="w-3 h-3 mr-1.5" /> Remove PIN</DropdownMenuItem>
                  </>) : (
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-primary cursor-pointer" onSelect={() => onSetPin(folder.id)}><Lock className="w-3 h-3 mr-1.5" /> Set PIN</DropdownMenuItem>
                  )}
                  {onToggleFolderHidden && <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-muted-foreground cursor-pointer" onSelect={() => onToggleFolderHidden(folder.id)}><ShieldCheck className="w-3 h-3 mr-1.5" /> Locked folder</DropdownMenuItem>}
                  {onDeleteFolder && <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-destructive cursor-pointer" onSelect={() => setDeleteConfirm({ id: folder.id, name: folder.name, count: resultCounts[folder.id] ?? 0 })}><Trash2 className="w-3 h-3 mr-1.5" /> Delete</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        })}
        {hiddenFolders.length > 0 && (() => {
          const vaultHasPin = folderHasPin("__vault");
          const vaultUnlocked = unlockedFolders.has("__vault");
          const vaultLocked = vaultHasPin && !vaultUnlocked;
          return vaultLocked ? (
            <button
              className="px-2 py-1.5 flex items-center gap-1 text-muted-foreground/60 hover:text-muted-foreground/60 transition-colors"
              title="Vault (locked)"
              onClick={() => onRequestUnlock("__vault")}
            >
              <Lock className="w-3 h-3" /><span className="text-micro font-mono-share opacity-50">{hiddenFolders.length}</span>
            </button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button className="px-2 py-1.5 flex items-center gap-1 text-muted-foreground/60 hover:text-muted-foreground/60 transition-colors" title="Vault"><ShieldCheck className="w-3 h-3" /><span className="text-micro font-mono-share opacity-50">{hiddenFolders.length}</span></button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[140px] bg-card border-border">
                <div className="px-3 py-1.5 text-tiny font-orbitron tracking-wider text-muted-foreground/60 border-b border-border/50 mb-1">Locked folder</div>
                {hiddenFolders.map((f) => <DropdownMenuItem key={f.id} className="text-tiny py-1.5 font-mono-share text-muted-foreground cursor-pointer" onSelect={() => onToggleFolderHidden?.(f.id)}><Eye className="w-3 h-3 mr-1.5" /> {(f.name ?? "").toUpperCase()} — RESTORE</DropdownMenuItem>)}
                <div className="border-t border-border/50 mt-1 pt-1">
                  {vaultHasPin ? (<>
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={() => onLockFolder("__vault")}><Lock className="w-3 h-3 mr-1.5" /> Lock folder</DropdownMenuItem>
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-secondary cursor-pointer" onSelect={() => onRemovePin("__vault")}><LockOpen className="w-3 h-3 mr-1.5" /> Remove PIN</DropdownMenuItem>
                  </>) : (
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share text-primary cursor-pointer" onSelect={() => onSetPin("__vault")}><Lock className="w-3 h-3 mr-1.5" /> Set PIN</DropdownMenuItem>
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        })()}
        {renderDesktopBuiltIn("all", "ALL", "__total")}
        {/* Trash tab */}
        <button
          className={`${tabClass(selectedFilter === "__trash")} ${selectedFilter === "__trash" ? "!text-destructive !border-destructive/60" : "text-muted-foreground/70"}`}
          onClick={() => onSelectFilter?.("__trash")}
        >
          <Trash2 className="w-3 h-3 inline-block mr-1 -mt-0.5" />
          Trash
          <span className="ml-1 text-muted-foreground/60">{resultCounts.__trash ?? 0}</span>
        </button>
        {isCreating ? (
          <input ref={createInputRef} value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} onBlur={handleCreate}
            onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") { setIsCreating(false); setNewFolderName(""); } }}
            placeholder="folder name..." className="bg-input border border-primary/50 rounded px-1.5 py-1 text-tiny font-mono-share w-24 outline-none text-primary placeholder:text-muted-foreground/60" />
        ) : (
          <button className="px-2 py-1.5 flex items-center justify-center text-muted-foreground/60 hover:text-primary transition-colors" onClick={() => setIsCreating(true)} title="Create folder">
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <AlertDialogContent className="bg-card border-border sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-orbitron text-sm tracking-wider text-destructive">Dismantle folder?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="font-mono-share text-xs text-muted-foreground space-y-2">
                <p>This will permanently deallocate the folder <span className="text-foreground font-semibold">&quot;{deleteConfirm?.name}&quot;</span> from the grid.</p>
                <p className="text-primary/90">{deleteConfirm && deleteConfirm.count > 0 ? `WARNING: ${deleteConfirm.count} asset(s) currently in this folder will be REASSIGNED to UNFILED. They are not deleted.` : "No assets in this folder. Safe to proceed."}</p>
                <p className="text-destructive/80">This operation cannot be undone. Confirm to proceed.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-orbitron text-tiny">Cancel</AlertDialogCancel>
            <AlertDialogAction className="font-orbitron text-tiny bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => { if (deleteConfirm && onDeleteFolder) { await onDeleteFolder(deleteConfirm.id); setDeleteConfirm(null); } }}>Delete folder</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// ── Move to Folder Menu ─────────────────────────────────────────────────

function MoveToFolderMenu({
  folders,
  currentFolderId,
  onMove,
  onClose,
}: {
  folders: Folder[];
  currentFolderId: string | null | undefined;
  onMove: (folderId: string | null) => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      // Ignore clicks inside the menu itself
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      onClose();
    };
    // Use setTimeout to avoid closing immediately on the same click that opened it
    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClick);
    }, 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [onClose]);

  // Mobile: portaled full-screen sheet — must not stay mounted under page content (blocks nav)
  const tabActive = useTabActive();
  const mobileSheet = typeof document !== "undefined" && tabActive ? createPortal(
    <div className="sm:hidden fixed inset-0 z-[200]" onClick={onClose} role="presentation">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="absolute left-0 right-0 bg-card border-t border-border/60 rounded-t-xl shadow-2xl animate-slide-up"
        style={{ bottom: 'calc(56px + env(safe-area-inset-bottom, 0px))' }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Handle bar */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 rounded-full bg-muted-foreground/30" />
        </div>
        <div className="px-4 py-2 text-tiny font-orbitron tracking-wider text-muted-foreground/70 border-b border-border/40">
          Move to folder
        </div>
        <div className="overflow-y-auto max-h-[45vh] pb-3">
          <button
            className={`w-full text-left px-4 py-3.5 text-xs font-mono-share transition-colors flex items-center gap-2 ${!currentFolderId ? "text-primary bg-primary/10" : "text-muted-foreground"}`}
            onClick={() => { onMove(null); onClose(); }}
          >
            Unfiled
          </button>
          {folders.filter((f) => !f.hidden).map((folder) => (
            <button
              key={folder.id}
              className={`w-full text-left px-4 py-3.5 text-xs font-mono-share transition-colors flex items-center gap-2 ${currentFolderId === folder.id ? "text-primary bg-primary/10" : "text-muted-foreground"}`}
              onClick={() => { onMove(folder.id); onClose(); }}
            >
              <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" />
              {(folder.name ?? "").toUpperCase()}
            </button>
          ))}
          {folders.filter((f) => !f.hidden).length === 0 && (
            <div className="px-4 py-4 text-xs font-mono-share text-muted-foreground/60">
              No folders yet
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  ) : null;

  // Desktop: absolute dropdown anchored to trigger button
  const desktopMenu = (
    <div
      ref={menuRef}
      className="hidden sm:block absolute right-0 top-full mt-1 z-[60] bg-card border border-border rounded shadow-lg py-1 min-w-[140px] max-h-[280px] overflow-y-auto"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-1.5 text-tiny font-orbitron tracking-wider text-muted-foreground/70 border-b border-border/50 mb-1 sticky top-0 bg-card z-10">
        Move to
      </div>
      <button
        className={`w-full text-left px-3 py-1.5 text-tiny font-mono-share transition-colors flex items-center gap-1.5 ${!currentFolderId ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"}`}
        onClick={() => { onMove(null); onClose(); }}
      >
        Unfiled
      </button>
      {folders.filter((f) => !f.hidden).map((folder) => (
        <button
          key={folder.id}
          className={`w-full text-left px-3 py-1.5 text-tiny font-mono-share transition-colors flex items-center gap-1.5 ${currentFolderId === folder.id ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-muted/50"}`}
          onClick={() => { onMove(folder.id); onClose(); }}
        >
          <FolderOpen className="w-3 h-3 flex-shrink-0" />
          {(folder.name ?? "").toUpperCase()}
        </button>
      ))}
      {folders.length === 0 && (
        <div className="px-3 py-1.5 text-tiny font-mono-share text-muted-foreground/60">
          No folders yet
        </div>
      )}
    </div>
  );

  return (
    <>
      {mobileSheet}
      {/* Desktop dropdown */}
      {desktopMenu}
    </>
  );
}

// ── Main Component ──────────────────────────────────────────────────────

function dismissBlockingUiState(setters: {
  setExpandedId: (v: string | null) => void;
  setMoveMenuId: (v: string | null) => void;
  setSelectMode: (v: boolean) => void;
  setSelectedIds: (v: Set<string>) => void;
  setDeleteConfirmId: (v: string | null) => void;
  setPinDialog: (v: null) => void;
}) {
  setters.setExpandedId(null);
  setters.setMoveMenuId(null);
  setters.setSelectMode(false);
  setters.setSelectedIds(new Set());
  setters.setDeleteConfirmId(null);
  setters.setPinDialog(null);
}

const ResultsGrid: React.FC<ResultsGridProps> = ({
  results,
  isLoading,
  elapsedSeconds = 0,
  loadingPhase,
  onClear,
  onDelete,
  onEditImage,
  onAnimateImage,
  onRedo,
  canRedo,
  folders = [],
  selectedFilter = "all",
  onSelectFilter,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolderHidden,
  onMoveToFolder,
  onBulkMoveToFolder,
  onBulkDelete,
  onEmptyTrash,
  searchQuery = "",
  onSearchChange,
  typeFilter = "all",
  onTypeFilterChange,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Sound toggle for the expanded video viewer — starts muted (autoplay), tap to unmute.
  const [expandedMuted, setExpandedMuted] = useState(true);
  // Loop videos in the library viewers. On by default, remembered per device.
  const [loopVideos, setLoopVideos] = useState(() => {
    try { return localStorage.getItem("library-video-loop") !== "off"; } catch { return true; }
  });
  const toggleLoopVideos = useCallback(() => {
    setLoopVideos((prev) => {
      const next = !prev;
      try { localStorage.setItem("library-video-loop", next ? "on" : "off"); } catch { /* ignore */ }
      return next;
    });
  }, []);
  const isSmUp = useIsSmUp();
  // Tiles are mounted a page at a time; the sentinel under the grid adds more.
  const [visibleCount, setVisibleCount] = useState(GRID_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [mobileIndex, setMobileIndex] = useState(0);
  /**
   * Mobile layout: "single" is the original one-at-a-time swipe carousel,
   * "grid" is a 2-up thumbnail wall for scanning a large library quickly.
   * Persisted so the choice survives navigation — scrolling back through a few
   * hundred items one swipe at a time was the complaint this fixes.
   */
  const [mobileView, setMobileView] = useState<"single" | "grid">(() => {
    try {
      return localStorage.getItem("library-mobile-view") === "grid" ? "grid" : "single";
    } catch {
      return "single";
    }
  });
  const setMobileViewPersisted = useCallback((v: "single" | "grid") => {
    setMobileView(v);
    try { localStorage.setItem("library-mobile-view", v); } catch { /* ignore */ }
  }, []);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [moveMenuId, setMoveMenuId] = useState<string | null>(null);

  // Multi-select state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const isTrashView = selectedFilter === "__trash";

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const confirmDelete = useCallback((id: string) => {
    setDeleteConfirmId(id);
  }, []);

  const executeDelete = useCallback(() => {
    if (deleteConfirmId) {
      onDelete(deleteConfirmId);
      if (expandedId === deleteConfirmId) setExpandedId(null);
      setDeleteConfirmId(null);
    }
  }, [deleteConfirmId, onDelete, expandedId]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  // ZIP export state
  const [zipExporting, setZipExporting] = useState(false);
  const [zipProgress, setZipProgress] = useState({ completed: 0, total: 0 });

  // Share CTA state — show after results appear
  const [shareCTADismissed, setShareCTADismissed] = useState(false);
  const [lastShareUrl, setLastShareUrl] = useState<string | null>(null);
  const showShareCTA = !isLoading && results.length > 0 && !shareCTADismissed;
  const prevResultsCount = useRef(results.length);
  useEffect(() => {
    if (results.length > prevResultsCount.current) {
      setShareCTADismissed(false);
      setLastShareUrl(null);
    }
    prevResultsCount.current = results.length;
  }, [results.length]);

  // Purge confirmation state
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);

  // PIN lock state
  const [unlockedFolders, setUnlockedFolders] = useState<Set<string>>(new Set());
  const [pinDialog, setPinDialog] = useState<{
    mode: "set" | "unlock" | "remove";
    folderId: string;
    folderName: string;
  } | null>(null);

  const dismissBlockingUI = useCallback(() => {
    dismissBlockingUiState({
      setExpandedId,
      setMoveMenuId,
      setSelectMode,
      setSelectedIds,
      setDeleteConfirmId,
      setPinDialog,
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissBlockingUI();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dismissBlockingUI]);

  useEffect(() => () => { dismissBlockingUI(); }, [dismissBlockingUI]);

  useEffect(() => {
    dismissBlockingUI();
  }, [location.pathname, dismissBlockingUI]);

  const prevResultsLen = useRef(results.length);
  useEffect(() => {
    if (results.length > prevResultsLen.current) {
      dismissBlockingUI();
    }
    prevResultsLen.current = results.length;
  }, [results.length, dismissBlockingUI]);

  // Resolve display name for any folder ID (including built-in __unfiled / __all)
  const getFolderName = useCallback((folderId: string): string => {
    if (folderId === "__unfiled") return "Unfiled";
    if (folderId === "__all") return "ALL";
    if (folderId === "__vault") return "Locked folder";
    return folders.find((f) => f.id === folderId)?.name || folderId;
  }, [folders]);

  const handleRequestUnlock = useCallback((folderId: string) => {
    setPinDialog({ mode: "unlock", folderId, folderName: getFolderName(folderId) });
  }, [getFolderName]);

  const handleSetPin = useCallback((folderId: string) => {
    setPinDialog({ mode: "set", folderId, folderName: getFolderName(folderId) });
  }, [getFolderName]);

  const handleRemovePin = useCallback((folderId: string) => {
    setPinDialog({ mode: "remove", folderId, folderName: getFolderName(folderId) });
  }, [getFolderName]);

  const handleLockFolder = useCallback((folderId: string) => {
    setUnlockedFolders((prev) => {
      const next = new Set(prev);
      next.delete(folderId);
      return next;
    });
    // If we're currently viewing this folder, switch to "none" so locked content isn't visible
    const filterForId = folderId === "__unfiled" ? "unfiled" : folderId === "__all" ? "all" : folderId;
    if (onSelectFilter && selectedFilter === filterForId) {
      onSelectFilter("none");
    }
  }, [onSelectFilter, selectedFilter]);

  // Convert a PIN storage ID back to the filter value for onSelectFilter
  const pinIdToFilter = useCallback((pinId: string): string => {
    if (pinId === "__unfiled") return "unfiled";
    if (pinId === "__all") return "all";
    return pinId;
  }, []);

  const handlePinSubmit = useCallback(async (pin: string) => {
    if (!pinDialog) return;
    const { mode, folderId } = pinDialog;

    if (mode === "set") {
      await setFolderPin(folderId, pin);
      setPinDialog(null);
    } else if (mode === "unlock") {
      const valid = await verifyPin(folderId, pin);
      if (valid) {
        setUnlockedFolders((prev) => new Set([...prev, folderId]));
        setPinDialog(null);
        if (onSelectFilter) onSelectFilter(pinIdToFilter(folderId));
      } else {
        setPinDialog(null);
        setTimeout(() => {
          setPinDialog({ mode: "unlock", folderId, folderName: getFolderName(folderId) });
        }, 100);
      }
    } else if (mode === "remove") {
      const valid = await verifyPin(folderId, pin);
      if (valid) {
        removeFolderPin(folderId);
        setUnlockedFolders((prev) => {
          const next = new Set(prev);
          next.delete(folderId);
          return next;
        });
        setPinDialog(null);
      } else {
        setPinDialog(null);
        setTimeout(() => {
          setPinDialog({ mode: "remove", folderId, folderName: getFolderName(folderId) });
        }, 100);
      }
    }
  }, [pinDialog, getFolderName, pinIdToFilter, onSelectFilter]);

  // Exit select mode when switching filters
  const prevFilter = useRef(selectedFilter);
  useEffect(() => {
    if (prevFilter.current !== selectedFilter) {
      exitSelectMode();
      prevFilter.current = selectedFilter;
    }
  }, [selectedFilter, exitSelectMode]);

  // Filter results based on selected folder (trash excluded from "all" and "unfiled")
  // Folders whose contents stay out of the ALL view: PIN-protected ones and
  // those moved into the locked-folder vault. Their items are only shown by
  // opening the folder itself (which asks for the PIN), even after it has been
  // unlocked this session. pinDialog is a dependency because PINs live in
  // localStorage and it is what changes when one is set or removed.
  const lockedFolderIds = React.useMemo(
    () => new Set(folders.filter((f) => f.hidden || folderHasPin(f.id)).map((f) => f.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folders, pinDialog],
  );

  const filteredResults = React.useMemo(() => {
    if (selectedFilter === "none") return [];
    if (selectedFilter === "__trash") return results.filter((r) => r.folderId === "__trash");
    if (selectedFilter === "all") return results.filter((r) => r.folderId !== "__trash" && !(r.folderId && lockedFolderIds.has(r.folderId)));
    if (selectedFilter === "unfiled") return results.filter((r) => !r.folderId || r.folderId === "");
    return results.filter((r) => r.folderId === selectedFilter);
  }, [results, selectedFilter, lockedFolderIds]);

  // Compute result counts per folder for badges
  const resultCounts = React.useMemo(() => {
    // Matches what the ALL view shows: no trash, nothing from locked folders.
    const nonTrash = results.filter((r) => r.folderId !== "__trash" && !(r.folderId && lockedFolderIds.has(r.folderId)));
    const counts: Record<string, number> = {
      __total: nonTrash.length,
      __unfiled: results.filter((r) => !r.folderId || r.folderId === "").length,
      __trash: results.filter((r) => r.folderId === "__trash").length,
    };
    for (const folder of folders) {
      counts[folder.id] = results.filter((r) => r.folderId === folder.id).length;
    }
    return counts;
  }, [results, folders, lockedFolderIds]);

  const expandedResult = filteredResults.find((r) => r.id === expandedId);

  // Opening a different folder starts again from the first page.
  useEffect(() => {
    setVisibleCount(GRID_PAGE_SIZE);
  }, [selectedFilter, typeFilter]);

  const visibleResults = React.useMemo(
    () => filteredResults.slice(0, visibleCount),
    [filteredResults, visibleCount],
  );
  const hasMoreResults = visibleCount < filteredResults.length;

  // Re-created after every page so a sentinel that is still on screen (short
  // page, tall monitor) fires again instead of stalling.
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMoreResults) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisibleCount(filteredResults.length);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => c + GRID_PAGE_SIZE);
        }
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreResults, visibleCount, filteredResults.length, isSmUp, mobileView]);

  const clampedIndex = Math.min(mobileIndex, Math.max(filteredResults.length - 1, 0));

  const swipeHandlers = useSwipe({
    onSwipeLeft: () => {
      if (clampedIndex < filteredResults.length - 1) setMobileIndex(clampedIndex + 1);
    },
    onSwipeRight: () => {
      if (clampedIndex > 0) setMobileIndex(clampedIndex - 1);
    },
    threshold: 40,
  });

  // Keep the user near the photo they were viewing when the list changes
  // (delete, move-to-folder, filter switch). We snapshot the previous id list
  // and, when filteredResults changes, look up where the previously viewed
  // item moved to — or fall back to the same slot if it was removed.
  const prevIdsRef = React.useRef<string[]>([]);

  React.useEffect(() => {
    const prevIds = prevIdsRef.current;
    const newIds = filteredResults.map((r) => r.id);
    prevIdsRef.current = newIds;

    if (newIds.length === 0) {
      setMobileIndex(0);
      return;
    }
    // First populate — nothing to reconcile against.
    if (prevIds.length === 0) return;

    setMobileIndex((cur) => {
      const viewedId = prevIds[cur];
      if (viewedId) {
        const newIdx = newIds.indexOf(viewedId);
        if (newIdx >= 0) return newIdx; // item still exists, follow it
      }
      // Item gone (deleted or filtered out) — stay on the same slot so the
      // neighbour fills in, clamped to the new length.
      return Math.min(cur, newIds.length - 1);
    });
  }, [filteredResults]);




  const handleCopyPrompt = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch { /* clipboard blocked */ }
  }, []);

  const handleSharePrompt = useCallback((result: GrokResult) => {
    if (!result.revised_prompt) return;
    sessionStorage.setItem(
      "prompt-share-draft",
      JSON.stringify({
        prompt: result.revised_prompt,
        exampleImageUrl: result.type === "image" ? result.url : "",
        mode: result.type === "video" ? "text-to-video" : "text-to-image",
      })
    );
    navigate("/prompts?share=1");
  }, [navigate]);

  const handleMove = useCallback(async (resultId: string, folderId: string | null) => {
    if (onMoveToFolder) {
      await onMoveToFolder(resultId, folderId);
    }
  }, [onMoveToFolder]);

  const [sharingId, setSharingId] = useState<string | null>(null);
  const refCodeRef = useRef<string | null>(null);
  const ambassadorRef = useRef<{ pct: number } | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("auth-token");
    if (!token) return;
    const apiBase = (import.meta.env.VITE_API_URL as string) || "/api";
    const post = (path: string, body: any) =>
      fetch(`${apiBase}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

    post("/referral", { action: "get-code" }).then((d) => { if (d?.code) refCodeRef.current = d.code; });

    // An ambassador's vanity code has to win here. Sharing your own art is the
    // single highest-intent moment on the site, and tagging those links with
    // the credits-only referral code would quietly route an ambassador's whole
    // audience past the path that actually pays them.
    post("/ambassador", { action: "mine" }).then((d) => {
      const amb = d?.ambassador;
      if (amb?.code && amb.status === "active") {
        refCodeRef.current = amb.code;
        ambassadorRef.current = { pct: amb.commissionPct };
      }
    });
  }, []);

  /** Copy or share the link from a share API response */
  const copyOrShareLink = useCallback(async (data: { shareUrl: string }, _result: GrokResult) => {
    const shareLink = refCodeRef.current
      ? `${data.shareUrl}?ref=${refCodeRef.current}`
      : data.shareUrl;

    setLastShareUrl(shareLink);

    const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

    if (mobile && navigator.share) {
      try {
        await navigator.share({ title: BRAND.name, url: shareLink });
        return;
      } catch (e: any) {
        if (e?.name === "AbortError") return;
      }
    }

    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareLink);
        copied = true;
      } catch { /* clipboard blocked without user gesture */ }
    }
    if (!copied) {
      const ta = document.createElement("textarea");
      ta.value = shareLink;
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { copied = document.execCommand("copy"); } catch { /* fallback failed */ }
      document.body.removeChild(ta);
    }

    if (copied) {
      // Peak-intent moment: they just shared something they made. Say what the
      // link earns, since most people never learn their share links pay.
      toast.success(t("results.copyLink"), {
        description: ambassadorRef.current
          ? `You earn ${ambassadorRef.current.pct}% cash on anything they buy.`
          : refCodeRef.current
            ? "Your referral code is attached — you earn credits if they sign up and buy."
            : undefined,
      });
    } else if (navigator.share) {
      try {
        await navigator.share({ title: BRAND.name, url: shareLink });
      } catch { /* user cancelled */ }
    } else {
      toast.success("Share link ready — tap to copy:", { description: shareLink });
    }
  }, []);

  // Cache: resultId → shareUrl (avoids duplicate uploads)
  const shareCacheRef = useRef<Map<string, string>>(new Map());

  /** Upload media to Blob and copy/share the link */
  const handleShare = useCallback(async (result: GrokResult) => {
    // Return cached link if already shared
    const cached = shareCacheRef.current.get(result.id);
    if (cached) {
      await copyOrShareLink({ shareUrl: cached }, result);
      return;
    }

    setSharingId(result.id);
    try {
      const shareBase = (import.meta.env.VITE_API_URL as string) || "/api";

      // For external URLs (videos, remote images) let the server download directly
      // to avoid Vercel's ~4.5MB request body limit
      if (result.url.startsWith("https://")) {
        const token = localStorage.getItem("auth-token");
        const res = await fetch(`${shareBase}/share`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            mediaUrl: result.url,
            mediaType: result.type,
            prompt: result.revised_prompt || "",
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Upload failed (${res.status})`);
        }
        const data = await res.json();
        shareCacheRef.current.set(result.id, data.shareUrl);
        recordShareLink(result.id, data.shareUrl);
        await copyOrShareLink(data, result);
        return;
      }

      // For local data (IndexedDB / blob: URLs) send as base64
      let mediaBase64 = result.url;
      if (!mediaBase64.startsWith("data:")) {
        const stored = await getResultDataUrl(result.id).catch(() => null);
        if (stored && stored.startsWith("data:")) {
          mediaBase64 = stored;
        } else if (mediaBase64.startsWith("blob:")) {
          const resp = await fetch(mediaBase64);
          if (!resp.ok) throw new Error("Failed to fetch media");
          const blob = await resp.blob();
          mediaBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = () => reject(new Error("FileReader failed"));
            reader.readAsDataURL(blob);
          });
        }
      }

      const token2 = localStorage.getItem("auth-token");
      const res = await fetch(`${shareBase}/share`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token2 ? { Authorization: `Bearer ${token2}` } : {}),
        },
        body: JSON.stringify({
          mediaBase64,
          mediaType: result.type,
          prompt: result.revised_prompt || "",
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Upload failed (${res.status})`);
      }
      const data = await res.json();
      shareCacheRef.current.set(result.id, data.shareUrl);
      await copyOrShareLink(data, result);
    } catch (err: any) {
      console.error("[share] error:", err);
      toast.error(t("results.shareError"), {
        description: err?.message || "Unknown error",
      });
    } finally {
      setSharingId(null);
    }
  }, []);

  /** Upload media then post to feed */
  const [feedPostingId, setFeedPostingId] = useState<string | null>(null);
  const [feedDialogResult, setFeedDialogResult] = useState<GrokResult | null>(null);

  const handlePostToFeed = useCallback((result: GrokResult) => {
    setFeedDialogResult(result);
  }, []);

  const submitPostToFeed = useCallback(async (values: PostToFeedValues) => {
    const result = feedDialogResult;
    if (!result) return;
    setFeedPostingId(result.id);
    try {
      const shareBase = (import.meta.env.VITE_API_URL as string) || "/api";
      let mediaUrl = result.url;
      let previewUrl: string | undefined;

      // Upload if not already in permanent storage
      const isPermanent = isPermanentPublicMediaUrl(mediaUrl);
      if (!isPermanent) {
        let mediaBlob: Blob | null = null;
        const src = result.url;

        if (src.startsWith("data:")) {
          mediaBlob = await fetch(src).then((r) => r.blob());
        } else {
          const stored = await getResultDataUrl(result.id).catch(() => null);
          if (stored && stored.startsWith("data:")) {
            mediaBlob = await fetch(stored).then((r) => r.blob());
          } else if (src.startsWith("https://") || src.startsWith("http://")) {
            const token = localStorage.getItem("auth-token");
            const dlRes = await fetch(`${shareBase}/share`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ mediaUrl: src, mediaType: result.type, prompt: result.revised_prompt || "" }),
            });
            if (!dlRes.ok) throw new Error("Upload failed");
            const dlData = await dlRes.json();
            mediaUrl = dlData.r2Url;
            mediaBlob = null;
          } else if (src.startsWith("blob:")) {
            const resp = await fetch(src);
            if (!resp.ok) throw new Error("Failed to fetch media");
            mediaBlob = await resp.blob();
          }
        }

        if (mediaBlob) {
          const uploaded = await uploadPublicMedia(mediaBlob, "feed", result.type === "video" ? "post.mp4" : "post.png");
          mediaUrl = uploaded.url;
          previewUrl = uploaded.previewUrl;
        }
      }

      // Create feed post
      const token = localStorage.getItem("auth-token");
      const feedRes = await fetch(`${shareBase}/feed`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text: values.caption || result.revised_prompt || "",
          imageUrl: mediaUrl,
          previewImageUrl: previewUrl,
          isMature: values.isMature,
          lockCost: values.lockCost,
          lockPriceCents: values.lockPriceCents,
          lockXrgeAmount: values.lockXrgeAmount || undefined,
        }),
      });
      if (!feedRes.ok) {
        const errData = await feedRes.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to post to feed");
      }
      toast.success("Posted to feed!");
      setFeedDialogResult(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to post to feed");
    } finally {
      setFeedPostingId(null);
    }
  }, [feedDialogResult]);

  // ── Post as Story ──────────────────────────────────────────────────────
  const [storyPostingId, setStoryPostingId] = useState<string | null>(null);
  const [storyLockDialog, setStoryLockDialog] = useState<{
    mediaUrl: string;
    previewUrl?: string;
    mediaType: string;
    caption: string;
    prompt: string;
  } | null>(null);
  const [storyLockCredits, setStoryLockCredits] = useState(0);
  const [storyLockXrge, setStoryLockXrge] = useState("");
  // Starts on for accounts that have posted 18+ before; otherwise off.
  const [storyMature, setStoryMature] = useState(false);
  const storyDialogOpen = !!storyLockDialog;
  useEffect(() => {
    if (!storyDialogOpen) return;
    setStoryMature(false);
    let cancelled = false;
    apiFetch<{ posts_18plus?: boolean }>("/auth/me")
      .then((me) => { if (!cancelled && me.posts_18plus) setStoryMature(true); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [storyDialogOpen]);

  const handlePostStory = useCallback(async (result: GrokResult) => {
    setStoryPostingId(result.id);
    try {
      // Reuse the share upload flow to get a public URL
      let mediaUrl = result.url;
      let previewUrl: string | undefined;

      // Only skip upload if the URL is already in permanent blob storage
      const isPermanent = isPermanentPublicMediaUrl(mediaUrl);
      if (!isPermanent) {
        let mediaBlob: Blob | null = null;
        const src = result.url;

        if (src.startsWith("data:")) {
          mediaBlob = await fetch(src).then((r) => r.blob());
        } else {
          const stored = await getResultDataUrl(result.id).catch(() => null);
          if (stored && stored.startsWith("data:")) {
            mediaBlob = await fetch(stored).then((r) => r.blob());
          } else if (src.startsWith("http") || src.startsWith("blob:")) {
            if (src.startsWith("https://") || src.startsWith("http://")) {
              const token = localStorage.getItem("auth-token");
              const dlRes = await fetch(apiUrl("/share"), {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ mediaUrl: src, mediaType: result.type, prompt: result.revised_prompt || "" }),
              });
              if (!dlRes.ok) {
                const errBody = await dlRes.json().catch(() => null);
                throw new Error(errBody?.error || `Upload failed (${dlRes.status})`);
              }
              const dlData = await dlRes.json();
              mediaUrl = dlData.r2Url;
              mediaBlob = null;
            } else {
              const resp = await fetch(src);
              if (!resp.ok) throw new Error("Failed to fetch media for upload");
              mediaBlob = await resp.blob();
            }
          }
        }

        if (mediaBlob) {
          const uploaded = await uploadPublicMedia(mediaBlob, "stories", result.type === "video" ? "story.mp4" : "story.png");
          mediaUrl = uploaded.url;
          previewUrl = uploaded.previewUrl;
        }
      }

      // Show lock settings dialog instead of prompt()
      setStoryLockCredits(0);
      setStoryLockXrge("");
      setStoryLockDialog({
        mediaUrl,
        previewUrl,
        mediaType: result.type,
        caption: result.revised_prompt || "",
        prompt: result.revised_prompt || "",
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to post story");
      setStoryPostingId(null);
    }
  }, []);

  const handleStoryLockConfirm = useCallback(async () => {
    if (!storyLockDialog) return;
    try {
      const token = localStorage.getItem("auth-token");
      const lockCost = Math.max(0, Math.min(storyLockCredits, 50));
      const xrgeAmount = parseFloat(storyLockXrge) > 0 ? storyLockXrge : undefined;

      const storyRes = await fetch(apiUrl("/stories"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          mediaUrl: storyLockDialog.mediaUrl,
          previewUrl: storyLockDialog.previewUrl,
          mediaType: storyLockDialog.mediaType,
          caption: storyLockDialog.caption,
          prompt: storyLockDialog.prompt,
          lockCost,
          lockXrgeAmount: xrgeAmount,
          isMature: storyMature,
        }),
      });
      if (!storyRes.ok) {
        const errBody = await storyRes.json().catch(() => null);
        const code = errBody?.code;
        const serverMsg = errBody?.error;
        if (storyRes.status === 401) {
          throw new Error("Please sign in to post a story.");
        }
        if (code === "PURCHASE_REQUIRED" || storyRes.status === 402) {
          throw new Error(
            serverMsg ||
              "Posting to stories requires a credit purchase. Buy any credit pack, subscription, or XRGE to unlock posting."
          );
        }
        if (code === "VERIFICATION_REQUIRED") {
          throw new Error(
            serverMsg ||
              "Identity verification is required to set prices on stories. Verify your account to continue."
          );
        }
        if (storyRes.status === 403) {
          throw new Error(serverMsg || "You can't post a story right now.");
        }
        throw new Error(serverMsg || `Failed to post story (${storyRes.status})`);
      }

      const parts: string[] = [];
      if (lockCost > 0) parts.push(`${lockCost} credits`);
      if (xrgeAmount) parts.push(`${xrgeAmount} XRGE`);
      toast.success(parts.length > 0
        ? `Story posted! Locked for ${parts.join(" + ")}.`
        : "Story posted! It'll be visible for 24 hours.");
      window.dispatchEvent(new Event("story-posted"));
    } catch (err: any) {
      toast.error(err.message || "Failed to post story");
    } finally {
      setStoryLockDialog(null);
      setStoryPostingId(null);
    }
  }, [storyLockDialog, storyLockCredits, storyLockXrge, storyMature]);

  const hasFolders = folders.length > 0 || !!onCreateFolder;

  if (filteredResults.length === 0 && !isLoading) {
    return (
      <div className="space-y-2">
        {/* Folder bar even when empty */}
        {hasFolders && onSelectFilter && onCreateFolder && (
          <FolderBar
            folders={folders}
            selectedFilter={selectedFilter}
            onSelectFilter={onSelectFilter}
            onCreateFolder={onCreateFolder}
            onRenameFolder={onRenameFolder}
            onDeleteFolder={onDeleteFolder}
            onToggleFolderHidden={onToggleFolderHidden}
            resultCounts={resultCounts}
            unlockedFolders={unlockedFolders}
            onRequestUnlock={handleRequestUnlock}
            onSetPin={handleSetPin}
            onRemovePin={handleRemovePin}
            onLockFolder={handleLockFolder}
          />
        )}
        <div className="border border-dashed border-border rounded p-12 text-center">
          <div className="font-mono-share text-sm text-muted-foreground tracking-wider mb-2">
            {selectedFilter === "none" ? "Choose a folder" : "Nothing here yet"}
          </div>
          <div className="font-mono-share text-xs text-muted-foreground/60">
            {selectedFilter === "none"
              ? "Pick a folder above to see what's in it."
              : selectedFilter !== "all" && results.length > 0
                ? "(no results in this folder)"
                : "Your images and videos will appear here."
            }
          </div>
        </div>

        {/* PIN Dialog (empty state) */}
        {pinDialog && (
          <PinDialog
            mode={pinDialog.mode}
            folderName={pinDialog.folderName}
            onSubmit={handlePinSubmit}
            onCancel={() => setPinDialog(null)}
          />
        )}
      </div>
    );
  }

  const currentResult = filteredResults[clampedIndex];

  const ImageActions = ({ result, size = "sm" }: { result: GrokResult; size?: "sm" | "icon" }) => {
    if (result.type !== "image") return null;
    const iconSize = size === "icon" ? "w-4 h-4" : "w-3 h-3";
    return (
      <>
        {onEditImage && (
          <Button
            size={size}
            variant="ghost"
            className="text-primary hover:bg-primary/20 text-xs gap-1"
            onClick={(e) => { e.stopPropagation(); onEditImage(result.url); }}
            title="Edit this image"
          >
            <Pencil className={iconSize} />
            {size === "sm" && <span>Edit</span>}
          </Button>
        )}
        {onAnimateImage && (
          <Button
            size={size}
            variant="ghost"
            className="text-secondary hover:bg-secondary/20 text-xs gap-1"
            onClick={(e) => { e.stopPropagation(); onAnimateImage(result.url); }}
            title="Animate this image"
          >
            <Film className={iconSize} />
            {size === "sm" && <span>Animate</span>}
          </Button>
        )}
      </>
    );
  };

  /** Prompt display with copy button */
  const PromptDisplay = ({ result, className = "" }: { result: GrokResult; className?: string }) => {
    if (!result.revised_prompt) return null;
    const isCopied = copiedId === result.id;
    return (
      <div className={className}>
        <div className="flex items-center gap-1.5 mb-1">
          <div className="font-orbitron text-tiny text-muted-foreground/60 tracking-wider">
            Prompt
          </div>
          <button
            onClick={() => handleCopyPrompt(result.id, result.revised_prompt!)}
            className="p-0.5 rounded hover:bg-primary/10 transition-colors"
            title="Copy prompt"
          >
            {isCopied ? (
              <Check className="w-3 h-3 text-primary" />
            ) : (
              <Copy className="w-3 h-3 text-muted-foreground/60 hover:text-primary" />
            )}
          </button>
          <button
            onClick={() => handleSharePrompt(result)}
            className="p-0.5 rounded hover:bg-secondary/10 transition-colors"
            title="Share to prompt board"
          >
            <Lightbulb className="w-3 h-3 text-muted-foreground/60 hover:text-secondary" />
          </button>
        </div>
        <p className="font-rajdhani text-xs text-foreground/70 leading-relaxed line-clamp-3">
          {result.revised_prompt}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Folder bar — sticky immediately below terminal top bar */}
      {hasFolders && onSelectFilter && onCreateFolder && (
        <div
          id="library-folder-bar"
          className="sticky z-30 bg-card -mx-4 px-4 pt-1.5 pb-1 border-b border-border/40 sm:bg-card/90 sm:backdrop-blur-md"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 28px)' }}
        >
          <FolderBar
            folders={folders}
            selectedFilter={selectedFilter}
            onSelectFilter={onSelectFilter}
            onCreateFolder={onCreateFolder}
            onRenameFolder={onRenameFolder}
            onDeleteFolder={onDeleteFolder}
            onToggleFolderHidden={onToggleFolderHidden}
            resultCounts={resultCounts}
            unlockedFolders={unlockedFolders}
            onRequestUnlock={handleRequestUnlock}
            onSetPin={handleSetPin}
            onRemovePin={handleRemovePin}
            onLockFolder={handleLockFolder}
          />
        </div>
      )}

      {/* Search + type filter — sticky below folder bar.
          Folder bar = terminal(28px) + pt-1.5(6px) + button(~36px) + pb-1(4px) + border(1px) = ~47px */}
      {onSearchChange && onTypeFilterChange && (
        <div
          className="sticky z-20 bg-card -mx-4 px-4 py-2 border-b border-border/40 sm:bg-card/95 sm:backdrop-blur-md"
          style={{ top: `calc(env(safe-area-inset-top, 0px) + 28px + ${hasFolders ? "47px" : "0px"})` }}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground/60" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="search prompts..."
                className="w-full pl-8 pr-8 py-1.5 bg-card/60 border border-border/50 rounded text-sm font-mono-share text-foreground/80 placeholder:text-muted-foreground/60 outline-none focus:border-primary/50 transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/60 hover:text-primary transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center border border-border/50 rounded overflow-hidden">
              {(["all", "image", "video"] as const).map(t => (
                <button
                  key={t}
                  onClick={() => onTypeFilterChange(t)}
                  className={`px-2.5 py-1.5 text-tiny font-mono-share tracking-wider transition-colors ${
                    typeFilter === t
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground/70 hover:text-muted-foreground hover:bg-muted/20"
                  }`}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-y-2">
        <div className="font-orbitron text-xs tracking-wider text-muted-foreground">
          OUTPUT [{filteredResults.length}]
        </div>
        {filteredResults.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              disabled={zipExporting}
              onClick={async () => {
                // DOWNLOAD ALL = everything except trash, regardless of current folder filter
                const toExport = results.filter((r) => r.folderId !== "__trash");
                setZipExporting(true);
                setZipProgress({ completed: 0, total: toExport.length });
                try {
                  const folderMap: Record<string, string> = {};
                  for (const f of folders) folderMap[f.id] = f.name;
                  const { included, skipped } = await exportLibraryAsZip(toExport, folderMap, (c, t) =>
                    setZipProgress({ completed: c, total: t })
                  );
                  if (skipped > 0) {
                    toast.warning(`ZIP saved — ${included} file${included !== 1 ? "s" : ""} included, ${skipped} skipped (expired links).`);
                  } else {
                    toast.success(`ZIP saved — ${included} file${included !== 1 ? "s" : ""} exported.`);
                  }
                } catch {
                  toast.error("ZIP export failed.");
                } finally {
                  setZipExporting(false);
                }
              }}
              className="text-primary hover:text-primary/80 font-mono-share text-tiny sm:text-xs h-7 px-2 sm:px-3"
            >
              {zipExporting ? (
                <>
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  {zipProgress.total > 0 ? `${Math.round((zipProgress.completed / zipProgress.total) * 100)}%` : "ZIP"}
                </>
              ) : (
                <>
                  <Download className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">DOWNLOAD ALL ({results.filter((r) => r.folderId !== "__trash").length})</span>
                </>
              )}
            </Button>
            {selectedFilter !== "all" && (
              <Button
                variant="ghost"
                size="sm"
                disabled={zipExporting}
                onClick={async () => {
                  setZipExporting(true);
                  setZipProgress({ completed: 0, total: filteredResults.length });
                  try {
                    const folderMap: Record<string, string> = {};
                    for (const f of folders) folderMap[f.id] = f.name;
                    const { included, skipped } = await exportLibraryAsZip(filteredResults, folderMap, (c, t) =>
                      setZipProgress({ completed: c, total: t })
                    );
                    if (skipped > 0) {
                      toast.warning(`ZIP saved — ${included} file${included !== 1 ? "s" : ""} included, ${skipped} skipped (expired links).`);
                    } else {
                      toast.success(`ZIP saved — ${included} file${included !== 1 ? "s" : ""} exported.`);
                    }
                  } catch {
                    toast.error("ZIP export failed.");
                  } finally {
                    setZipExporting(false);
                  }
                }}
                className="text-primary/60 hover:text-primary/80 font-mono-share text-tiny sm:text-xs h-7 px-2 sm:px-3"
              >
                <Archive className="w-3 h-3 sm:mr-1" />
                <span className="hidden sm:inline">Export</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { if (selectMode) exitSelectMode(); else setSelectMode(true); }}
              className={`font-mono-share text-tiny sm:text-xs h-7 px-2 sm:px-3 ${selectMode ? "text-primary" : "text-primary/60 hover:text-primary/80"}`}
            >
              <ListChecks className="w-3 h-3 sm:mr-1" />
              <span className="hidden sm:inline">{selectMode ? "Cancel" : "Select"}</span>
            </Button>
            {isTrashView && onEmptyTrash && (resultCounts.__trash ?? 0) > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPurgeConfirmOpen(true)}
                className="text-destructive hover:text-destructive/80 font-mono-share text-tiny sm:text-xs h-7 px-2 sm:px-3"
              >
                <Trash2 className="w-3 h-3 sm:mr-1" />
                <span className="hidden sm:inline">Empty trash</span>
              </Button>
            )}
            {!isTrashView && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPurgeConfirmOpen(true)}
                className="text-destructive hover:text-destructive/80 font-mono-share text-tiny sm:text-xs h-7 px-2 sm:px-3"
              >
                <Trash2 className="w-3 h-3 sm:mr-1" />
                <span className="hidden sm:inline">Delete all</span>
              </Button>
            )}
          </div>
        )}

        {/* Purge / Empty Trash confirmation dialog */}
        <AlertDialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
          <AlertDialogContent className="bg-card border-destructive/40 sm:max-w-md shadow-glow-ambient">
            <AlertDialogHeader>
              <AlertDialogTitle className="font-orbitron text-sm tracking-wider text-destructive flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                {isTrashView ? "Empty trash" : "Delete all of these?"}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="font-mono-share text-xs text-muted-foreground space-y-3">
                  <p className="text-destructive font-semibold text-xs">
                    ⚠ WARNING: This action is IRREVERSIBLE
                  </p>
                  {isTrashView ? (
                    <p>
                      Permanently delete{" "}
                      <span className="text-foreground font-bold">{resultCounts.__trash ?? 0} item{(resultCounts.__trash ?? 0) !== 1 ? "s" : ""}</span>{" "}
                      from trash. They cannot be recovered.
                    </p>
                  ) : (
                    <>
                      <p>
                        You are about to permanently delete{" "}
                        <span className="text-foreground font-bold">{results.length} generation{results.length !== 1 ? "s" : ""}</span>{" "}
                        from your library. All images and videos will be erased from local storage.
                      </p>
                      <p className="text-primary/90">
                        TIP: Use <span className="font-semibold">Download all</span> to back up your library before purging.
                      </p>
                    </>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="font-orbitron text-tiny">Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="font-orbitron text-tiny bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  setPurgeConfirmOpen(false);
                  if (isTrashView && onEmptyTrash) onEmptyTrash();
                  else onClear();
                }}
              >
                {isTrashView ? "Empty trash" : "Delete everything"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Single-item delete confirmation */}
        <AlertDialog open={!!deleteConfirmId} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null); }}>
          <AlertDialogContent className="bg-card border-destructive/40 sm:max-w-sm shadow-glow-ambient">
            <AlertDialogHeader>
              <AlertDialogTitle className="font-orbitron text-sm tracking-wider text-destructive flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                {isTrashView ? "Delete forever" : "Delete this?"}
              </AlertDialogTitle>
              <AlertDialogDescription className="font-mono-share text-xs text-muted-foreground">
                {isTrashView
                  ? "This will permanently delete this item. It cannot be recovered."
                  : "This item will be moved to trash. You can restore it later from the Trash tab."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="font-orbitron text-tiny">Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="font-orbitron text-tiny bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={executeDelete}
              >
                {isTrashView ? "Delete forever" : "Move to trash"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {/* Share CTA — shown after generation */}
      <ShareCTA
        visible={showShareCTA}
        onDismiss={() => setShareCTADismissed(true)}
        latestResult={results[0] ?? null}
        onShareResult={handleShare}
        sharingId={sharingId}
        lastShareUrl={lastShareUrl}
      />

      {/* Loading state — CSS-only, zero WebGL */}
      {isLoading && (
        <div className={`border rounded p-1 ${loadingPhase ? "border-accent/40" : "border-primary/30"}`}>
          <div className="loader-scanlines bg-muted rounded flex flex-col items-center justify-center gap-4 py-10 sm:py-14 relative overflow-hidden">

            {/* Scanline sweep — single element, compositor-only */}
            <div className="loader-scanline absolute inset-x-0 top-0 h-[2px] pointer-events-none" style={{ background: loadingPhase ? "hsl(var(--accent)/0.7)" : "hsl(var(--primary)/0.7)" }} />

            {/* Ring + label */}
            <div className="relative flex items-center justify-center w-20 h-20">
              {/* Outer ring */}
              <svg className="absolute inset-0 w-full h-full loader-ring-spin" viewBox="0 0 80 80" fill="none">
                <circle cx="40" cy="40" r="36" stroke={loadingPhase ? "hsl(270 100% 65% / 0.15)" : "hsl(180 100% 50% / 0.15)"} strokeWidth="2" />
                <circle
                  cx="40" cy="40" r="36"
                  stroke={loadingPhase ? "hsl(270 100% 65%)" : "hsl(180 100% 50%)"}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray="60 166"
                  style={{ filter: `drop-shadow(0 0 4px ${loadingPhase ? "hsl(270 100% 65% / 0.8)" : "hsl(180 100% 50% / 0.8)"})` }}
                />
              </svg>
              {/* Inner counter-ring */}
              <svg className="absolute inset-2 w-[calc(100%-16px)] h-[calc(100%-16px)] loader-ring-counter" viewBox="0 0 48 48" fill="none">
                <circle
                  cx="24" cy="24" r="20"
                  stroke={loadingPhase ? "hsl(300 100% 60% / 0.5)" : "hsl(180 100% 50% / 0.35)"}
                  strokeWidth="1"
                  strokeLinecap="round"
                  strokeDasharray="20 106"
                />
              </svg>
              {/* Center dot */}
              <div className="w-2 h-2 rounded-full loader-dot-pulse" style={{ background: loadingPhase ? "hsl(var(--accent))" : "hsl(var(--primary))" }} />
            </div>

            {/* Status label */}
            <div className="flex items-center gap-2">
              <span className={`font-orbitron text-tiny tracking-widest ${loadingPhase ? "text-accent" : "text-primary"}`}>
                {loadingPhase?.includes("start frame") ? "PHASE 1" : loadingPhase?.includes("video") || loadingPhase?.includes("Rendering") ? "Rendering" : "Generating"}
              </span>
            </div>

            {/* Phase / elapsed */}
            <div className="flex flex-col items-center gap-1.5 text-center px-4">
              <div className={`font-mono-share text-tiny ${loadingPhase ? "text-accent/80" : "text-primary/70"}`}>
                {loadingPhase || "Working on it…"}
              </div>
              {elapsedSeconds > 0 && (
                <div className={`font-mono-share text-base font-bold tabular-nums ${loadingPhase ? "text-accent" : "text-primary"}`}>
                  {Math.floor(elapsedSeconds / 60).toString().padStart(2, "0")}:{(elapsedSeconds % 60).toString().padStart(2, "0")}
                </div>
              )}
            </div>

            {/* Hint */}
            <div className="font-mono-share text-tiny text-muted-foreground/60">
              {elapsedSeconds > 120 ? "Complex renders can take 3–5 min" : elapsedSeconds > 30 ? "GPU is working hard..." : "Please wait"}
            </div>
          </div>
        </div>
      )}

      {/* Mobile layout toggle — single (swipe) vs grid (scan) */}
      {filteredResults.length > 0 && (
        <div className="sm:hidden flex items-center justify-between gap-2 pb-2">
          <span className="font-mono-share text-tiny text-muted-foreground/60">
            {filteredResults.length} item{filteredResults.length === 1 ? "" : "s"}
          </span>
          <div className="flex items-center rounded border border-border/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileViewPersisted("single")}
              aria-pressed={mobileView === "single"}
              title="One at a time"
              className={`flex items-center gap-1 px-2.5 py-1 font-orbitron text-tiny tracking-widest transition-colors ${
                mobileView === "single"
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-primary"
              }`}
            >
              <Square className="w-3 h-3" /> One
            </button>
            <button
              type="button"
              onClick={() => setMobileViewPersisted("grid")}
              aria-pressed={mobileView === "grid"}
              title="Grid view"
              className={`flex items-center gap-1 px-2.5 py-1 font-orbitron text-tiny tracking-widest border-l border-border/60 transition-colors ${
                mobileView === "grid"
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-primary"
              }`}
            >
              <LayoutGrid className="w-3 h-3" /> Grid
            </button>
          </div>
        </div>
      )}

      {/* Mobile grid — tap a tile to jump into single view at that item
          (or to toggle selection while select mode is active). */}
      {!isSmUp && filteredResults.length > 0 && mobileView === "grid" && (
        <div className="sm:hidden grid grid-cols-2 gap-2">
          {visibleResults.map((result, idx) => (
            <button
              type="button"
              key={result.id}
              onClick={() => {
                if (selectMode) { toggleSelect(result.id); return; }
                setMobileIndex(idx);
                setMobileViewPersisted("single");
              }}
              className={`relative aspect-square border rounded overflow-hidden bg-black/40 transition-colors ${
                selectMode && selectedIds.has(result.id)
                  ? "border-primary ring-1 ring-primary/40"
                  : "border-border"
              }`}
              style={OFFSCREEN_TILE}
            >
              {result.type === "image" ? (
                <ThumbImage
                  id={result.id}
                  url={result.url}
                  alt={result.revised_prompt || "Generated image"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {/* preload="metadata" so the poster frame renders without
                      pulling the whole clip for every tile. The #t=0.1 fragment
                      is what actually makes a frame paint: metadata alone
                      leaves some browsers (iOS Safari in particular) showing a
                      black rectangle until playback starts. Local blob: URLs
                      decode instantly; this is for the URL-only entries that
                      still stream from R2. */}
                  {(() => {
                    /* The server already made a thumbnail for this clip; use it.
                       One ~20KB webp beats streaming video headers for every
                       tile on the page, and it is the only thing that reliably
                       paints on iOS Safari. Falls back to the old frame-0.1
                       trick for local blob: videos and anything without a
                       companion still. */
                    const poster = result.previewUrl || videoPosterUrl(result.url);
                    return poster ? (
                      <img
                        src={poster}
                        alt=""
                        className="w-full h-full object-cover"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          // No companion after all — let the video paint itself.
                          const img = e.currentTarget;
                          const fallback = document.createElement("video");
                          fallback.src = `${result.url}${result.url.includes("#") ? "" : "#t=0.1"}`;
                          fallback.className = img.className;
                          fallback.muted = true;
                          fallback.playsInline = true;
                          fallback.preload = "metadata";
                          img.replaceWith(fallback);
                        }}
                      />
                    ) : (
                      <video
                        src={`${result.url}${result.url.includes("#") ? "" : "#t=0.1"}`}
                        className="w-full h-full object-cover"
                        muted
                        playsInline
                        // @ts-ignore - iOS Safari attribute
                        webkit-playsinline="true"
                        preload="metadata"
                      />
                    );
                  })()}
                  <span className="absolute bottom-1 right-1 p-0.5 rounded bg-background/70 text-primary">
                    <Film className="w-3 h-3" />
                  </span>
                </>
              )}
              {selectMode && selectedIds.has(result.id) && (
                <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-primary text-background flex items-center justify-center text-tiny font-bold">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Mobile swipeable carousel */}
      {!isSmUp && filteredResults.length > 0 && mobileView === "single" && (
        <div className="sm:hidden">
          <div
            className="relative border border-border rounded overflow-hidden bg-card"
            {...swipeHandlers}
          >
            {currentResult?.type === "image" ? (
              <img
                src={currentResult.url}
                alt={currentResult.revised_prompt || "Generated image"}
                className="w-full object-contain bg-black/40"
                style={{ maxHeight: "70vh" }}
                loading="lazy"
                decoding="async"
              />
            ) : currentResult ? (
              <video
                src={currentResult.url}
                poster={currentResult.previewUrl || videoPosterUrl(currentResult.url)}
                className="w-full object-contain bg-black/40"
                style={{ maxHeight: "70vh" }}
                controls
                loop={loopVideos}
                muted={expandedMuted}
                playsInline
                // @ts-ignore
                webkit-playsinline="true"
                preload="metadata"
              />
            ) : null}

            {/* Nav arrows */}
            {filteredResults.length > 1 && (
              <>
                <button
                  onClick={() => clampedIndex > 0 && setMobileIndex(clampedIndex - 1)}
                  disabled={clampedIndex === 0}
                  className="absolute left-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-background/70 text-foreground disabled:opacity-20 transition-opacity"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => clampedIndex < filteredResults.length - 1 && setMobileIndex(clampedIndex + 1)}
                  disabled={clampedIndex === filteredResults.length - 1}
                  className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-background/70 text-foreground disabled:opacity-20 transition-opacity"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}

            {/* Type badge */}
            <div className="absolute top-2 left-2 font-mono-share text-tiny bg-background/80 text-primary px-1.5 py-0.5 rounded">
              {(currentResult?.type ?? "unknown").toUpperCase()}
            </div>

            {/* Sound toggle (videos only) — Stories-style; starts muted, tap to hear audio */}
            {currentResult?.type !== "image" && (
              <button
                type="button"
                onClick={() => setExpandedMuted((m) => !m)}
                className="absolute top-2 right-2 z-10 rounded-full bg-black/60 p-1.5 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/80"
                title={expandedMuted ? "Unmute" : "Mute"}
                aria-label={expandedMuted ? "Unmute" : "Mute"}
              >
                {expandedMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
            {currentResult?.type !== "image" && (
              <button
                type="button"
                onClick={toggleLoopVideos}
                aria-pressed={loopVideos}
                className={`absolute top-2 right-11 z-10 rounded-full bg-black/60 p-1.5 backdrop-blur-sm transition-colors hover:bg-black/80 ${loopVideos ? "text-primary" : "text-white/50"}`}
                title={loopVideos ? "Loop on" : "Loop off"}
                aria-label={loopVideos ? "Turn loop off" : "Turn loop on"}
              >
                <Repeat className="w-4 h-4" />
              </button>
            )}

            {/* Counter badge — drops below the sound toggle for videos so they don't overlap */}
            {filteredResults.length > 1 && (
              <div className={`absolute right-2 font-mono-share text-tiny bg-background/80 text-muted-foreground px-1.5 py-0.5 rounded ${currentResult?.type !== "image" ? "top-11" : "top-2"}`}>
                {clampedIndex + 1}/{filteredResults.length}
              </div>
            )}
          </div>

          {/* Revised prompt */}
          {currentResult && (
            <PromptDisplay result={currentResult} className="p-2.5 border border-t-0 border-border/50 rounded-b" />
          )}

          {/* Mobile action bar — two rows to prevent overflow */}
          <div className="border border-t-0 border-border/30 rounded-b">
            {/* Row 1: View / Edit / Animate */}
            <div className="flex items-center gap-1 px-2 py-1.5 border-b border-border/20">
              <Button
                size="sm"
                variant="ghost"
                className="text-primary text-xs gap-1 h-8 px-2.5 flex-1"
                onClick={() => currentResult && setExpandedId(currentResult.id)}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                View
              </Button>
              {currentResult?.type === "image" && onEditImage && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-primary text-xs gap-1 h-8 px-2.5 flex-1"
                  onClick={(e) => { e.stopPropagation(); onEditImage(currentResult.url); }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </Button>
              )}
              {currentResult?.type === "image" && onAnimateImage && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-secondary text-xs gap-1 h-8 px-2.5 flex-1"
                  onClick={(e) => { e.stopPropagation(); onAnimateImage(currentResult.url); }}
                >
                  <Film className="w-3.5 h-3.5" />
                  Animate
                </Button>
              )}
              {currentResult?.jobId && onRedo && canRedo?.(currentResult.jobId) && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-purple-300 text-xs gap-1 h-8 px-2.5 flex-1"
                  title="Run this job again with the same settings"
                  onClick={(e) => { e.stopPropagation(); onRedo(currentResult.jobId!); }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Redo
                </Button>
              )}
            </div>
            {/* Row 2: utility actions */}
            <div className="flex items-center justify-around px-1 py-1">
              {/* Move to folder */}
              {onMoveToFolder && currentResult && (
                <div className="relative">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-primary h-9 w-9"
                    onClick={() => setMoveMenuId(moveMenuId === currentResult.id ? null : currentResult.id)}
                    title="Move to folder"
                  >
                    <FolderInput className="w-4 h-4" />
                  </Button>
                  {moveMenuId === currentResult.id && (
                    <MoveToFolderMenu
                      folders={folders}
                      currentFolderId={currentResult.folderId}
                      onMove={(fid) => handleMove(currentResult.id, fid)}
                      onClose={() => setMoveMenuId(null)}
                    />
                  )}
                </div>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="text-cyan-400 h-9 w-9"
                onClick={() => currentResult && handleShare(currentResult)}
                disabled={!!currentResult && sharingId === currentResult.id}
                title="Share link"
              >
                {currentResult && sharingId === currentResult.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              </Button>
              {/* Studio has no stories or feed to post to. */}
              {!isStudio && (<>
              <Button
                size="icon"
                variant="ghost"
                className="text-accent h-9 w-9"
                onClick={() => currentResult && handlePostStory(currentResult)}
                disabled={!!currentResult && storyPostingId === currentResult.id}
                title="Post as Story"
              >
                {currentResult && storyPostingId === currentResult.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CirclePlus className="w-4 h-4" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-secondary h-9 w-9"
                onClick={() => currentResult && handlePostToFeed(currentResult)}
                disabled={!!currentResult && feedPostingId === currentResult.id}
                title="Post to Feed"
              >
                {currentResult && feedPostingId === currentResult.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
              </>)}
              <Button
                size="icon"
                variant="ghost"
                className="text-primary h-9 w-9"
                onClick={() => currentResult && downloadMedia(currentResult.url, currentResult.type)}
                title="Download / Save"
              >
                <Download className="w-4 h-4" />
              </Button>
              <Button size="icon" variant="ghost" className="text-primary h-9 w-9" asChild>
                <a href={currentResult?.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="w-4 h-4" />
                </a>
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-destructive hover:bg-destructive/20 h-9 w-9"
                onClick={() => currentResult && confirmDelete(currentResult.id)}
                title="Delete this item"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Dot indicators */}
          {filteredResults.length > 1 && filteredResults.length <= 12 && (
            <div className="flex justify-center gap-1.5 pt-2">
              {filteredResults.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setMobileIndex(i)}
                  className={`w-1.5 h-1.5 rounded-full transition-all ${i === clampedIndex
                    ? "bg-primary w-4"
                    : "bg-muted-foreground/30 hover:bg-muted-foreground/50"
                    }`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop grid */}
      {isSmUp && (
      <div className="hidden sm:grid sm:grid-cols-2 md:grid-cols-3 gap-3">
        {visibleResults.map((result, idx) => (
          <div
            key={result.id}
            className={`group relative border rounded overflow-hidden bg-card transition-colors ${
              selectMode && selectedIds.has(result.id)
                ? "border-primary ring-1 ring-primary/40"
                : "border-border hover:border-primary/50"
            }`}
            onClick={selectMode ? () => toggleSelect(result.id) : undefined}
            style={moveMenuId === result.id ? undefined : OFFSCREEN_TILE}
          >
            {result.type === "image" ? (
              <ThumbImage
                id={result.id}
                url={result.url}
                alt={result.revised_prompt || "Generated image"}
                className="w-full object-contain bg-black/40"
                style={{ minHeight: "200px", maxHeight: "400px" }}
              />
            ) : (
              <LazyTileVideo
                url={result.url}
                poster={result.previewUrl || videoPosterUrl(result.url)}
                controls={!selectMode}
                loop={loopVideos}
              />
            )}

            {/* Select mode checkbox */}
            {selectMode && (
              <div className="absolute top-2 left-2 z-10">
                {selectedIds.has(result.id) ? (
                  <CheckSquare className="w-5 h-5 text-primary drop-shadow-md" />
                ) : (
                  <Square className="w-5 h-5 text-muted-foreground/60 drop-shadow-md" />
                )}
              </div>
            )}

            {/* Overlay — desktop hover (stays visible when move menu is open) */}
            <div className={`absolute inset-0 bg-background/80 transition-opacity flex items-center justify-center gap-2 ${
              selectMode ? "opacity-0 pointer-events-none" : (moveMenuId === result.id ? "opacity-100" : "opacity-0 group-hover:opacity-100")
              }`}>
              <Button
                size="icon"
                variant="ghost"
                className="text-primary hover:bg-primary/20"
                onClick={() => setExpandedId(result.id)}
              >
                <Maximize2 className="w-4 h-4" />
              </Button>
              <ImageActions result={result} size="icon" />
              {/* Move to folder button */}
              {onMoveToFolder && (
                <div className="relative">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-primary hover:bg-primary/20"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMoveMenuId(moveMenuId === result.id ? null : result.id);
                    }}
                    title="Move to folder"
                  >
                    <FolderInput className="w-4 h-4" />
                  </Button>
                  {moveMenuId === result.id && (
                    <MoveToFolderMenu
                      folders={folders}
                      currentFolderId={result.folderId}
                      onMove={(fid) => handleMove(result.id, fid)}
                      onClose={() => setMoveMenuId(null)}
                    />
                  )}
                </div>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="text-cyan-400 hover:bg-cyan-400/20"
                onClick={() => handleShare(result)}
                disabled={sharingId === result.id}
                title="Share link"
              >
                {sharingId === result.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
              </Button>
              {/* Studio has no stories or feed to post to. */}
              {!isStudio && (<>
              <Button
                size="icon"
                variant="ghost"
                className="text-accent hover:bg-accent/20"
                onClick={() => handlePostStory(result)}
                disabled={storyPostingId === result.id}
                title="Post as Story"
              >
                {storyPostingId === result.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CirclePlus className="w-4 h-4" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-secondary hover:bg-secondary/20"
                onClick={() => handlePostToFeed(result)}
                disabled={feedPostingId === result.id}
                title="Post to Feed"
              >
                {feedPostingId === result.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
              </>)}
              <Button
                size="icon"
                variant="ghost"
                className="text-primary hover:bg-primary/20"
                onClick={() => downloadMedia(result.url, result.type)}
                title="Download / Save"
              >
                <Download className="w-4 h-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-primary hover:bg-primary/20"
                asChild
              >
                <a href={result.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="w-4 h-4" />
                </a>
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-destructive hover:bg-destructive/20"
                onClick={() => confirmDelete(result.id)}
                title="Delete this item"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>

            {/* Type badge */}
            <div className={`absolute top-2 font-mono-share text-tiny bg-background/80 text-primary px-1.5 py-0.5 rounded ${selectMode ? "left-9" : "left-2"}`}>
              {(result.type ?? "unknown").toUpperCase()}
            </div>

            {/* Folder badge */}
            {result.folderId && (
              <div className="absolute top-2 right-2 font-mono-share text-tiny bg-background/80 text-secondary px-1.5 py-0.5 rounded flex items-center gap-1">
                <FolderOpen className="w-2.5 h-2.5" />
                {(folders.find((f) => f.id === result.folderId)?.name || "").toUpperCase()}
              </div>
            )}
          </div>
        ))}
      </div>
      )}

      {/* Scroll sentinel — mounts the next page of tiles as it nears the viewport */}
      {hasMoreResults && (isSmUp || mobileView === "grid") && (
        <div ref={loadMoreRef} className="flex items-center justify-center py-4 font-mono-share text-tiny text-muted-foreground/60">
          <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" />
          {visibleResults.length} / {filteredResults.length}
        </div>
      )}

      {/* Floating multi-select action bar */}
      {selectMode && selectedIds.size > 0 && (
        <div
          className="fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-card border border-primary/30 rounded-lg shadow-glow-live px-4 py-2.5 sm:bg-card/95 sm:backdrop-blur"
          style={{ bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))' }}
        >
          <span className="font-mono-share text-xs text-primary mr-1">{selectedIds.size} selected</span>

          {/* Select all / none */}
          <Button variant="ghost" size="sm" className="font-mono-share text-tiny"
            onClick={() => {
              if (selectedIds.size === filteredResults.length)
                setSelectedIds(new Set());
              else
                setSelectedIds(new Set(filteredResults.map((r) => r.id)));
            }}
          >
            {selectedIds.size === filteredResults.length ? "None" : "ALL"}
          </Button>

          {/* Trash-view: Restore + Delete Forever */}
          {isTrashView ? (
            <>
              <Button variant="outline" size="sm" className="font-mono-share text-tiny text-primary border-primary/30 gap-1"
                onClick={async () => {
                  if (!onBulkMoveToFolder) return;
                  const ids = Array.from(selectedIds);
                  await onBulkMoveToFolder(ids, null);
                  exitSelectMode();
                  toast.success(`${ids.length} item(s) restored`);
                }}
              >
                <RotateCcw className="w-3 h-3" /> Restore
              </Button>
              <Button variant="outline" size="sm" className="font-mono-share text-tiny text-destructive border-destructive/30 gap-1"
                onClick={async () => {
                  if (!onBulkDelete) return;
                  const ids = Array.from(selectedIds);
                  await onBulkDelete(ids);
                  exitSelectMode();
                  toast.success(`${ids.length} item(s) permanently deleted`);
                }}
              >
                <XCircle className="w-3 h-3" /> Delete forever
              </Button>
            </>
          ) : (
            <>
              {/* Move to folder dropdown */}
              {onBulkMoveToFolder && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="font-mono-share text-tiny text-primary border-primary/30 gap-1">
                      <FolderInput className="w-3 h-3" /> Move to…
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="min-w-[140px] bg-card border-border max-h-60 overflow-y-auto">
                    <DropdownMenuItem className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={async () => {
                      const ids = Array.from(selectedIds);
                      await onBulkMoveToFolder(ids, null);
                      exitSelectMode();
                      toast.success(`${ids.length} item(s) moved to UNFILED`);
                    }}>
                      Unfiled
                    </DropdownMenuItem>
                    {folders.filter((f) => !f.hidden).map((f) => (
                      <DropdownMenuItem key={f.id} className="text-tiny py-1.5 font-mono-share cursor-pointer" onSelect={async () => {
                        const ids = Array.from(selectedIds);
                        await onBulkMoveToFolder(ids, f.id);
                        exitSelectMode();
                        toast.success(`${ids.length} item(s) moved to ${(f.name ?? "").toUpperCase()}`);
                      }}>
                        <FolderOpen className="w-3 h-3 mr-1.5" /> {(f.name ?? "").toUpperCase()}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {/* Trash selected */}
              {onBulkMoveToFolder && (
                <Button variant="outline" size="sm" className="font-mono-share text-tiny text-destructive border-destructive/30 gap-1"
                  onClick={async () => {
                    const ids = Array.from(selectedIds);
                    await onBulkMoveToFolder(ids, "__trash");
                    exitSelectMode();
                    toast.success(`${ids.length} item(s) moved to trash`);
                  }}
                >
                  <Trash2 className="w-3 h-3" /> Trash
                </Button>
              )}
            </>
          )}

          <Button variant="ghost" size="sm" className="font-mono-share text-tiny text-muted-foreground" onClick={exitSelectMode}>
            Cancel
          </Button>
        </div>
      )}

      {/* PIN Dialog */}
      {pinDialog && (
        <PinDialog
          mode={pinDialog.mode}
          folderName={pinDialog.folderName}
          onSubmit={handlePinSubmit}
          onCancel={() => setPinDialog(null)}
        />
      )}

      {/* Expanded modal */}
      {expandedResult && (
        <div
          className="fixed inset-0 z-50 bg-background/95 flex items-center justify-center p-3 sm:p-6"
          onClick={() => setExpandedId(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] w-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              {/* Action buttons in expanded view */}
              <div className="flex gap-2 flex-wrap">
                {expandedResult.type === "image" && onEditImage && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-primary border-primary/30 hover:bg-primary/10 text-xs gap-1.5"
                    onClick={() => { onEditImage(expandedResult.url); setExpandedId(null); }}
                  >
                    <Pencil className="w-3 h-3" />
                    Edit Image
                  </Button>
                )}
                {expandedResult.type === "image" && onAnimateImage && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-secondary border-secondary/30 hover:bg-secondary/10 text-xs gap-1.5"
                    onClick={() => { onAnimateImage(expandedResult.url); setExpandedId(null); }}
                  >
                    <Film className="w-3 h-3" />
                    Animate
                  </Button>
                )}
                {/* Move to folder in expanded view */}
                {onMoveToFolder && (
                  <div className="relative">
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-primary border-primary/30 hover:bg-primary/10 text-xs gap-1.5"
                      onClick={() => setMoveMenuId(moveMenuId === expandedResult.id ? null : expandedResult.id)}
                    >
                      <FolderInput className="w-3 h-3" />
                      Move
                    </Button>
                    {moveMenuId === expandedResult.id && (
                      <MoveToFolderMenu
                        folders={folders}
                        currentFolderId={expandedResult.folderId}
                        onMove={(fid) => handleMove(expandedResult.id, fid)}
                        onClose={() => setMoveMenuId(null)}
                      />
                    )}
                  </div>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-cyan-400 border-cyan-400/30 hover:bg-cyan-400/10 text-xs gap-1.5"
                  onClick={() => handleShare(expandedResult)}
                  disabled={sharingId === expandedResult.id}
                >
                  {sharingId === expandedResult.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Link2 className="w-3 h-3" />}
                  Share
                </Button>
                {/* Studio has no stories or feed to post to. */}
                {!isStudio && (<>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-accent border-accent/30 hover:bg-accent/10 text-xs gap-1.5"
                  onClick={() => handlePostStory(expandedResult)}
                  disabled={storyPostingId === expandedResult.id}
                >
                  {storyPostingId === expandedResult.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CirclePlus className="w-3 h-3" />}
                  Story
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-secondary border-secondary/30 hover:bg-secondary/10 text-xs gap-1.5"
                  onClick={() => handlePostToFeed(expandedResult)}
                  disabled={feedPostingId === expandedResult.id}
                >
                  {feedPostingId === expandedResult.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                  Feed
                </Button>
                </>)}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-primary border-primary/30 hover:bg-primary/10 text-xs gap-1.5"
                  onClick={() => downloadMedia(expandedResult.url, expandedResult.type)}
                >
                  <Download className="w-3 h-3" />
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive border-destructive/30 hover:bg-destructive/10 text-xs gap-1.5"
                  onClick={() => confirmDelete(expandedResult.id)}
                >
                  <Trash2 className="w-3 h-3" />
                  Delete
                </Button>
              </div>
              <div className="flex-1" />
              <Button
                size="icon"
                variant="ghost"
                className="text-foreground hover:text-primary"
                onClick={() => setExpandedId(null)}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {expandedResult.type === "image" ? (
              <img
                src={expandedResult.url}
                alt={expandedResult.revised_prompt || "Generated image"}
                className="w-full h-auto max-h-[60vh] sm:max-h-[75vh] object-contain rounded border border-border"
              />
            ) : (
              <div className="relative">
                <video
                  src={expandedResult.url}
                  className="w-full max-h-[60vh] sm:max-h-[75vh] rounded border border-border"
                  controls
                  autoPlay
                  loop={loopVideos}
                  muted={expandedMuted}
                  playsInline
                  // @ts-ignore
                  webkit-playsinline="true"
                  poster={expandedResult.previewUrl || videoPosterUrl(expandedResult.url)}
                  preload="auto"
                />
                {/* Stories-style sound toggle — videos start muted; tap to hear audio (LTX/WAN). */}
                <button
                  type="button"
                  onClick={() => setExpandedMuted((m) => !m)}
                  className="absolute top-2 right-2 z-10 rounded-full bg-black/60 p-2 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/80"
                  title={expandedMuted ? "Unmute" : "Mute"}
                  aria-label={expandedMuted ? "Unmute" : "Mute"}
                >
                  {expandedMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={toggleLoopVideos}
                  aria-pressed={loopVideos}
                  className={`absolute top-2 right-12 z-10 rounded-full bg-black/60 p-2 backdrop-blur-sm transition-colors hover:bg-black/80 ${loopVideos ? "text-primary" : "text-white/50"}`}
                  title={loopVideos ? "Loop on" : "Loop off"}
                  aria-label={loopVideos ? "Turn loop off" : "Turn loop on"}
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>
            )}

            {expandedResult.revised_prompt && (
              <div className="mt-2 sm:mt-3 p-3 bg-card border border-border rounded overflow-y-auto max-h-[25vh]">
                <div className="flex items-center gap-1.5 mb-1">
                  <div className="font-orbitron text-tiny text-muted-foreground tracking-wider">
                    Revised prompt
                  </div>
                  <button
                    onClick={() => handleCopyPrompt(expandedResult.id, expandedResult.revised_prompt!)}
                    className="p-0.5 rounded hover:bg-primary/10 transition-colors"
                    title="Copy prompt"
                  >
                    {copiedId === expandedResult.id ? (
                      <Check className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-muted-foreground/60 hover:text-primary" />
                    )}
                  </button>
                  <button
                    onClick={() => handleSharePrompt(expandedResult)}
                    className="p-0.5 rounded hover:bg-secondary/10 transition-colors"
                    title="Share to prompt board"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-muted-foreground/60 hover:text-secondary" />
                  </button>
                </div>
                <p className="font-rajdhani text-sm text-foreground/80 leading-relaxed">
                  {expandedResult.revised_prompt}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Story Lock Settings Dialog */}
      <AlertDialog open={!!storyLockDialog} onOpenChange={(open) => { if (!open) { setStoryLockDialog(null); setStoryPostingId(null); } }}>
        <AlertDialogContent className="bg-card border-border max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-orbitron text-foreground">Story Lock Settings</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground text-sm">
              Set pricing to lock this story, or leave both at 0 for a free story.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
              <div>
                <label htmlFor="story-mature" className="text-sm font-medium text-foreground cursor-pointer">18+</label>
                <p className="text-xs text-muted-foreground">Only shown to members who turned on 18+.</p>
              </div>
              <Switch
                id="story-mature"
                checked={storyMature}
                onCheckedChange={setStoryMature}
              />
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground mb-1 block">Credit Lock (0–50)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={storyLockCredits}
                onChange={(e) => setStoryLockCredits(Math.max(0, Math.min(parseInt(e.target.value) || 0, 50)))}
                className="w-full bg-background border border-border rounded px-3 py-2 text-foreground text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="0"
              />
            </div>
            <div>
              <label className="text-xs font-mono text-muted-foreground mb-1 block">XRGE Lock Amount</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={storyLockXrge}
                onChange={(e) => setStoryLockXrge(e.target.value)}
                className="w-full bg-background border border-border rounded px-3 py-2 text-foreground text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="0.00"
              />
              <p className="text-tiny text-muted-foreground/60 mt-1">Buyers pay XRGE on-chain — you get 80% instantly to your bank.</p>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="font-mono text-sm">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleStoryLockConfirm} className="font-mono text-sm">
              Post Story
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PostToFeedDialog
        open={!!feedDialogResult}
        onOpenChange={(o) => { if (!o) setFeedDialogResult(null); }}
        defaultCaption={feedDialogResult?.revised_prompt || ""}
        posting={!!feedDialogResult && feedPostingId === feedDialogResult.id}
        onSubmit={submitPostToFeed}
      />
    </div>
  );
};

export default React.memo(ResultsGrid);
