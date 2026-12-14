"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import CitationCard from "@/components/CitationCard";
import { ChatMessageRecord } from "@/lib/api";

type MessageBubbleProps = {
  message: ChatMessageRecord;
  streaming?: boolean;
  onCopy?: (content: string) => void;
  onRegenerate?: () => void;
};

export default function MessageBubble({ message, streaming = false, onCopy, onRegenerate }: MessageBubbleProps) {
  const citations = message.sources ?? message.citations ?? [];
  if (message.role === "user") {
    return (
      <article className="chat-message user-message">
        <p>{message.content}</p>
      </article>
    );
  }

  return (
    <article className="chat-message assistant-message">
      <div className="assistant-header">
        <span className="assistant-dot" aria-hidden="true" />
        DOCCHAT
      </div>
      <div className="assistant-answer" aria-live="polite" aria-busy={streaming}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            table: ({ children }) => (
              <div className="md-table-wrap">
                <table>{children}</table>
              </div>
            ),
            a: ({ href, children }) => (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {message.content || (streaming ? "" : " ")}
        </ReactMarkdown>
        {streaming && <span className="stream-caret" aria-hidden="true" />}
      </div>
      {citations.length > 0 && (
        <>
          <p className="citation-heading">SOURCES</p>
          <div className="citation-list" aria-label="Answer sources">
            {citations.map((citation, index) => (
              <CitationCard
                key={`${citation.document_name ?? citation.filename ?? "source"}-${citation.page_number ?? citation.page ?? index}-${index}`}
                citation={citation}
              />
            ))}
          </div>
        </>
      )}
      {!streaming && message.content && (
        <div className="message-tools">
          <button type="button" onClick={() => onCopy?.(message.content)}>
            COPY
          </button>
          {onRegenerate && (
            <button type="button" onClick={onRegenerate}>
              REGENERATE
            </button>
          )}
        </div>
      )}
    </article>
  );
}
