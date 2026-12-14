"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { hasAuthToken } from "@/lib/auth";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    setLoggedIn(hasAuthToken());
  }, []);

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
