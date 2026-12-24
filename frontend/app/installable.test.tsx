/** The Home Screen app: manifest, icons, guide, saving files and the offline worker. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeScreenGuide } from "@/components/nudge/home-screen-guide";
import { saveFile } from "@/lib/nudge/device";
import manifest from "./manifest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const pngSize = (path: string) => {
  const png = read(path);
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

describe("manifest", () => {
  it("opens Nudge full screen", () => {
    expect(manifest()).toMatchObject({ name: "Nudge", short_name: "Nudge", start_url: "/", display: "standalone" });
  });
  it("has icons that exist at the sizes it says", () => {
    const icons = manifest().icons!;
    expect(icons.map((icon) => icon.sizes)).toEqual(["192x192", "512x512", "192x192", "512x512"]);
    for (const icon of icons) expect(pngSize(`../public${icon.src}`)).toBe(icon.sizes);
  });
  it("has everything Android needs to install it", () => {
    const { icons, scope, id } = manifest();
    expect([scope, id]).toEqual(["/", "/"]);
    const sizes = (maskable: boolean) => icons!.filter((icon) => (icon.purpose === "maskable") === maskable).map((icon) => icon.sizes);
    expect([sizes(false), sizes(true)]).toEqual([["192x192", "512x512"], ["192x192", "512x512"]]);
  });
  it("has an Apple touch icon", () => {
    expect(pngSize("./apple-icon.png")).toBe("180x180");
  });
});

describe("Home Screen guide", () => {
  it("says to do it first, or how to bring numbers along", () => {
    expect(renderToStaticMarkup(<HomeScreenGuide hasNumbers={false} />)).toContain("Do this before you set up.");
    const html = renderToStaticMarkup(<HomeScreenGuide hasNumbers />);
    expect(html).toContain("Open Backup above and tap Export.");
    expect(html).toContain("tap Import");
  });
  it("has steps for Android, where the numbers are already there", () => {
    const html = renderToStaticMarkup(<HomeScreenGuide hasNumbers />);
    expect(html).toContain("In Chrome, tap ⋮ at the top right.");
    expect(html).toContain("Tap Install app.");
    expect(html).toContain("nothing to move");
  });
});

describe("saveFile", () => {
  afterEach(() => vi.unstubAllGlobals());
  const device = (standalone: boolean, share: () => Promise<void>) => {
    const click = vi.fn();
    const shared = vi.fn(share);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), setTimeout: () => 0 });
    vi.stubGlobal("navigator", { standalone, canShare: () => true, share: shared });
    vi.stubGlobal("document", { createElement: () => ({ click }) });
    return { click, shared };
  };
  it("downloads in a browser", async () => {
    const { click, shared } = device(false, async () => {});
    expect(await saveFile("a.json", "{}")).toBe(true);
    expect([click.mock.calls.length, shared.mock.calls.length]).toEqual([1, 0]);
  });
  it("uses the share sheet in the Home Screen app", async () => {
    const { click, shared } = device(true, async () => {});
    expect(await saveFile("a.json", "{}")).toBe(true);
    expect([click.mock.calls.length, shared.mock.calls.length]).toEqual([0, 1]);
  });
  it("isn't saved if the share sheet is closed, but downloads if sharing breaks", async () => {
    const fail = (name: string) => async () => {
      throw Object.assign(new Error(name), { name });
    };
    expect(await saveFile("a.json", "{}").catch(() => null)).toBeNull(); // no browser at all
    const closed = device(true, fail("AbortError"));
    expect(await saveFile("a.json", "{}")).toBe(false);
    expect(closed.click).not.toHaveBeenCalled();
    const broken = device(true, fail("NotAllowedError"));
    expect(await saveFile("a.json", "{}")).toBe(true);
    expect(broken.click).toHaveBeenCalled();
  });
});

describe("offline worker", () => {
  const ORIGIN = "https://nudge.test";
  const page = (version: string) => `<script src="/_next/static/chunks/app-${version}.js"></script>"static/css/${version}.css"`;

  /** Runs sw.js against a pretend website and cache. */
  function worker() {
    const site = { version: "one", online: true, weak: false, broken: "" };
    const saved = new Map<string, Response>();
    const pathOf = (target: string | { url: string }) => new URL(typeof target === "string" ? target : target.url, ORIGIN).pathname;
    const cache = {
      match: async (target: string | { url: string }) => saved.get(pathOf(target))?.clone(),
      put: async (target: string, response: Response) => void saved.set(pathOf(target), response),
      delete: async (target: { url: string }) => saved.delete(pathOf(target)),
      keys: async () => Array.from(saved.keys(), (path) => ({ url: ORIGIN + path })),
    };
    const fetch = async (target: string | { url: string }) => {
      const path = pathOf(target);
      if (!site.online) throw new TypeError("offline");
      if (site.weak) await new Promise(() => {}); // never arrives
      if (path === site.broken) return new Response("", { status: 500 });
      return new Response(path.startsWith("/_next/") ? path : page(site.version));
    };
    const listeners: Record<string, (event: unknown) => void> = {};
    runInNewContext(read("../public/sw.js").toString(), {
      self: { location: { origin: ORIGIN }, addEventListener: (type: string, run: (event: unknown) => void) => (listeners[type] = run), skipWaiting() {}, clients: { claim() {} } },
      caches: { open: async () => cache, keys: async () => [], delete: async () => true },
      fetch, URL, Set, Promise,
      setTimeout: (run: () => void) => site.weak && run(), // the 3 seconds pass at once
    });
    const send = async (type: string, request = {}) => {
      const waits: Promise<unknown>[] = [];
      let answer: Promise<Response> | undefined;
      listeners[type]({ request, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p) });
      const text = answer && (await (await answer).text());
      if (!site.weak) await Promise.all(waits);
      return text;
    };
    const open = (path: string, more = {}) => send("fetch", { url: ORIGIN + path, method: "GET", mode: "navigate", ...more });
    return { site, saved, send, open, files: () => Array.from(saved.keys()).sort() };
  }

  const ALL = (version: string) => ["/", `/_next/static/chunks/app-${version}.js`, `/_next/static/css/${version}.css`, "/quick"].sort();

  it("opens both pages and their files with no signal", async () => {
    const { site, send, open, files } = worker();
    await send("install");
    expect(files()).toEqual(ALL("one"));
    site.online = false;
    expect(await open("/")).toBe(page("one"));
    expect(await open("/quick")).toBe(page("one"));
    expect(await open("/_next/static/css/one.css", { mode: "no-cors" })).toBe("/_next/static/css/one.css");
  });
  it("shows a new version right away and drops the old files", async () => {
    const { site, send, open, files } = worker();
    await send("install");
    site.version = "two";
    expect(await open("/")).toBe(page("two"));
    expect(files()).toEqual(ALL("two"));
  });
  it("keeps the old version whole if a new one can't be fully stored", async () => {
    const { site, send, open, files } = worker();
    await send("install");
    Object.assign(site, { version: "two", broken: "/_next/static/css/two.css" });
    await open("/");
    site.online = false;
    expect(await open("/")).toBe(page("one"));
    expect(files()).toEqual(expect.arrayContaining(ALL("one")));
  });
  it("opens the stored page when the site is down or the signal is weak", async () => {
    const { site, send, open } = worker();
    await send("install");
    site.broken = "/";
    expect(await open("/")).toBe(page("one"));
    site.weak = true;
    expect(await open("/")).toBe(page("one"));
  });
  it("leaves the signed-in app, other sites and anything sent alone", async () => {
    const { send, open } = worker();
    await send("install");
    expect(await open("/dashboard")).toBeUndefined();
    expect(await open("/", { method: "POST" })).toBeUndefined();
    expect(await send("fetch", { url: "https://api.test/", method: "GET", mode: "navigate" })).toBeUndefined();
  });
});
