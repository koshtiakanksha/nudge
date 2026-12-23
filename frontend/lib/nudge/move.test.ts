import { expect, it } from "vitest";
import { stateWith } from "./fixtures";
import { HOME, isTestCopy, readMessage } from "./move";
import { handOver } from "./state";

const PREVIEW = "https://nudge-git-student-runway-koshtiakanksha1.vercel.app";

it("knows the real site from its test copies", () => {
  expect(isTestCopy(HOME)).toBe(false);
  for (const copy of [PREVIEW, "https://nudge-ax0i07bpf-koshtiakanksha1.vercel.app", "http://localhost:3000"]) expect(isTestCopy(copy)).toBe(true);
  for (const other of ["https://example.com", "https://nudge-x-koshtiakanksha1.vercel.app.example.com", "https://nudge-evil.vercel.app", "null"]) expect(isTestCopy(other)).toBe(false);
});

it("takes whole numbers from a test copy, and nothing from anywhere else", () => {
  const data = handOver(stateWith({ lastBackup: "2027-01-02" }));
  expect(readMessage({ origin: PREVIEW, data })).toEqual(stateWith({ lastBackup: "2027-01-02" })); // moving isn't a backup
  expect(readMessage({ origin: "https://example.com", data })).toBeNull();
  expect(readMessage({ origin: PREVIEW, data: "{}" })).toBeNull();
  expect(readMessage({ origin: PREVIEW, data: { app: "nudge" } })).toBeNull();
});
