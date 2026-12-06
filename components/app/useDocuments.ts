"use client";

import { useCallback, useEffect, useState } from "react";
import type { DocumentSummary } from "@/components/DocumentTable";

/** Fetch the user's documents (optionally one workspace's) and poll while any are indexing. */
export function useDocuments(workspaceId?: string, initial?: DocumentSummary[]) {
  const [documents, setDocuments] = useState<DocumentSummary[]>(initial ?? []);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(workspaceId ? `/api/documents?workspaceId=${workspaceId}` : "/api/documents");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not load documents.");
      setDocuments(data.documents ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (!initial) queueMicrotask(refresh);
  }, [refresh, initial]);

  const pending = documents.some((d) => d.status === "queued" || d.status === "processing");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  return { documents, loading, error, refresh };
}
