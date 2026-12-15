import { getAuthToken } from "@/lib/auth";

const DEFAULT_API_URL =
  process.env.NODE_ENV === "development"
    ? "http://localhost:8000"
    : "https://doc-chat-7o4t.vercel.app";
const API_URL = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, "");

type ApiErrorPayload = { detail?: string | { msg?: string }[]; message?: string };
export type AuthResponse = { access_token?: string; token?: string; token_type?: string };

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = getAuthToken();
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path.startsWith("/") ? path : `/${path}`}`, { ...init, headers });
  } catch {
    throw new ApiError("Couldn't reach DocChat. Check that the API is running and try again.", 0);
  }

  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (typeof payload.detail === "string") message = payload.detail;
      else if (Array.isArray(payload.detail)) message = payload.detail.map((item) => item.msg).filter(Boolean).join(" ");
      else if (payload.message) message = payload.message;
    } catch {
      // Keep the status-based message if the server did not return JSON.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export type Credentials = { email: string; password: string };

export function signUp(credentials: Credentials): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/auth/signup", { method: "POST", body: JSON.stringify(credentials) });
}

export function signIn(credentials: Credentials): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify(credentials) });
}

export type DocumentStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";
export type DocumentRecord = {
  id: string | number;
  filename: string;
  page_count: number | null;
  status: DocumentStatus;
  created_at?: string;
};
export type DocumentsResponse = DocumentRecord[] | { documents: DocumentRecord[] };

export function listDocuments(): Promise<DocumentsResponse> {
  return apiFetch<DocumentsResponse>("/documents");
}

export function deleteDocument(id: string | number): Promise<void> {
  return apiFetch<void>(`/documents/${encodeURIComponent(String(id))}`, { method: "DELETE" });
}

export function uploadDocument(file: File, onProgress?: (percent: number) => void): Promise<DocumentRecord> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/documents/upload`);
    const token = getAuthToken();
    if (token) request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("error", () => reject(new ApiError("Couldn't reach DocChat. Check that the API is running and try again.", 0)));
    request.addEventListener("load", () => {
      if (request.status < 200 || request.status >= 300) {
        let message = `Request failed (${request.status}).`;
        try {
          const payload = JSON.parse(request.responseText) as ApiErrorPayload;
          if (typeof payload.detail === "string") message = payload.detail;
          else if (payload.message) message = payload.message;
        } catch {
          // Keep the status-based message if the server did not return JSON.
        }
        reject(new ApiError(message, request.status));
        return;
      }
      try {
        resolve(JSON.parse(request.responseText) as DocumentRecord);
      } catch {
        reject(new ApiError("The server returned an invalid upload response.", request.status));
      }
    });
    const formData = new FormData();
    formData.append("file", file);
    request.send(formData);
  });
}

export type CitationRecord = {
  document_name?: string;
  filename?: string;
  page_number?: number;
  page?: number;
  snippet?: string;
  content?: string;
};
export type ChatMessageRecord = {
  id?: string | number;
  role: "user" | "assistant";
  content: string;
  sources?: CitationRecord[];
  citations?: CitationRecord[];
};
export type ConversationRecord = { id: string | number; title: string; created_at?: string };
export type ConversationsResponse = ConversationRecord[] | { conversations: ConversationRecord[] };
export type ConversationDetail = ConversationRecord & { messages: ChatMessageRecord[] };

export function listConversations(): Promise<ConversationsResponse> {
  return apiFetch<ConversationsResponse>("/conversations");
}

export function getConversation(id: string): Promise<ConversationDetail> {
  return apiFetch<ConversationDetail>(`/conversations/${encodeURIComponent(id)}`);
}

export function deleteConversation(id: string | number): Promise<void> {
  return apiFetch<void>(`/conversations/${encodeURIComponent(String(id))}`, { method: "DELETE" });
}

export async function startChat(
  question: string,
  conversationId: string | null,
  signal: AbortSignal,
  documentId: number | null = null,
): Promise<Response> {
  const headers = new Headers({ "Content-Type": "application/json", Accept: "text/event-stream" });
  const token = getAuthToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        question,
        conversation_id: conversationId,
        document_id: documentId,
      }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ApiError("Couldn't reach DocChat. Check that the API is running and try again.", 0);
  }
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as ApiErrorPayload;
      if (typeof payload.detail === "string") message = payload.detail;
      else if (payload.message) message = payload.message;
    } catch {
      // Keep the status-based message if the server did not return JSON.
    }
    throw new ApiError(message, response.status);
  }
  if (!response.body) throw new ApiError("The chat response did not include a stream.", response.status);
  return response;
}

export type FeedbackKind = "support" | "feedback";
export type FeedbackPayload = {
  kind: FeedbackKind;
  email?: string | null;
  message: string;
  rating?: number | null;
};
export type FeedbackResponse = {
  id: number;
  kind: string;
  status: string;
  created_at: string;
};

export function submitFeedback(payload: FeedbackPayload): Promise<FeedbackResponse> {
  return apiFetch<FeedbackResponse>("/feedback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
