import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SettingsScreen } from "@/components/nudge/settings-screen";
import { stateWith, WED } from "@/lib/nudge/fixtures";
import PrivacyPage from "./page";

const nothing = () => {};
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

it("says first that numbers stay in the browser, and keeps the database for the signed-in version", () => {
  const [app, signedIn] = textOf(renderToStaticMarkup(<PrivacyPage />)).split("If you sign in to the earlier version");
  expect(app).toContain("Nudge keeps your numbers in your browser.");
  expect(app).not.toMatch(/database|Supabase|Claude|Plaid/);
  expect(app).toContain("counts visits with Vercel Web Analytics");
  expect(app).not.toMatch(/no analytics/i);
  for (const name of ["Supabase", "Plaid", "Claude"]) expect(signedIn).toContain(name);
});

it("is linked from Settings", () => {
  const html = renderToStaticMarkup(<SettingsScreen state={stateWith()} today={WED} canSave update={nothing} replace={nothing} say={nothing} />);
  expect(html).toContain('href="/privacy"');
});
