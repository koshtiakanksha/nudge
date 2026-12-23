import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LoginPage from "./login/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

it("has a site icon, so browsers don't report a missing /favicon.ico", () => {
  const icon = readFileSync(new URL("./favicon.ico", import.meta.url));
  expect([...icon.subarray(0, 6)]).toEqual([0, 0, 1, 0, 1, 0]); // an .ico with one image
});

it("tells password managers what the login fields are", () => {
  const html = renderToStaticMarkup(<LoginPage />);
  expect(html).toContain('autoComplete="email"');
  expect(html).toContain('autoComplete="current-password"');
});
