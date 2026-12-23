/** What differs between a browser tab and the Home Screen app. */

/** True when opened from the Home Screen, without a browser bar. */
export function isInstalled(): boolean {
  if (typeof window === "undefined") return false;
  const iPhone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iPhone || window.matchMedia("(display-mode: standalone)").matches;
}

/**
 * Saves a file, and says whether it was. The iPhone Home Screen app has no
 * downloads, so there it opens the share sheet, with "Save to Files".
 */
export async function saveFile(fileName: string, text: string): Promise<boolean> {
  const file = new File([text], fileName, { type: "application/json" });
  if (isInstalled() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return false; // closed without saving
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers read it after the click
  return true;
}

/** Asks the browser not to clear what's saved when it needs space. It may say no, so backups still matter. */
export function keepStorage(): void {
  navigator.storage?.persist?.().catch(() => {});
}
