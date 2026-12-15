"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, FeedbackKind, submitFeedback } from "@/lib/api";

export default function FooterSupportFeedback() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("feedback");
  const [email, setEmail] = useState("");
  const [rating, setRating] = useState<number | null>(5);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const messageRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => {
      messageRef.current?.focus();
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function openModal(initialKind: FeedbackKind, button: HTMLButtonElement) {
    triggerRef.current = button;
    setKind(initialKind);
    setError("");
    setSubmitted(false);
    setOpen(true);
  }

  function closeModal() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setError("Please enter at least 5 characters.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      await submitFeedback({
        kind,
        email: email.trim() || null,
        message: trimmed,
        rating: kind === "feedback" ? rating : null,
      });
      setSubmitted(true);
      setMessage("");
    } catch (submitError) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : "Could not send right now. Please try again or open a GitHub issue.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="footer-links" aria-label="Support and feedback">
        <button
          type="button"
          className="footer-link-btn"
          onClick={(e) => openModal("support", e.currentTarget)}
        >
          SUPPORT
        </button>
        <i aria-hidden="true" />
        <button
          type="button"
          className="footer-link-btn"
          onClick={(e) => openModal("feedback", e.currentTarget)}
        >
          FEEDBACK
        </button>
        <i aria-hidden="true" />
        <a
          className="footer-link-btn"
          href="https://github.com/zaptox369/Doc-Chat/issues"
          target="_blank"
          rel="noreferrer"
        >
          GITHUB ISSUES
        </a>
      </div>

      {open && typeof document !== "undefined" && createPortal((
        <div
          className="feedback-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <section
            className="feedback-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-dialog-title"
          >
            <div className="feedback-modal-head">
              <div>
                <p className="section-kicker">DOCCHAT / {kind.toUpperCase()}</p>
                <h3 id="feedback-dialog-title">
                  {kind === "support" ? "How can we help?" : "Share your feedback."}
                </h3>
              </div>
              <button
                type="button"
                className="feedback-close"
                aria-label="Close dialog"
                onClick={closeModal}
              >
                ×
              </button>
            </div>

            <div className="feedback-tabs" role="tablist" aria-label="Inquiry type">
              <button
                type="button"
                role="tab"
                aria-selected={kind === "support"}
                className={kind === "support" ? "is-active" : ""}
                onClick={() => {
                  setKind("support");
                  setError("");
                  setSubmitted(false);
                }}
              >
                SUPPORT
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={kind === "feedback"}
                className={kind === "feedback" ? "is-active" : ""}
                onClick={() => {
                  setKind("feedback");
                  setError("");
                  setSubmitted(false);
                }}
              >
                FEEDBACK
              </button>
            </div>

            {submitted ? (
              <div className="feedback-success" role="status">
                <p>Received — thank you for helping improve DocChat.</p>
                <div className="feedback-success-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={closeModal}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setSubmitted(false)}
                  >
                    Send another
                  </button>
                </div>
              </div>
            ) : (
              <form className="feedback-form" onSubmit={handleSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="feedback-email">Email (optional)</label>
                  <input
                    id="feedback-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com (optional)"
                    autoComplete="email"
                  />
                </div>

                {kind === "feedback" && (
                  <div className="auth-field">
                    <span className="feedback-rating-label">Rating</span>
                    <div className="feedback-rating" role="group" aria-label="Rate DocChat from 1 to 5">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={rating === value}
                          className={rating === value ? "is-selected" : ""}
                          onClick={() => setRating(value)}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="auth-field">
                  <label htmlFor="feedback-message">
                    {kind === "support" ? "Describe the issue or question" : "What worked well or could be better?"}
                  </label>
                  <textarea
                    ref={messageRef}
                    id="feedback-message"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    required
                    placeholder={
                      kind === "support"
                        ? "Tell us what happened and which page you were on..."
                        : "Share suggestions, bugs, or ideas..."
                    }
                  />
                </div>

                {error && (
                  <p className="field-error" role="alert">
                    {error}
                  </p>
                )}

                <div className="feedback-submit-row">
                  <button type="submit" className="auth-submit" disabled={submitting}>
                    {submitting
                      ? "Sending…"
                      : kind === "support"
                        ? "Send support request"
                        : "Submit feedback"}
                  </button>
                  <a
                    className="feedback-issue-link"
                    href="https://github.com/zaptox369/Doc-Chat/issues"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Report bug on GitHub →
                  </a>
                </div>
              </form>
            )}
          </section>
        </div>
      ), document.body)}
    </>
  );
}
