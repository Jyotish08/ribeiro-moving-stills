import * as Observability from "@openuidev/observability-cloud";

let initialized = false;

/**
 * Initialize browser-side OpenUI Reliability Monitoring when a client key (`pk-th-…`)
 * is configured. Never uses the server-side THESYS_API_KEY.
 */
export function initOpenUIObservability(): boolean {
  if (initialized) return true;
  const clientKey = import.meta.env.VITE_OPENUI_CLIENT_KEY as string | undefined;
  if (!clientKey || !clientKey.trim()) return false;

  Observability.init({
    apiKey: clientKey.trim(),
    capture: "minimal",
  });
  initialized = true;
  return true;
}

export function isOpenUIObservabilityEnabled(): boolean {
  return initialized;
}
