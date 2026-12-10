// ============================================================
// GOOGLE MAPS LOADER — shared by the cab booking page and the
// customer-care price panel.
//
// One script tag per tab: the loader is a singleton so the page and a
// modal opened over it can both ask for Places without racing each
// other (a second <script> tag would re-initialise `window.google`).
//
// Status values:
//   idle    = not yet checked
//   loading = script loading
//   ok      = script loaded AND a real Places call works
//   billing = script loaded but Google refused the call (billing/auth)
//   error   = script failed to load
// ============================================================
import { useEffect, useState } from "react";
import { settingsService, ApiIntegration } from "../../../services/settings.service";

export type MapsStatus = "idle" | "loading" | "ok" | "billing" | "error";

declare global {
  interface Window {
    google: any;
    _gmapsLoaded?: boolean;
    _gmapsCallbacks?: (() => void)[];
  }
}

export function loadGoogleMapsScript(apiKey: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.maps?.places) { resolve(); return; }
    if (window._gmapsLoaded === false) {
      (window._gmapsCallbacks ??= []).push(resolve);
      return;
    }
    window._gmapsLoaded = false;
    window._gmapsCallbacks = [resolve];
    (window as any).__gmapsReady = () => {
      window._gmapsLoaded = true;
      (window._gmapsCallbacks ?? []).forEach(cb => cb());
      window._gmapsCallbacks = [];
    };
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,geometry&callback=__gmapsReady`;
    script.async = true;
    script.defer = true;
    script.onerror = () => reject(new Error("script_load_failed"));
    document.head.appendChild(script);
  });
}

/** A one-word geocode: if billing is off, Google answers REQUEST_DENIED
 *  instead of OK, and the screen can say so instead of silently falling
 *  back to typed addresses. */
export function probeMapsApi(): Promise<"ok" | "billing"> {
  return new Promise(resolve => {
    if (!window.google?.maps?.Geocoder) { resolve("billing"); return; }
    const geocoder = new window.google.maps.Geocoder();
    geocoder.geocode({ address: "India" }, (_: any, status: string) => {
      resolve(status === "OK" || status === "ZERO_RESULTS" ? "ok" : "billing");
    });
  });
}

/**
 * Reads the Google Maps key from Settings → API Integrations and loads the
 * Places library. No key (or a failed load) leaves the caller in manual
 * mode — address fields still accept typed text.
 */
export function useGoogleMaps(): { apiKey: string; status: MapsStatus; ok: boolean } {
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState<MapsStatus>("idle");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const integrations: ApiIntegration[] = await (settingsService as any).getApiIntegrations();
        const maps = integrations.find(
          i => i.service_type === "GOOGLE_MAPS" && i.is_active && i.configuration?.api_key,
        );
        if (!maps?.configuration?.api_key || !alive) return;

        const key = String(maps.configuration.api_key).trim();
        setApiKey(key);
        setStatus("loading");
        try {
          await loadGoogleMapsScript(key);
          const probe = await probeMapsApi();
          if (alive) setStatus(probe);
        } catch {
          if (alive) setStatus("error");
        }
      } catch {
        // Integrations unreadable — stay in manual mode silently.
      }
    })();
    return () => { alive = false; };
  }, []);

  return { apiKey, status, ok: status === "ok" };
}
