"use client";

import { useRef, useState } from "react";
import { saveFile } from "@/lib/nudge/device";
import { exportBackup, importBackup, type NudgeState } from "@/lib/nudge/state";
import { Button } from "./ui";
import type { Say, Update } from "./use-nudge";

/** Also used on its own when saved data can't be read. */
export function ImportButton({ hasData, replace, say }: { hasData: boolean; replace: (state: NudgeState) => void; say: Say }) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so choosing the same file again still works
    if (!file) return;
    let result: ReturnType<typeof importBackup>;
    try {
      result = importBackup(await file.text());
    } catch {
      result = { error: "That file couldn't be opened." };
    }
    if ("error" in result) return setError(result.error);
    setError(null);
    if (hasData && !window.confirm("Replace everything here with this backup?")) return;
    say("Backup restored.");
    replace(result.state); // last, so a "Filled in" message about missed days wins
  };

  return (
    <div>
      <input ref={picker} type="file" accept=".json,application/json" className="hidden" aria-label="Backup file" onChange={read} />
      <Button className="w-full" onClick={() => picker.current?.click()}>
        Import
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-clay">
          {error}
        </p>
      )}
    </div>
  );
}

/** Also used by the reminder on This month. */
export function ExportButton({ state, today, update, say, primary }: { state: NudgeState; today: string; update: Update; say: Say; primary?: boolean }) {
  const save = async () => {
    const { fileName, text } = exportBackup(state, today);
    if (!(await saveFile(fileName, text))) return;
    update((s, day) => ({ ...s, lastBackup: day }));
    say(`Exported ${fileName}`);
  };
  return (
    <Button primary={primary} className="w-full" onClick={save}>
      Export
    </Button>
  );
}
