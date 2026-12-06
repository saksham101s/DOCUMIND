"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { WorkspaceDot } from "@/components/ui/WorkspaceDot";
import { buttonClass } from "@/components/ui/button";

const COLORS = ["gray", "blue", "violet", "green", "amber", "rose"];

type Props = {
  open: boolean;
  onClose: () => void;
  /** When set, the dialog renames/recolours this workspace instead of creating one. */
  editing?: { id: string; name: string; color: string };
};

export default function NewWorkspaceDialog({ open, onClose, editing }: Props) {
  const router = useRouter();
  const [name, setName] = useState(editing?.name ?? "");
  const [color, setColor] = useState(editing?.color ?? "blue");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the form each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(editing?.name ?? "");
      setColor(editing?.color ?? "blue");
      setError(null);
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(editing ? `/api/workspaces/${editing.id}` : "/api/workspaces", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save the workspace.");
      onClose();
      if (!editing) router.push(`/workspaces/${data.workspace.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the workspace.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Edit workspace" : "New workspace"}
      description={editing ? undefined : "Group related documents, then ask questions across all of them at once."}
    >
      <form onSubmit={submit}>
        <label className="block text-[12px] font-medium text-fg-2" htmlFor="ws-name">
          Name
        </label>
        <input
          id="ws-name"
          data-autofocus
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Thesis, Client contracts, Course notes"
          className="mt-1.5 h-9 w-full rounded-lg border border-line bg-bg px-3 text-[14px] text-fg outline-none transition-colors placeholder:text-fg-3 focus:border-fg-3"
        />
        <fieldset className="mt-4">
          <legend className="text-[12px] font-medium text-fg-2">Colour</legend>
          <div className="mt-2 flex gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={c}
                aria-pressed={color === c}
                className={`grid size-8 cursor-pointer place-items-center rounded-lg border transition-colors ${
                  color === c ? "border-fg-2 bg-surface-3" : "border-line-soft hover:border-line"
                }`}
              >
                <WorkspaceDot color={c} className="size-2.5" />
              </button>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="mt-3 text-[13px] text-bad">
            {error}
          </p>
        )}
        <div className="-mx-5 mt-5 flex justify-end gap-2 border-t border-line-soft px-5 pt-3">
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button type="submit" disabled={!name.trim() || saving} className={buttonClass("primary")}>
            {saving ? "Saving…" : editing ? "Save" : "Create workspace"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
