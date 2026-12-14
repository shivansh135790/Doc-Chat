"use client";

import { useEffect } from "react";
import Link from "next/link";

const RELOAD_FLAG_KEY = "docchat-chunk-reload";

export default function ChatError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const message = error?.message ?? "";
    const isChunkError =
      error?.name === "ChunkLoadError" ||
      /loading chunk|chunkloaderror|failed to fetch dynamically imported module/i.test(message);

    if (!isChunkError) return;

    try {
      const alreadyReloaded = window.sessionStorage.getItem(RELOAD_FLAG_KEY);
      if (!alreadyReloaded) {
        window.sessionStorage.setItem(RELOAD_FLAG_KEY, "1");
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage errors in restricted browser contexts.
    }
  }, [error]);

  const errorMessage = error?.message?.trim() || "An unexpected client error occurred.";

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="chat-error-title">
        <p className="section-kicker">DOCCHAT / CHAT RECOVERY</p>
        <h1 id="chat-error-title">Chat hit a snag.</h1>
        <p className="auth-description">
          A client error interrupted loading this chat view. Reloading usually resolves stale deployments.
        </p>
        <p className="field-error" role="alert" style={{ marginBottom: "24px" }}>
          {errorMessage}
        </p>
        <div className="dashboard-heading-actions" style={{ marginBottom: "20px" }}>
          <button
            type="button"
            className="auth-submit"
            style={{ padding: "0 18px" }}
            onClick={() => window.location.reload()}
          >
            Reload chat
          </button>
          <button
            type="button"
            className="dashboard-logout"
            style={{ minHeight: "48px", padding: "0 18px" }}
            onClick={() => reset()}
          >
            Try again
          </button>
        </div>
        <p className="auth-switch" style={{ marginTop: 0 }}>
          <Link href="/dashboard">Back to documents</Link>
        </p>
      </section>
    </main>
  );
}
