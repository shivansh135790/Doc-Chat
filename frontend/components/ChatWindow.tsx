"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MessageBubble from "@/components/MessageBubble";
import {
  ApiError,
  ChatMessageRecord,
  CitationRecord,
  ConversationRecord,
  DocumentRecord,
  deleteConversation,
  getConversation,
  listConversations,
  listDocuments,
  startChat,
} from "@/lib/api";
import { hasAuthToken } from "@/lib/auth";

type ChatWindowProps = { conversationId: string };
type StreamEvent = {
  type?: string;
  token?: string;
  content?: string;
  text?: string;
  detail?: string;
  sources?: CitationRecord[];
  citations?: CitationRecord[];
  conversation_id?: string | number;
  [key: string]: unknown;
};

const GREETING_PROMPTS = [
  "How was your day?",
  "What's on your mind today?",
  "What would you like to explore?",
  "Ready to dive into your notes?",
  "Ask anything — I'll find the exact page.",
];

function normalizeMessage(value: ChatMessageRecord): ChatMessageRecord {
  return { ...value, role: value.role === "user" ? "user" : "assistant", content: value.content ?? "" };
}

function decodeEvent(raw: string): StreamEvent | null {
  const data = raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");
  if (!data || data === "[DONE]") return data === "[DONE]" ? { type: "done" } : null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (Array.isArray(parsed)) return { type: "sources", sources: parsed as CitationRecord[] };
    if (typeof parsed === "string") return { token: parsed };
    if (parsed && typeof parsed === "object") return parsed as StreamEvent;
    return null;
  } catch {
    return { token: data };
  }
}

