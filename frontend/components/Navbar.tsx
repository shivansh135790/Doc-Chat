"use client";

import Link from "next/link";
import { useState } from "react";

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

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
        <a href="#evaluation" onClick={() => setMenuOpen(false)}>Evaluation</a>
        <a href="https://github.com" target="_blank" rel="noreferrer">GitHub</a>
      </nav>
      <div className="nav-actions">
        <Link className="nav-signup" href="/signup">Sign up</Link>
      </div>
    </header>
  );
}
