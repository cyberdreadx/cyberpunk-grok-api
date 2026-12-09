/**
 * MaintenanceBanner — site-wide status strip, mounted above <Routes> in App.tsx.
 *
 * Shows while generation is paused because the GPU account is empty, and goes
 * away by itself once it is refilled. Nothing to switch on or off by hand: it
 * follows the `maintenance` flag on /api/runpod-status, which is true when the
 * balance is at zero or RunPod has just refused a job for lack of funds.
 * Expect it to clear within about two minutes of a top-up (60s server cache
 * plus the 60s poll).
 *
 * The copy says "maintenance" and nothing about billing, on purpose.
 *
 * Dismissal lasts for one outage. Closing it hides it until the flag clears;
 * the next outage shows it again. It is kept in memory rather than
 * localStorage so a stale dismissal can never hide a later outage.
 */
import { useEffect, useState } from "react";
import { Wrench, X } from "lucide-react";
import { useRunpodStatus } from "@/hooks/useRunpodStatus";

const MaintenanceBanner: React.FC = () => {
  const { maintenance } = useRunpodStatus();
  const [dismissed, setDismissed] = useState(false);

  // Outage over: forget the dismissal so the next one is announced.
  useEffect(() => {
    if (!maintenance) setDismissed(false);
  }, [maintenance]);

  if (!maintenance || dismissed) return null;

  return (
    <div
      role="status"
      /*
       * Seated below the app's top chrome, not fighting it for z-index.
       *
       * Three fixed things own the top of a phone screen: CyberLayout's
       * terminal bar (0 to safe+28, z-30), the nav button (safe+36 to safe+72,
       * z-40) and MobileCreditsPill (safe+36, top-right, z-55). A banner at
       * z-50 starting at y=0 puts the pill directly on top of the dismiss
       * button, with no way to close it on mobile.
       *
       * Padding rather than margin, and z-20 rather than z-50: the bar's top
       * region is empty space that the chrome paints over, so the nav and the
       * credits pill stay visible and tappable exactly where users expect them,
       * and the banner's own text and dismiss button start below all of it
       * where nothing can cover them.
       *
       * Desktop only has to clear the terminal bar — the pill is sm:hidden and
       * the nav button sits in the empty left gutter beside centred text.
       */
      className="relative z-20 flex items-center justify-center gap-2.5 px-4 pb-2
        pt-[calc(env(safe-area-inset-top,0px)+76px)]
        sm:pt-[calc(env(safe-area-inset-top,0px)+32px)]
        border-b border-amber-500/40 bg-amber-500/10 text-amber-100"
    >
      <Wrench className="h-4 w-4 shrink-0 animate-pulse text-amber-400" />

      <p className="text-center text-xs leading-tight sm:text-xs">
        <span className="font-orbitron tracking-widest uppercase text-amber-300">
          System under maintenance
        </span>
        <span className="mx-2 hidden text-amber-500/50 sm:inline">·</span>
        <span className="block sm:inline font-mono-share text-amber-100/80">
          Generation is paused for a moment and will be back to normal shortly.
          Your credits are safe — nothing is charged while we are down.
        </span>
      </p>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss status message"
        className="shrink-0 -m-1 rounded p-2.5 text-amber-200/80 transition-colors hover:bg-amber-500/20 hover:text-amber-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default MaintenanceBanner;
