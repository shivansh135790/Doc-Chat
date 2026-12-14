"use client";

import Link from "next/link";
import { useState } from "react";
import { DocumentRecord } from "@/lib/api";

type ListState = "loading" | "error" | "ready";
type DocumentListProps = {
  documents: DocumentRecord[];
  state: ListState;
  onRetry: () => void;
  onDelete: (document: DocumentRecord) => Promise<void>;
};

export default function DocumentList({ documents, state, onRetry, onDelete }: DocumentListProps) {
  const [confirming, setConfirming] = useState<string | number | null>(null);
  const [deleting, setDeleting] = useState<string | number | null>(null);
  const [deleteError, setDeleteError] = useState("");

  async function confirmDelete(document: DocumentRecord) {
    setDeleting(document.id);
    setDeleteError("");
    try {
      await onDelete(document);
      setConfirming(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete document.");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <section className="document-section" aria-labelledby="documents-title">
      <div className="documents-heading"><div><p className="section-kicker">YOUR LIBRARY</p><h2 id="documents-title">Documents</h2></div>{state === "ready" && <span>{String(documents.length).padStart(2, "0")} FILES</span>}</div>
      {state === "loading" && <div className="document-skeletons" aria-label="Loading documents" aria-busy="true">{[1, 2, 3].map((item) => <div className="document-skeleton" key={item}><i /><i /><i /></div>)}</div>}
      {state === "error" && <div className="document-state document-error"><p>Documents could not be loaded.</p><button type="button" onClick={onRetry}>Try again</button></div>}
      {state === "ready" && documents.length === 0 && <div className="document-state document-empty"><p>No documents yet.</p><span>Upload a PDF above to start asking questions.</span></div>}
      {state === "ready" && documents.length > 0 && <div className="document-list">
        {documents.map((document) => <article className="document-row" key={document.id}>
          <div className="document-name">
            <span className="pdf-index">PDF</span>
            <h3>
              {document.status === "READY" ? (
                <Link className="document-title-link" href={`/dashboard/chat/new?doc=${encodeURIComponent(String(document.id))}`} prefetch={true}>{document.filename}</Link>
              ) : (
                document.filename
              )}
            </h3>
          </div>
          <span className="document-pages">{document.page_count == null ? "—" : `${document.page_count} PAGES`}</span>
          <span className={`document-status status-${document.status.toLowerCase()}`}><i />{document.status}</span>
          <div className="document-actions">
            {document.status === "READY" && (
              <Link className="document-chat-link" href={`/dashboard/chat/new?doc=${encodeURIComponent(String(document.id))}`} prefetch={true}>CHAT →</Link>
            )}
            <div className="document-delete">
              {confirming === document.id ? <div className="delete-confirm"><span>DELETE?</span><button type="button" disabled={deleting === document.id} onClick={() => void confirmDelete(document)}>{deleting === document.id ? "WAIT" : "YES"}</button><button type="button" onClick={() => setConfirming(null)}>NO</button></div> : <button type="button" aria-label={`Delete ${document.filename}`} onClick={() => { setDeleteError(""); setConfirming(document.id); }}>DELETE</button>}
            </div>
          </div>
        </article>)}
      </div>}
      {deleteError && <p className="document-delete-error" role="alert">{deleteError}</p>}
    </section>
  );
}
