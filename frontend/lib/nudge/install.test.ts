/** The Install button's two sides: when Chrome allows it, and what a tap does. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/146.0.0.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/146.0.0.0 Safari/537.36";

let page: EventTarget;
beforeEach(() => {
  vi.resetModules();
  page = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("window", page);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("react");
});

async function phone(userAgent: string) {
  vi.stubGlobal("navigator", { userAgent });
  // Rendering to text always takes the server's answer, so this reads the live one.
  vi.doMock("react", async (original) => ({ ...(await original<typeof import("react")>()), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }));
  const { askToInstall } = await import("./install");
  const { HomeScreenGuide } = await import("@/components/nudge/home-screen-guide");
  const offer = (answer = async () => {}) => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(answer) });
    page.dispatchEvent(event);
    return event;
  };
  return { askToInstall, offer, html: () => renderToStaticMarkup(createElement(HomeScreenGuide, { hasNumbers: true })) };
}

it("shows the button once Chrome allows it, and hides it when installed", async () => {
  const { askToInstall, offer, html } = await phone(ANDROID);
  expect(html()).not.toContain("Install Nudge");
  const event = offer();
  expect(event.defaultPrevented).toBe(true);
  expect(html()).toContain("Install Nudge");
  await askToInstall();
  expect(event.prompt).toHaveBeenCalledTimes(1);
  page.dispatchEvent(new Event("appinstalled"));
  expect(html()).toBe('<p role="status">Nudge is installed. Open it from its icon.</p>');
});

it("asks once for each offer, and comes back with the next one", async () => {
  const { askToInstall, offer, html } = await phone(ANDROID);
  const event = offer(async () => Promise.reject(new Error("closed")));
  await askToInstall();
  await askToInstall();
  expect(event.prompt).toHaveBeenCalledTimes(1);
  expect(html()).not.toContain("Install Nudge");
  offer();
  expect(html()).toContain("Install Nudge");
});

it("leaves computers alone", async () => {
  const { offer, html } = await phone(MAC);
  expect(offer().defaultPrevented).toBe(false);
  expect(html()).not.toContain("Install Nudge");
});

it("puts this phone's steps first", async () => {
  const order = (html: string) => html.indexOf("Android phone") < html.indexOf("iPhone Home Screen");
  expect(order((await phone(ANDROID)).html())).toBe(true);
  vi.resetModules();
  expect(order((await phone(MAC)).html())).toBe(false);
});