export default function ChatWindow({ conversationId }: ChatWindowProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(conversationId !== "new");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [greetingKicker, setGreetingKicker] = useState("ASK YOUR DOCUMENTS");
  const [greetingIndex, setGreetingIndex] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState(conversationId);
  const conversationIdRef = useRef(conversationId);
  const hasLoadedHistoryRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const pendingTextRef = useRef("");
  const flushFrameRef = useRef<number | null>(null);

  const loadHistory = useCallback(async (silent = false) => {
    if (!silent) setHistoryLoading(true);
    try {
      const response = await listConversations();
      setConversations(Array.isArray(response) ? response : (response?.conversations ?? []));
      setHistoryError("");
      hasLoadedHistoryRef.current = true;
    } catch (loadError) {
      setHistoryError(loadError instanceof ApiError ? loadError.message : "Could not load chat history.");
    } finally {
      if (!silent) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour <= 11) setGreetingKicker("GOOD MORNING / DOCCHAT");
    else if (hour >= 12 && hour <= 16) setGreetingKicker("GOOD AFTERNOON / DOCCHAT");
    else if (hour >= 17 && hour <= 21) setGreetingKicker("GOOD EVENING / DOCCHAT");
    else setGreetingKicker("LATE NIGHT SESSION / DOCCHAT");

    setGreetingIndex(Math.floor(Math.random() * GREETING_PROMPTS.length));

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const interval = window.setInterval(() => {
      setGreetingIndex((current) => (current + 1) % GREETING_PROMPTS.length);
    }, 5000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!hasAuthToken()) return;
    listDocuments()
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.documents ?? []);
        setDocuments(list.filter((doc) => doc.status === "READY"));
      })
      .catch(() => {
        // Non-fatal: chat still works without the topbar document list.
      });
  }, []);

  useEffect(() => {
    if (!hasAuthToken()) {
      router.replace("/login");
      return;
    }

    // Keep ref and active state strictly synced with the active route conversationId.
    conversationIdRef.current = conversationId;
    setActiveConversationId(conversationId);
    setError("");

    const params = new URLSearchParams(window.location.search);
    const docParam = params.get("doc");
    if (docParam && /^\d+$/.test(docParam)) {
      setSelectedDocId(Number(docParam));
    }

    void loadHistory(hasLoadedHistoryRef.current);

    if (conversationId === "new") {
      setMessages([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    getConversation(conversationId)
      .then((conversation) => {
        setMessages((conversation.messages ?? []).map(normalizeMessage));
        setError("");
      })
      .catch((loadError: unknown) => {
        setError(loadError instanceof ApiError ? loadError.message : "Could not load this conversation.");
      })
      .finally(() => setLoading(false));
  }, [conversationId, loadHistory, router]);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (flushFrameRef.current !== null) cancelAnimationFrame(flushFrameRef.current);
  }, []);

  useEffect(() => {
    const viewport = scrollRef.current;
    if (!viewport || !atBottomRef.current) return;
    viewport.scrollTop = viewport.scrollHeight;
  }, [messages]);

  const queueToken = useCallback((token: string, assistantIndex: number) => {
    pendingTextRef.current += token;
    if (flushFrameRef.current !== null) return;
    flushFrameRef.current = requestAnimationFrame(() => {
      const batch = pendingTextRef.current;
      pendingTextRef.current = "";
      flushFrameRef.current = null;
      if (batch) {
        setMessages((current) =>
          current.map((message, index) =>
            index === assistantIndex ? { ...message, content: message.content + batch } : message,
          ),
        );
      }
    });
  }, []);

  const runQuestion = useCallback(
    async (question: string, replaceLastTurn = false) => {
      setError("");
      setNotice("");
      const userMessage: ChatMessageRecord = { role: "user", content: question };
      const assistantMessage: ChatMessageRecord = { role: "assistant", content: "" };
      let assistantIndex = 0;
      setMessages((current) => [...(replaceLastTurn ? current.slice(0, -2) : current), userMessage, assistantMessage]);
      setStreaming(true);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        assistantIndex = messages.length + (replaceLastTurn ? -1 : 1);
        const response = await startChat(
          question,
          conversationIdRef.current === "new" ? null : conversationIdRef.current,
          controller.signal,
          selectedDocId,
        );
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedSources: CitationRecord[] = [];
        let receivedConversationId: string | null = null;
        let streamErrorMessage: string | null = null;

        const handleRawEvent = (raw: string) => {
          const event = decodeEvent(raw);
          if (!event) return;
          if (event.type === "error") {
            streamErrorMessage = typeof event.detail === "string" ? event.detail : "The AI provider returned an error.";
            if (event.conversation_id != null) receivedConversationId = String(event.conversation_id);
            return;
          }
          const name = raw.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim();
          const nestedData = event.data && typeof event.data === "object" ? (event.data as StreamEvent) : undefined;
          const token =
            event.token ??
            event.content ??
            event.text ??
            (typeof event.data === "string" ? event.data : undefined) ??
            nestedData?.token ??
            nestedData?.content;
          if (typeof token === "string" && token.length > 0 && name !== "sources" && event.type !== "sources" && event.type !== "done") {
            queueToken(token, assistantIndex);
          }
          const sources =
            event.sources ??
            event.citations ??
            nestedData?.sources ??
            nestedData?.citations ??
            (event.type === "sources" && Array.isArray(event.data) ? (event.data as CitationRecord[]) : undefined);
          if (Array.isArray(sources)) receivedSources = sources;
          if (event.conversation_id != null) receivedConversationId = String(event.conversation_id);
        };

        while (true) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() ?? "";
          events.forEach(handleRawEvent);
          if (done) break;
        }
        if (buffer.trim()) handleRawEvent(buffer);
        if (flushFrameRef.current !== null) {
          cancelAnimationFrame(flushFrameRef.current);
          flushFrameRef.current = null;
          const batch = pendingTextRef.current;
          pendingTextRef.current = "";
          if (batch) {
            setMessages((current) =>
              current.map((message, index) =>
                index === assistantIndex ? { ...message, content: message.content + batch } : message,
              ),
            );
          }
        }
        if (streamErrorMessage) {
          setError(streamErrorMessage);
        }
        if (receivedSources.length) {
          setMessages((current) =>
            current.map((message, index) =>
              index === assistantIndex ? { ...message, sources: receivedSources } : message,
            ),
          );
        }
        if (!streamErrorMessage && receivedConversationId && conversationIdRef.current === "new") {
          conversationIdRef.current = receivedConversationId;
          setActiveConversationId(receivedConversationId);
          window.history.replaceState(
            null,
            "",
            `/dashboard/chat/${encodeURIComponent(receivedConversationId)}`,
          );
        }
        void loadHistory(true);
      } catch (streamError) {
        if (!(streamError instanceof DOMException && streamError.name === "AbortError")) {
          setError(streamError instanceof ApiError ? streamError.message : "The answer could not be completed. Please try again.");
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [loadHistory, messages.length, queueToken, selectedDocId],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || streaming) return;
    setDraft("");
    atBottomRef.current = true;
    void runQuestion(question);
  }

  async function handleDeleteConversation(id: string | number) {
    try {
      await deleteConversation(id);
      setConversations((prev) => prev.filter((item) => String(item.id) !== String(id)));
      if (String(id) === conversationIdRef.current) {
        conversationIdRef.current = "new";
        setActiveConversationId("new");
        setMessages([]);
        if (conversationId === "new") {
          window.history.replaceState(null, "", "/dashboard/chat/new");
        } else {
          router.replace("/dashboard/chat/new");
        }
      }
    } catch (delError) {
      setHistoryError(delError instanceof ApiError ? delError.message : "Could not delete conversation.");
    }
  }

  async function copyAnswer(content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setNotice("ANSWER COPIED");
      window.setTimeout(() => setNotice(""), 1800);
    } catch {
      setNotice("COPY IS UNAVAILABLE IN THIS BROWSER");
    }
  }

  function stopGeneration() {
    abortRef.current?.abort();
  }

  const latestQuestion = [...messages].reverse().find((message) => message.role === "user")?.content;

  return (
    <main className="chat-shell">
      <button className="chat-mobile-menu" type="button" aria-expanded={sidebarOpen} aria-controls="chat-history" onClick={() => setSidebarOpen((open) => !open)}>HISTORY</button>
      <aside id="chat-history" className={`chat-sidebar${sidebarOpen ? " is-open" : ""}`} aria-label="Conversation history">
        <Link className="chat-sidebar-brand" href="/dashboard">DocChat<span>.</span></Link>
        <Link
          className="new-chat-link"
          href="/dashboard/chat/new"
          prefetch={true}
          onClick={() => {
            setSidebarOpen(false);
            if (conversationId === "new" && conversationIdRef.current !== "new") {
              abortRef.current?.abort();
              conversationIdRef.current = "new";
              setActiveConversationId("new");
              setMessages([]);
              setError("");
              setNotice("");
              window.history.replaceState(null, "", "/dashboard/chat/new");
            }
          }}
        >
          + NEW QUESTION
        </Link>
        <p className="chat-history-label">RECENT CONVERSATIONS</p>
        {historyLoading ? (
          <div className="history-loading">LOADING HISTORY…</div>
        ) : historyError ? (
          <p className="history-error" role="alert">{historyError}</p>
        ) : conversations.length === 0 ? (
          <p className="history-empty">Your conversations will appear here.</p>
        ) : (
          <nav className="chat-history-list">
            {conversations.map((conversation) => (
              <div className="chat-history-item" key={conversation.id}>
                <Link
                  className={String(conversation.id) === activeConversationId ? "is-current" : ""}
                  href={`/dashboard/chat/${encodeURIComponent(String(conversation.id))}`}
                  onClick={() => setSidebarOpen(false)}
                >
                  {conversation.title || "Untitled conversation"}
                </Link>
                <button
                  type="button"
                  className="chat-history-delete"
                  aria-label={`Delete conversation ${conversation.title || "Untitled"}`}
                  onClick={() => void handleDeleteConversation(conversation.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </nav>
        )}
      </aside>
      <section className="chat-main" aria-label="Chat">
        <header className="chat-topbar">
          <span>DOCCHAT / {documents.length} {documents.length === 1 ? "PDF" : "PDFS"} READY</span>
          <div className="chat-topbar-right">
            {documents.length > 0 && (
              <label className="chat-doc-scope">
                <span className="sr-only">Filter by document</span>
                <select
                  value={selectedDocId ?? ""}
                  onChange={(event) => setSelectedDocId(event.target.value ? Number(event.target.value) : null)}
                >
                  <option value="">ALL DOCUMENTS</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={String(doc.id)}>
                      {doc.filename}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Link href="/dashboard">DOCUMENTS</Link>
          </div>
        </header>
        <div className="chat-transcript" ref={scrollRef} onScroll={(event) => { const element = event.currentTarget; atBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72; }}>
          {loading ? (
            <div className="chat-loading" aria-busy="true">LOADING CONVERSATION…</div>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              <p className="section-kicker">{greetingKicker}</p>
              <h1 key={greetingIndex} className="chat-greeting-heading">
                {GREETING_PROMPTS[greetingIndex]}
              </h1>
              <p>Your uploaded PDFs are ready. Answers stream live with exact page citations.</p>
            </div>
          ) : (
            <div className="message-column">
              {messages.map((message, index) => (
                <MessageBubble
                  key={`${message.id ?? "message"}-${index}`}
                  message={message}
                  streaming={streaming && message.role === "assistant" && index === messages.length - 1}
                  onCopy={copyAnswer}
                  onRegenerate={
                    message.role === "assistant" && index === messages.length - 1 && latestQuestion
                      ? () => {
                          atBottomRef.current = true;
                          void runQuestion(latestQuestion, true);
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}
          {error && <p className="chat-error" role="alert">{error}</p>}
          {notice && <p className="chat-notice" role="status">{notice}</p>}
        </div>
        <form className="chat-input-bar" onSubmit={submit}>
          <label className="sr-only" htmlFor="chat-question">Ask a question about your documents</label>
          <textarea
            id="chat-question"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask a question…"
            rows={1}
            disabled={loading}
          />
          <button
            className={`chat-send${streaming ? " is-stop" : ""}`}
            type={streaming ? "button" : "submit"}
            onClick={streaming ? stopGeneration : undefined}
            disabled={!streaming && (!draft.trim() || loading)}
            aria-label={streaming ? "Stop generating" : "Send question"}
          >
            {streaming ? "STOP" : "SEND"}
          </button>
        </form>
        <p className="chat-input-note">GROUNDED ANSWERS / PAGE CITATIONS / SHIFT + ENTER FOR A NEW LINE</p>
      </section>
    </main>
  );
}
