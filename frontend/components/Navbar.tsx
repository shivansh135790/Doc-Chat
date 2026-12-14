"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { hasAuthToken } from "@/lib/auth";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    setLoggedIn(hasAuthToken());
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggleTheme() {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      window.localStorage.setItem("docchat-theme", nextDark ? "dark" : "light");
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  return (
    <header className="site-nav">
      <Link className="nav-brand" href="/" aria-label="DocChat home">
        DocChat<span>.</span>
      </Link>
      <button
        className="nav-menu-toggle"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="primary-navigation"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span /><span />
      </button>
      <nav id="primary-navigation" className={`nav-links${menuOpen ? " is-open" : ""}`} aria-label="Primary navigation">
        <Link href="/how-it-works" onClick={() => setMenuOpen(false)}>How it works</Link>
        <Link href="/evaluation" onClick={() => setMenuOpen(false)}>Evaluation</Link>
        <a href="https://github.com/zaptox369/Doc-Chat" target="_blank" rel="noreferrer">GitHub</a>
      </nav>
      <div className="nav-actions">
        <button
          type="button"
          className="nav-theme-toggle"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
          {isDark ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
        {loggedIn ? (
          <>
            <Link className="nav-signup" href="/dashboard">Dashboard</Link>
            <Link className="nav-signup nav-chat-cta" href="/dashboard/chat/new" prefetch={true}>Chat</Link>
          </>
        ) : (
          <Link className="nav-signup" href="/signup">Sign up</Link>
        )}
      </div>
    </header>
  );
}
