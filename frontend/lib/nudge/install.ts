/** Installing on Android. Chrome says when it can, and only then can a button ask for it. */
import { useSyncExternalStore } from "react";

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

export type Install = "no" | "ready" | "done";

let waiting: InstallPrompt | null = null;
let state: Install = "no";
const listeners = new Set<() => void>();

function set(next: Install, prompt: InstallPrompt | null) {
  [state, waiting] = [next, prompt];
  listeners.forEach((changed) => changed());
}

export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

// Chrome can say so before anything is on screen, so this listens as soon as the file loads.
if (typeof window !== "undefined" && isAndroid()) {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // Nudge's own button instead of Chrome's banner
    set("ready", event as InstallPrompt);
  });
  window.addEventListener("appinstalled", () => set("done", null));
}

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};

export const useInstall = (): Install => useSyncExternalStore(subscribe, () => state, () => "no");

/** Opens Chrome's own install question. Each one works once. After a no, Chrome sends another when it's ready to ask again. */
export async function askToInstall(): Promise<void> {
  const prompt = waiting;
  if (!prompt) return;
  set("no", null);
  await prompt.prompt().catch(() => {});
}
