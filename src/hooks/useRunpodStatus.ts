import { useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";

/**
 * Shared poll of /api/runpod-status.
 *
 * The GPU light and the maintenance banner both read it, so the poll lives at
 * module level: one request a minute per tab however many components
 * subscribe, and it stops when nothing is mounted.
 */

export type GpuStatus = "green" | "yellow" | "red" | "unknown";

export interface RunpodStatus {
  status: GpuStatus;
  label: string;
  /** Generation is paused; show the site-wide banner. */
  maintenance?: boolean;
  // Admin only: the server sends these to ADMIN_EMAIL and nobody else.
  balanceUsd?: number;
  spendPerHr?: number;
  hoursLeft?: number | null;
}

const POLL_MS = 60_000;

let state: RunpodStatus = { status: "unknown", label: "GPU status unknown" };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function load() {
  try {
    const r = await apiFetch<RunpodStatus>("/runpod-status", { auth: true });
    if (r?.status) {
      state = r;
      listeners.forEach((l) => l());
    }
  } catch {
    // Keep the last known state: a network blip must not flip the light or
    // flash a maintenance banner.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    load();
    timer = setInterval(load, POLL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const getSnapshot = () => state;

export function useRunpodStatus(): RunpodStatus {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
