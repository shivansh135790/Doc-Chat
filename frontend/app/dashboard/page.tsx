"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import UploadBox from "@/components/UploadBox";
import DocumentList from "@/components/DocumentList";
import { ApiError, deleteDocument, DocumentRecord, listDocuments } from "@/lib/api";
import { clearAuthToken, hasAuthToken } from "@/lib/auth";

type LoadState = "loading" | "error" | "ready";

export default function DashboardPage() {
  const router = useRouter();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [pageError, setPageError] = useState("");

  const loadDocuments = useCallback(async () => {
    setState("loading");
    setPageError("");
    try {
      const result = await listDocuments();
      setDocuments(Array.isArray(result) ? result : result.documents);
      setState("ready");
    } catch (error) {
      setPageError(error instanceof ApiError ? error.message : "Something went wrong loading your documents.");
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (!hasAuthToken()) {
      router.replace("/login");
      return;
    }
    void loadDocuments();
  }, [loadDocuments, router]);

  const handleUploaded = useCallback((document: DocumentRecord) => {
    setDocuments((current) => [document, ...current.filter((item) => item.id !== document.id)]);
    setState("ready");
  }, []);

  const handleDelete = useCallback(async (document: DocumentRecord) => {
    await deleteDocument(document.id);
    setDocuments((current) => current.filter((item) => item.id !== document.id));
  }, []);

  function logOut() {
    clearAuthToken();
    router.replace("/login");
  }

  return (
    <>
      <Navbar />
      <main className="dashboard-page">
        <header className="dashboard-heading">
          <div><p className="section-kicker">DOCCHAT / WORKSPACE</p><h1>Your documents.</h1><p>Upload a PDF, then ask it anything.</p></div>
          <div className="dashboard-heading-actions">
            <Link className="button button-primary" href="/dashboard/chat/new" prefetch={true}>Ask a question →</Link>
            <button className="dashboard-logout" type="button" onClick={logOut}>Log out</button>
          </div>
        </header>
        <UploadBox onUploaded={handleUploaded} />
        {pageError && state === "error" && <p className="dashboard-error" role="alert">{pageError}</p>}
        <DocumentList documents={documents} state={state} onRetry={() => void loadDocuments()} onDelete={handleDelete} />
      </main>
    </>
  );
}
