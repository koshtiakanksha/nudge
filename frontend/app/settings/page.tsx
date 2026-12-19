"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { getSupabaseClient } from "@/lib/supabase";
import { UserProfile } from "@/types/api";
import { Card, CardLabel } from "@/components/card";
import { PageHeader } from "@/components/page-header";

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [form, setForm] = useState({ monthly_income: "", spend_ceiling: "", buffer_pct: "10" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    api.getMe().then((p) => {
      setProfile(p);
      setForm({
        monthly_income: p.monthly_income?.toString() || "",
        spend_ceiling: p.spend_ceiling?.toString() || "",
        buffer_pct: ((p.buffer_pct ?? 0.1) * 100).toString(),
      });
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const updated = await api.updateMe({
        monthly_income: parseFloat(form.monthly_income) || undefined,
        spend_ceiling: parseFloat(form.spend_ceiling) || undefined,
        buffer_pct: parseFloat(form.buffer_pct) / 100 || undefined,
      });
      setProfile(updated);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await api.downloadMyData();
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteMyAccount();
      // Account is gone; sign out and send the user to login.
      await getSupabaseClient().auth.signOut();
      router.replace("/login");
    } catch {
      setDeleteError("Something went wrong deleting your account. Please try again.");
      setDeleting(false);
    }
  };


  return (
    <>
      <PageHeader title="Settings" subtitle="Income, ceiling, and the basics Nudge plans around" />

      <div className="px-8 py-6 max-w-lg space-y-5">
        <Card>
          <CardLabel>Monthly income</CardLabel>
          <input
            type="number"
            value={form.monthly_income}
            onChange={(e) => setForm({ ...form, monthly_income: e.target.value })}
            placeholder="6000"
            className="w-full border border-line rounded-md px-3 py-2 text-sm mt-1"
          />
        </Card>

        <Card>
          <CardLabel>Spend ceiling (optional)</CardLabel>
          <p className="text-xs text-slate mb-2">
            The max you want to spend this month. If left blank, Nudge derives it from income minus your buffer.
          </p>
          <input
            type="number"
            value={form.spend_ceiling}
            onChange={(e) => setForm({ ...form, spend_ceiling: e.target.value })}
            placeholder="4200"
            className="w-full border border-line rounded-md px-3 py-2 text-sm"
          />
        </Card>

        <Card>
          <CardLabel>Savings buffer</CardLabel>
          <p className="text-xs text-slate mb-2">Percent of income reserved as a safety cushion each month.</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={form.buffer_pct}
              onChange={(e) => setForm({ ...form, buffer_pct: e.target.value })}
              className="w-24 border border-line rounded-md px-3 py-2 text-sm"
            />
            <span className="text-sm text-slate">%</span>
          </div>
        </Card>

        <div className="flex items-center gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 bg-moss text-paper rounded-md text-sm font-medium hover:bg-moss2 transition-colors disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save settings"}
          </button>
          {saved && <span className="text-sm text-moss">Saved.</span>}
        </div>

        <Card>
          <CardLabel>Your data</CardLabel>
          <p className="text-xs text-slate mb-3">
            Download everything Nudge stores about you as a JSON file.
          </p>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="px-4 py-2 border border-line rounded-md text-sm font-medium hover:bg-mist transition-colors disabled:opacity-60"
          >
            {exporting ? "Preparing…" : "Export my data"}
          </button>
        </Card>

        <Card>
          <CardLabel>Delete account</CardLabel>
          <p className="text-xs text-slate mb-3">
            Permanently delete your account and all of your data. This cannot be undone.
          </p>

          {!confirmingDelete ? (
            <button
              onClick={() => setConfirmingDelete(true)}
              className="px-4 py-2 border border-red-300 text-red-600 rounded-md text-sm font-medium hover:bg-red-50 transition-colors"
            >
              Delete my account
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate">
                Type <span className="font-semibold">DELETE</span> to confirm.
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full border border-line rounded-md px-3 py-2 text-sm"
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={handleDelete}
                  disabled={deleteConfirmText !== "DELETE" || deleting}
                  className="px-4 py-2 bg-red-600 text-paper rounded-md text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Permanently delete"}
                </button>
                <button
                  onClick={() => {
                    setConfirmingDelete(false);
                    setDeleteConfirmText("");
                    setDeleteError(null);
                  }}
                  disabled={deleting}
                  className="px-4 py-2 border border-line rounded-md text-sm font-medium hover:bg-mist transition-colors disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
              {deleteError && <p className="text-sm text-red-600">{deleteError}</p>}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
