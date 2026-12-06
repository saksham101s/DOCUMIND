import { NextResponse } from "next/server";
import { log } from "@/lib/log";
import { handleApiError, isUuid } from "@/lib/api";
import { requireDbUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { publicErrorMessage } from "@/lib/http";
import { assertCanAsk } from "@/lib/limits";
import {
  HISTORY_MESSAGES,
  rewriteQuery,
  streamGroundedAnswer,
  type CitationRef,
  type HistoryMessage,
} from "@/lib/llm";
import { retrieveChunks } from "@/lib/retrieval";
import {
  parseChatScope,
  scopeAvailable,
  scopeColumns,
  scopeUnavailableMessage,
  searchScopeFor,
  type ChatScope,
} from "@/lib/chat-scope";

export const maxDuration = 60;

const MAX_QUESTION_CHARS = 4000;

type ChatRequestBody = {
  documentId?: unknown;
  workspaceId?: unknown;
  message?: unknown;
  chatId?: unknown;
};

type MessageRow = {
  id: string;
  role: string;
  content: string;
  citations: CitationRef[] | null;
  created_at: string;
};

async function ownedChat(chatId: string, scope: ChatScope, userId: string) {
  const [documentId, workspaceId] = scopeColumns(scope);
  return queryOne<{ id: string }>(
    `SELECT id FROM chats WHERE id = $1 AND document_id IS NOT DISTINCT FROM $2::uuid
       AND workspace_id IS NOT DISTINCT FROM $3::uuid AND user_id = $4`,
    [chatId, documentId, workspaceId, userId],
  );
}

export async function GET(request: Request) {
  try {
    const user = await requireDbUser();
    const { searchParams } = new URL(request.url);
    const chatId = searchParams.get("chatId");
    const scope = parseChatScope(searchParams.get("documentId"), searchParams.get("workspaceId"));
    if (!scope) return NextResponse.json({ error: "Invalid documentId or workspaceId." }, { status: 400 });

    if (scope.kind !== "library" && !(await scopeAvailable(scope, user.id))) {
      return NextResponse.json({ error: scopeUnavailableMessage(scope) }, { status: 404 });
    }

    let activeChatId: string | null = null;
    if (chatId) {
      // Only honour a client-supplied chatId the user owns for this document.
      const chat = isUuid(chatId) ? await ownedChat(chatId, scope, user.id) : null;
      if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
      activeChatId = chat.id;
    } else {
      const [documentId, workspaceId] = scopeColumns(scope);
      const chat = await queryOne<{ id: string }>(
        `SELECT id FROM chats WHERE document_id IS NOT DISTINCT FROM $1::uuid
           AND workspace_id IS NOT DISTINCT FROM $2::uuid AND user_id = $3
         ORDER BY created_at DESC LIMIT 1`,
        [documentId, workspaceId, user.id],
      );
      activeChatId = chat?.id ?? null;
    }

    if (!activeChatId) return NextResponse.json({ chatId: null, messages: [] });

    const messages = await query<MessageRow>(
      `SELECT id, role, content, citations, created_at
       FROM messages WHERE chat_id = $1 ORDER BY created_at ASC, role DESC`,
      [activeChatId],
    );
    return NextResponse.json({ chatId: activeChatId, messages });
  } catch (err) {
    return handleApiError(err, "Could not load chat history. Try again.");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireDbUser();
    const body = (await request.json().catch(() => ({}))) as ChatRequestBody;
    // documentId → that document; workspaceId → that workspace; neither → all ready documents.
    const scope = parseChatScope(body.documentId, body.workspaceId);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const chatId = body.chatId ?? null;

    if (!scope || !message) {
      return NextResponse.json({ error: "Enter a question before sending." }, { status: 400 });
    }
    if (message.length > MAX_QUESTION_CHARS) {
      return NextResponse.json(
        { error: `Questions can be at most ${MAX_QUESTION_CHARS} characters.` },
        { status: 400 },
      );
    }

    await assertCanAsk(user.id);

    if (!(await scopeAvailable(scope, user.id))) {
      return NextResponse.json({ error: scopeUnavailableMessage(scope) }, { status: 404 });
    }
    const singleDocument = scope.kind === "document";

    // Validate an existing chat and load recent turns as conversation memory.
    let existingChatId: string | null = null;
    let history: HistoryMessage[] = [];
    if (chatId !== null) {
      const chat = isUuid(chatId) ? await ownedChat(chatId, scope, user.id) : null;
      if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
      existingChatId = chat.id;
      const rows = await query<{ role: "user" | "assistant"; content: string }>(
        `SELECT role, content FROM (
           SELECT role, content, created_at FROM messages WHERE chat_id = $1
           ORDER BY created_at DESC, role ASC LIMIT $2
         ) recent ORDER BY created_at ASC, role DESC`,
        [chat.id, HISTORY_MESSAGES],
      );
      history = rows;
    }

    // Upstream calls are cancelled if the client goes away.
    const upstream = new AbortController();
    request.signal.addEventListener("abort", () => upstream.abort(), { once: true });

    // Follow-ups are rewritten into standalone queries before retrieval.
    const searchQuery = await rewriteQuery(message, history, upstream.signal);
    const chunks = await retrieveChunks(
      searchScopeFor(scope, user.id),
      searchQuery,
      singleDocument ? 5 : 6,
      upstream.signal,
    );
    if (chunks.length === 0) {
      return NextResponse.json({ error: "No indexed content found to answer from." }, { status: 422 });
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        let open = true;
        const send = (event: string, data: unknown) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch {
            open = false;
          }
        };

        try {
          const result = await streamGroundedAnswer({
            question: message,
            chunks,
            history,
            signal: upstream.signal,
            multiDocument: !singleDocument,
            onToken: (text) => send("token", { text }),
          });

          // Persist only real answers (complete, or partial if the user stopped it).
          if (result.content.trim()) {
            const content = result.aborted ? `${result.content}\n\n_(stopped)_` : result.content;
            const activeChatId = existingChatId ?? (await createChat(user.id, scope, message));
            await query(
              `INSERT INTO messages (chat_id, role, content, citations, created_at) VALUES
                 ($1, 'user', $2, NULL, clock_timestamp()),
                 ($1, 'assistant', $3, $4::jsonb, clock_timestamp() + INTERVAL '1 millisecond')`,
              [activeChatId, message, content, JSON.stringify(result.citations)],
            );
            send("done", { chatId: activeChatId, citations: result.citations });
          } else if (!result.aborted) {
            send("error", { message: "The AI returned an empty answer. Try again." });
          }
        } catch (err) {
          log.error("chat.generation_failed", { userId: user.id, scope: scope.kind, err });
          send("error", { message: publicErrorMessage(err, "Answer generation failed. Try again.") });
        } finally {
          if (open) {
            open = false;
            controller.close();
          }
        }
      },
      cancel() {
        upstream.abort();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleApiError(err, "Something went wrong. Try again.");
  }
}

async function createChat(userId: string, scope: ChatScope, message: string): Promise<string> {
  const title = message.length > 80 ? `${message.slice(0, 77)}…` : message;
  const [documentId, workspaceId] = scopeColumns(scope);
  const chat = await queryOne<{ id: string }>(
    `INSERT INTO chats (user_id, document_id, workspace_id, title) VALUES ($1, $2, $3, $4) RETURNING id`,
    [userId, documentId, workspaceId, title],
  );
  if (!chat) throw new Error("Could not create chat");
  return chat.id;
}
