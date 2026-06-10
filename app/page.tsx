"use client";

import {
  Activity,
  ArrowUp,
  ArrowUpRight,
  Bell,
  FileText,
  Image as ImageIcon,
  LogOut,
  Plus,
  Plug,
  Settings,
  User,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";


type Surface = {
  id: string;
  title: string;
  domain: string;
  dayCount: number;
  score: number;
  streak: number;
};

const starterSurfaces: Surface[] = [
  {
    id: "ownpager-alpha",
    title: "OwnPager",
    domain: "ownpager.app",
    dayCount: 19,
    score: 86,
    streak: 4,
  },
  {
    id: "launch-notes",
    title: "Launch Notes",
    domain: "launch.ownpager.app",
    dayCount: 7,
    score: 74,
    streak: 2,
  },
  {
    id: "growth-map",
    title: "Growth Map",
    domain: "growth.ownpager.app",
    dayCount: 31,
    score: 91,
    streak: 6,
  },
];

const illustrations = ["burst", "cloud", "bolt", "lines"] as const;

function SurfaceIllustration({ variant }: { variant: (typeof illustrations)[number] }) {
  if (variant === "cloud") {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" className="surface-illustration cloud">
        <path d="M30,50 A15,15 0 0,1 30,20 A20,20 0 0,1 65,15 A15,15 0 0,1 80,40 A15,15 0 0,1 70,70 L30,70 A15,15 0 0,1 30,50 Z" />
        <circle cx="35" cy="30" r="2" />
        <circle cx="65" cy="35" r="2" />
      </svg>
    );
  }

  if (variant === "bolt") {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" className="surface-illustration bolt">
        <path d="M55,10 L25,50 L50,55 L40,90 L75,45 L45,40 Z" />
        <path d="M60,15 L30,55 L55,60 L45,95 L80,50 L50,45 Z" />
      </svg>
    );
  }

  if (variant === "lines") {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" className="surface-illustration lines">
        <path d="M10,90 L90,10 M30,90 L90,30 M10,70 L70,10 M50,90 L90,50 M10,50 L50,10" />
        <path d="M20,95 L95,20" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="surface-illustration burst">
      <path d="M50,5 L60,35 L90,25 L75,50 L95,75 L65,70 L55,95 L40,65 L10,80 L25,55 L5,30 L35,40 Z" />
      <path d="M50,15 L58,38 L80,31 L68,50 L85,68 L60,65 L53,82 L42,60 L20,72 L32,54 L17,35 L40,43 Z" />
    </svg>
  );
}

