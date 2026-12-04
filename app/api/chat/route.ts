import { NextResponse } from "next/server";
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

export const maxDuration = 60;

const MAX_QUESTION_CHARS = 4000;

type ChatRequestBody = {
  documentId?: unknown;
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

async function ownedChat(chatId: string, documentId: string, userId: string) {
  return queryOne<{ id: string }>(
    `SELECT id FROM chats WHERE id = $1 AND document_id = $2 AND user_id = $3`,
    [chatId, documentId, userId],
  );
}

export async function GET(request: Request) {
  try {
    const user = await requireDbUser();
    const { searchParams } = new URL(request.url);
    const documentId = searchParams.get("documentId");
    const chatId = searchParams.get("chatId");

    if (!isUuid(documentId)) {
      return NextResponse.json({ error: "documentId is required." }, { status: 400 });
    }

    const owned = await queryOne(
      `SELECT id FROM documents WHERE id = $1 AND user_id = $2 AND status = 'ready'`,
      [documentId, user.id],
    );
    if (!owned) {
      return NextResponse.json({ error: "Document not found or not ready." }, { status: 404 });
    }

    let activeChatId: string | null = null;
    if (chatId) {
      // Only honour a client-supplied chatId the user owns for this document.
      const chat = isUuid(chatId) ? await ownedChat(chatId, documentId, user.id) : null;
      if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });
      activeChatId = chat.id;
    } else {
      const chat = await queryOne<{ id: string }>(
        `SELECT id FROM chats WHERE document_id = $1 AND user_id = $2
         ORDER BY created_at DESC LIMIT 1`,
        [documentId, user.id],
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
    const documentId = body.documentId;
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const chatId = body.chatId ?? null;

    if (!isUuid(documentId) || !message) {
      return NextResponse.json({ error: "Enter a question before sending." }, { status: 400 });
    }
    if (message.length > MAX_QUESTION_CHARS) {
      return NextResponse.json(
        { error: `Questions can be at most ${MAX_QUESTION_CHARS} characters.` },
        { status: 400 },
      );
    }

    await assertCanAsk(user.id);

    const document = await queryOne<{ id: string }>(
      `SELECT id FROM documents WHERE id = $1 AND user_id = $2 AND status = 'ready'`,
      [documentId, user.id],
    );
    if (!document) {
      return NextResponse.json({ error: "This document is not ready for questions yet." }, { status: 404 });
    }

    // Validate an existing chat and load recent turns as conversation memory.
    let existingChatId: string | null = null;
    let history: HistoryMessage[] = [];
    if (chatId !== null) {
      const chat = isUuid(chatId) ? await ownedChat(chatId, documentId, user.id) : null;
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
    const chunks = await retrieveChunks(documentId, searchQuery, 5, upstream.signal);
    if (chunks.length === 0) {
      return NextResponse.json({ error: "No indexed content found for this document." }, { status: 422 });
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
            onToken: (text) => send("token", { text }),
          });

          // Persist only real answers (complete, or partial if the user stopped it).
          if (result.content.trim()) {
            const content = result.aborted ? `${result.content}\n\n_(stopped)_` : result.content;
            const activeChatId = existingChatId ?? (await createChat(user.id, documentId, message));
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
          console.error("Chat generation failed", err);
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

async function createChat(userId: string, documentId: string, message: string): Promise<string> {
  const title = message.length > 80 ? `${message.slice(0, 77)}…` : message;
  const chat = await queryOne<{ id: string }>(
    `INSERT INTO chats (user_id, document_id, title) VALUES ($1, $2, $3) RETURNING id`,
    [userId, documentId, title],
  );
  if (!chat) throw new Error("Could not create chat");
  return chat.id;
}
