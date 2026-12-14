/**
 * LtxLaunchBanner — announces the LTX-2.3 video engine.
 *
 * Dismissable (persisted in localStorage). Optional onClick (jumps to the LTX
 * engine). The dismiss key carries a version: bump it when the banner starts
 * saying something materially new, or everyone who dismissed the previous
 * announcement never sees the next one. Bumped to v2 for native HD and 15s
 * clips — the copy had been advertising "2-7s" since June. Bumped to v3 for
 * the price cut from 7 to 4 cr/s (2026-12-14).
 */
import { useState } from "react";
import { Volume2, X } from "lucide-react";
import { isWeb3 } from "@/lib/edition";
import { costText } from "@/lib/web3";
import { CREDIT_COSTS } from "@/lib/api";

const DISMISS_KEY = "gltch-ltx-launch-dismissed-v3";

interface LtxLaunchBannerProps {
  onClick?: () => void;
}

export default function LtxLaunchBanner({ onClick }: LtxLaunchBannerProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
  });
  if (dismissed) return null;

  const dismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    try { localStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ }
    setDismissed(true);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full overflow-hidden rounded-lg border border-amber-400/50 bg-gradient-to-r from-amber-500/15 via-amber-400/10 to-amber-500/15 px-4 py-2.5 text-left animate-slide-up hover:border-amber-300/70 transition-colors"
    >
      <div className="relative flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/25 ring-2 ring-amber-400/50">
          <Volume2 className="h-4 w-4 text-amber-300" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-orbitron text-tiny sm:text-xs tracking-widest text-amber-200 font-bold">
              💸 PRICE DROP — LTX VIDEO
            </span>
            <span className="font-mono-share text-tiny sm:text-xs text-amber-100/90 truncate">
              Video with sound, now 43% cheaper
            </span>
          </div>
          <div className="mt-0.5 font-mono-share text-tiny sm:text-tiny text-amber-200/70">
            {isWeb3
              ? `Now ${costText(CREDIT_COSTS.comfyLtxPerSec, true)}/s`
              : `Now ${CREDIT_COSTS.comfyLtxPerSec} cr/s, was 7 · a 5s clip is ${CREDIT_COSTS.comfyLtxPerSec * 5} credits`} · native HD · synced audio · 2–15s
          </div>
        </div>

        <span className="hidden sm:inline-flex shrink-0 px-3 py-1.5 rounded-md bg-amber-500/30 border border-amber-400/50 font-orbitron text-tiny tracking-wider text-amber-100 group-hover:bg-amber-500/50">
          Try LTX
        </span>

        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="shrink-0 p-1 rounded text-amber-200/60 hover:text-amber-100 hover:bg-amber-500/20"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </button>
  );
}