function SurfaceCard({
  surface,
  index,
  selected,
  onSelect,
}: {
  surface: Surface;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const isHero = index === 0;
  const variant = illustrations[index % illustrations.length];

  return (
    <button
      type="button"
      className={isHero ? "surface-card hero-card" : "surface-card"}
      data-selected={selected}
      onClick={onSelect}
    >
      {isHero ? <span className="last-active">Last active</span> : null}
      <div className="surface-card-copy">
        <div className="journey-kicker">
          <span />
          Day {surface.dayCount} of journey
        </div>
        <div className="surface-title-block">
          <h3>{surface.title}</h3>
          <p>{surface.domain}</p>
          <div className="surface-meta">
            <span>{surface.score}/100</span>
            <span>{surface.streak}w streak</span>
          </div>
          {isHero ? (
            <div className="continue-link">
              <ArrowUpRight size={15} strokeWidth={2.5} />
              Continue journey
            </div>
          ) : null}
        </div>
      </div>
      <div className="surface-art">
        <SurfaceIllustration variant={variant} />
      </div>
      {!isHero ? <ArrowUpRight className="card-arrow" size={18} strokeWidth={2.5} /> : null}
    </button>
  );
}

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [surfaces, setSurfaces] = useState(starterSurfaces);
  const [selectedSurfaceId, setSelectedSurfaceId] = useState(starterSurfaces[0]?.id);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAttachmentOpen, setIsAttachmentOpen] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const selectedSurface = useMemo(
    () => surfaces.find((surface) => surface.id === selectedSurfaceId) ?? surfaces[0],
    [selectedSurfaceId, surfaces],
  );

  function createSurface(source?: string) {
    const nextNumber = surfaces.length + 1;
    const trimmed = source?.trim();
    const title = trimmed ? trimmed.replace(/^https?:\/\//, "").replace(/^www\./, "") : `My ${nextNumber} Surface`;
    const surface: Surface = {
      id: `surface-${Date.now()}`,
      title: title.split(/[/?#]/)[0] || `My ${nextNumber} Surface`,
      domain: title.includes(".") ? title.split(/[/?#]/)[0] : "untitled.surface",
      dayCount: 1,
      score: 68 + (nextNumber % 20),
      streak: 1,
    };

    setSurfaces((current) => [surface, ...current]);
    setSelectedSurfaceId(surface.id);
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    <main className="home-shell">
      <header className="top-nav">
        <button type="button" className="brand" aria-label="OwnPager home">
          OwnPager.
        </button>

        <div className="profile-menu">
          <Link href="/verify" className="verify-nav-link">
            <Activity size={15} />
            Token Verifier
          </Link>
          <button
            type="button"
            className="avatar"
            aria-label="Open account menu"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen((open) => !open)}
          />

          {isMenuOpen ? (
            <div className="menu-popover">
              <div className="menu-user">
                <strong>Alen Joseph</strong>
                <span>alen@ownpager.app</span>
              </div>
              <button type="button">
                <User size={16} />
                Profile
              </button>
              <button type="button">
                <Settings size={16} />
                Settings
              </button>
              <button type="button">
                <Plug size={16} />
                Connectors
              </button>
              <button type="button" className="danger">
                <LogOut size={16} />
                Sign Out
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <section className="hero-search" aria-label="Start your journey">
        <h1>
          Start your <em>journey.</em>
        </h1>

        <div className="composer">
          <textarea
            ref={inputRef}
            value={query}
            rows={1}
            placeholder="Want to start a new surface journey..."
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (query.trim()) createSurface(query);
              }
            }}
          />

          <div className="composer-controls">
            <div className="attachment-wrap">
              <button
                type="button"
                className="icon-button"
                aria-label="Add context or file"
                aria-expanded={isAttachmentOpen}
                onClick={() => setIsAttachmentOpen((open) => !open)}
              >
                <Plus size={19} strokeWidth={2.5} />
              </button>
              {isAttachmentOpen ? (
                <div className="attachment-popover">
                  <button type="button" onClick={() => setIsAttachmentOpen(false)}>
                    <FileText size={16} />
                    Upload PDF or Doc
                  </button>
                  <button type="button" onClick={() => setIsAttachmentOpen(false)}>
                    <ImageIcon size={16} />
                    Upload Image
                  </button>
                </div>
              ) : null}
            </div>

            <div className="submit-row">
              <span>Enter to chat</span>
              <button
                type="button"
                className="submit-button"
                aria-label="Start journey"
                disabled={!query.trim()}
                onClick={() => createSurface(query)}
              >
                <ArrowUp size={17} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="surface-section" aria-label="Your surfaces">
        <div className="section-header">
          <div>
            <p>Logged-in Home</p>
            <h2>Your Surfaces</h2>
          </div>
          <div className="status-pill">
            <Bell size={14} />
            {selectedSurface?.title ?? "No surface"} active
          </div>
        </div>

        <div className="surface-grid">
          {surfaces.map((surface, index) => (
            <SurfaceCard
              key={surface.id}
              surface={surface}
              index={index}
              selected={surface.id === selectedSurfaceId}
              onSelect={() => setSelectedSurfaceId(surface.id)}
            />
          ))}
        </div>
      </section>
    </main>
  );
}
