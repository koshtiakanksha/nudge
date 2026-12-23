/**
 * Browsers keep saved numbers separately for each web address, so a preview
 * looks empty next to the real site. This hands them from one to the other,
 * straight between two open tabs. A link would leave them in browser history.
 */
import { handOver, importBackup, type NudgeState } from "./state";

/** Where Nudge is really used. Every other address is a test copy. */
export const HOME = process.env.NEXT_PUBLIC_NUDGE_HOME ?? "https://nudge-three-eta.vercel.app";
const RECEIVE = "#receive";
const READY = "nudge:ready";
const WAIT_MS = 60_000;

const TEST_COPIES = [/^https:\/\/nudge-[a-z0-9-]+-koshtiakanksha1\.vercel\.app$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
export const isTestCopy = (origin: string) => origin !== HOME && TEST_COPIES.some((address) => address.test(origin));

/** Opens the real site and gives it the numbers once it's listening. False if the browser blocked the tab. */
export function sendHome(state: NudgeState): boolean {
  const home = window.open(`${HOME}/${RECEIVE}`);
  if (!home) return false;
  const give = (event: MessageEvent) => {
    if (event.source !== home || event.origin !== HOME || event.data !== READY) return;
    home.postMessage(handOver(state), HOME);
    window.removeEventListener("message", give);
  };
  window.addEventListener("message", give);
  window.setTimeout(() => window.removeEventListener("message", give), WAIT_MS);
  return true;
}

/** What a message carries, or null unless it's a whole set of numbers from one of our own test copies. */
export function readMessage({ origin, data }: Pick<MessageEvent, "origin" | "data">): NudgeState | null {
  if (!isTestCopy(origin) || typeof data !== "string") return null;
  const read = importBackup(data);
  return "state" in read ? read.state : null;
}

/** On the real site, when a test copy opened it. Returns how to stop listening. */
export function receive(onNumbers: (state: NudgeState) => void): () => void {
  if (window.location.hash !== RECEIVE || !window.opener) return () => {};
  const take = (event: MessageEvent) => {
    const state = event.source === window.opener ? readMessage(event) : null;
    if (state) onNumbers(state);
  };
  window.addEventListener("message", take);
  (window.opener as Window).postMessage(READY, "*"); // says nothing about the user, so it can go to any address
  return () => window.removeEventListener("message", take);
}
