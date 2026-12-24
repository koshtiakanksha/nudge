/** Visits are counted without anything about the person or their money. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { onlyPageViews } from "./page-views";

const root = join(__dirname, "..");

it("sends the page and nothing after it", () => {
  const sent = (url: string) => onlyPageViews({ type: "pageview", url });
  expect(sent("https://nudge.test/")).toEqual({ type: "pageview", url: "https://nudge.test/" });
  expect(sent("https://nudge.test/quick?balance=1500#month")).toEqual({ type: "pageview", url: "https://nudge.test/quick" });
  expect(sent("https://nudge.test/login?code=secret#access_token=secret")).toEqual({ type: "pageview", url: "https://nudge.test/login" });
  expect(sent("not an address")).toBeNull();
});

it("never sends anything else", () => {
  expect(onlyPageViews({ type: "event", url: "https://nudge.test/" })).toBeNull();
  const files = ["app", "components", "lib"].flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: "utf8" }).map((file) => join(root, folder, file)));
  const using = files.filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts") && readFileSync(file, "utf8").includes("@vercel/analytics"));
  expect(using.map((file) => file.slice(root.length + 1)).sort()).toEqual(["components/page-views.tsx", "lib/page-views.ts"]);
});

it("is on every page", () => {
  expect(readFileSync(join(root, "app/layout.tsx"), "utf8")).toContain("<PageViews />");
});
