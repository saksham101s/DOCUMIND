import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DocumentReader from "@/components/app/DocumentReader";
import { EmptyNotice } from "@/components/app/EmptyNotice";
import { PageHeader } from "@/components/app/PageHeader";
import { isUuid } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { buildReaderBlocks, type ReaderChunk } from "@/lib/reader";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string; chat?: string }> };

/** Enough for a few hundred pages; longer documents show a note instead of the tail. */
const READER_CHUNK_LIMIT = 800;

type DocRow = {
  id: string;
  filename: string;
  status: string;
  page_count: number | null;
  summary: string | null;
  suggested_questions: string[] | null;
  workspace_id: string | null;
  workspace_name: string | null;
};

async function loadDocument(id: string, userId: string) {
  return queryOne<DocRow>(
    `SELECT d.id, d.filename, d.status, d.page_count, d.summary, d.suggested_questions, d.workspace_id,
            w.name AS workspace_name
     FROM documents d LEFT JOIN workspaces w ON w.id = d.workspace_id
     WHERE d.id = $1 AND d.user_id = $2`,
    [id, userId],
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await requirePageUser();
  const doc = isUuid(id) ? await loadDocument(id, user.id) : null;
  return { title: doc?.filename ?? "Document" };
}

export default async function DocumentPage({ params, searchParams }: Props) {
  const user = await requirePageUser();
  const { id } = await params;
  const { q, chat } = await searchParams;
  if (!isUuid(id)) notFound();

  const document = await loadDocument(id, user.id);
  if (!document) notFound();

  const crumbs = [
    ...(document.workspace_id
      ? [{ label: document.workspace_name ?? "Workspace", href: `/workspaces/${document.workspace_id}` }]
      : [{ label: "Home", href: "/dashboard" }]),
    { label: document.filename },
  ];

  if (document.status !== "ready") {
    return (
      <>
        <PageHeader crumbs={crumbs} />
        <EmptyNotice
          title={document.status === "error" ? "This document couldn't be indexed" : "Still indexing"}
          body={
            document.status === "error"
              ? "Use Retry indexing from the document's menu in its workspace, or delete it and upload it again."
              : "DocuMind is reading and indexing this file. It usually takes a few seconds per page."
          }
          action={
            document.workspace_id
              ? { label: `Back to ${document.workspace_name ?? "workspace"}`, href: `/workspaces/${document.workspace_id}` }
              : { label: "Back to Home", href: "/dashboard" }
          }
        />
      </>
    );
  }

  const chunks = await query<ReaderChunk>(
    `SELECT id, content, chunk_index, page_number, section FROM document_chunks
     WHERE document_id = $1 ORDER BY chunk_index LIMIT $2`,
    [id, READER_CHUNK_LIMIT + 1],
  );
  const truncated = chunks.length > READER_CHUNK_LIMIT;

  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={crumbs} />
      <div className="min-h-0 flex-1">
        <DocumentReader
          document={{
            id: document.id,
            filename: document.filename,
            pageCount: document.page_count,
            summary: document.summary,
            suggestedQuestions: document.suggested_questions,
          }}
          blocks={buildReaderBlocks(chunks.slice(0, READER_CHUNK_LIMIT))}
          truncated={truncated}
          initialQuestion={typeof q === "string" ? q.slice(0, 4000) : null}
          initialChatId={isUuid(chat) ? chat : null}
        />
      </div>
    </div>
  );
}
