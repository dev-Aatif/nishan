import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FastForward, Play } from 'lucide-react';

export const ONBOARDING_KEY = 'nishan_80s_onboarded_v1';

interface TrackSpec {
  code: string;
  title: string;
  headline: string;
  body: string;
  badge: string;
}

const TRACKS: TrackSpec[] = [
  {
    code: 'TRK 01',
    title: 'Insert Tape',
    headline: 'Load any screenshot straight from memory',
    body: 'Press Cmd or Ctrl + V anywhere, drop a PNG or JPEG onto the deck, or load the built-in receipt or real photo samples. Everything runs offline inside your browser.',
    badge: 'Input: Clipboard or drop',
  },
  {
    code: 'TRK 02',
    title: 'Scramble Signal',
    headline: 'Mask secrets across five destructive modes',
    body: 'Drag across API keys, database URLs, emails, or IPs. Switch instantly between Pixelate, Blur, Solid Blackout, Static Noise, or REDACTED Stamp.',
    badge: 'Scramble: 5 modes',
  },
  {
    code: 'TRK 03',
    title: 'Wipe Tracks',
    headline: 'Strip hidden EXIF, GPS, and file tags',
    body: 'Inspect embedded PNG, JPEG, and WebP metadata in the side rack before you share. Copy PNG or Download re-encodes fresh pixels with zero hidden headers.',
    badge: 'Output: Clean PNG',
  },
];

function TrackArtwork({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg
        viewBox="0 0 320 148"
        className="nishan-crt-svg"
        role="img"
        aria-label="80s cassette tape illustration"
      >
        <rect
          x="24"
          y="16"
          width="272"
          height="116"
          rx="8"
          fill="var(--crt-bezel)"
          stroke="var(--crt-phosphor)"
          strokeWidth="2"
        />
        <rect
          x="44"
          y="30"
          width="232"
          height="52"
          rx="4"
          fill="var(--crt-screen)"
          stroke="var(--crt-amber)"
          strokeWidth="1.5"
        />
        <circle cx="106" cy="56" r="16" fill="none" stroke="var(--crt-phosphor)" strokeWidth="2" />
        <circle cx="106" cy="56" r="6" fill="var(--crt-amber)" />
        <circle cx="214" cy="56" r="16" fill="none" stroke="var(--crt-phosphor)" strokeWidth="2" />
        <circle cx="214" cy="56" r="6" fill="var(--crt-amber)" />
        <rect
          x="130"
          y="46"
          width="60"
          height="20"
          rx="2"
          fill="var(--crt-bezel)"
          stroke="var(--crt-muted)"
          strokeWidth="1.5"
        />
        <line x1="138" y1="56" x2="182" y2="56" stroke="var(--crt-phosphor)" strokeWidth="2" />
        <polygon
          points="72,132 88,100 232,100 248,132"
          fill="var(--crt-screen)"
          stroke="var(--crt-phosphor)"
          strokeWidth="1.5"
        />
        <circle cx="104" cy="118" r="4" fill="var(--crt-amber)" />
        <circle cx="216" cy="118" r="4" fill="var(--crt-amber)" />
      </svg>
    );
  }

  if (index === 1) {
    return (
      <svg
        viewBox="0 0 320 148"
        className="nishan-crt-svg"
        role="img"
        aria-label="80s CRT redaction bars illustration"
      >
        <rect
          x="24"
          y="16"
          width="272"
          height="116"
          rx="6"
          fill="var(--crt-bezel)"
          stroke="var(--crt-phosphor)"
          strokeWidth="2"
        />
        <line x1="44" y1="42" x2="152" y2="42" stroke="var(--crt-muted)" strokeWidth="3" />
        <rect x="164" y="32" width="112" height="20" rx="2" fill="var(--crt-amber)" />
        <line x1="44" y1="74" x2="124" y2="74" stroke="var(--crt-muted)" strokeWidth="3" />
        <rect
          x="136"
          y="64"
          width="140"
          height="20"
          rx="2"
          fill="var(--crt-screen)"
          stroke="var(--crt-red)"
          strokeWidth="2"
        />
        <line x1="146" y1="74" x2="266" y2="74" stroke="var(--crt-red)" strokeWidth="2" strokeDasharray="6 4" />
        <line x1="44" y1="106" x2="180" y2="106" stroke="var(--crt-muted)" strokeWidth="3" />
        <rect x="192" y="96" width="84" height="20" rx="2" fill="var(--crt-phosphor)" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 320 148"
      className="nishan-crt-svg"
      role="img"
      aria-label="80s clean signal shield illustration"
    >
      <rect
        x="24"
        y="16"
        width="272"
        height="116"
        rx="6"
        fill="var(--crt-bezel)"
        stroke="var(--crt-phosphor)"
        strokeWidth="2"
      />
      <path
        d="M 42 76 L 78 76 L 94 42 L 112 108 L 128 58 L 144 76 L 278 76"
        fill="none"
        stroke="var(--crt-phosphor)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="44" y="28" width="64" height="12" rx="2" fill="var(--crt-amber)" />
      <rect x="116" y="28" width="52" height="12" rx="2" fill="var(--crt-red)" />
      <line x1="112" y1="24" x2="172" y2="44" stroke="var(--crt-ink)" strokeWidth="2" />
      <rect
        x="188"
        y="94"
        width="88"
        height="22"
        rx="3"
        fill="var(--crt-screen)"
        stroke="var(--crt-phosphor)"
        strokeWidth="1.5"
      />
      <circle cx="204" cy="105" r="4" fill="var(--crt-phosphor)" />
      <line x1="216" y1="105" x2="264" y2="105" stroke="var(--crt-phosphor)" strokeWidth="2" />
    </svg>
  );
}

interface RetroOnboardingProps {
  onComplete: () => void;
}

export const RetroOnboarding: React.FC<RetroOnboardingProps> = ({ onComplete }) => {
  const [trackIndex, setTrackIndex] = useState(0);
  const current = TRACKS[trackIndex] ?? TRACKS[0];
  const isFirst = trackIndex === 0;
  const isLast = trackIndex === TRACKS.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onComplete();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) onComplete();
        else setTrackIndex((i) => Math.min(TRACKS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTrackIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLast, onComplete]);

  return (
    <main className="nishan-retro-wrap" aria-label="Nishan 1984 onboarding deck">
      <div className="nishan-crt-chassis">
        {/* Hardware Bezel Header */}
        <div className="nishan-crt-bezel-bar">
          <span className="nishan-crt-readout">CH-03</span>
          <span className="nishan-crt-model">Nishan MK-84</span>
          <span className="nishan-crt-rec">
            <span className="nishan-rec-dot" aria-hidden="true" />
            <span className="nishan-crt-readout">REC 1984</span>
          </span>
        </div>

        {/* Recessed Phosphor CRT Screen */}
        <div className="nishan-crt-screen">
          <div className="nishan-crt-tracks" role="tablist" aria-label="Onboarding tracks">
            {TRACKS.map((trk, idx) => (
              <button
                key={trk.code}
                type="button"
                role="tab"
                aria-selected={idx === trackIndex}
                className={`nishan-crt-tab ${idx === trackIndex ? 'is-active' : ''}`}
                onClick={() => setTrackIndex(idx)}
              >
                <span className="nishan-crt-readout">{trk.code}</span>
                <span>{trk.title}</span>
              </button>
            ))}
          </div>

          <div className="nishan-crt-stage">
            <div className="nishan-crt-art">
              <TrackArtwork index={trackIndex} />
            </div>

            <div className="nishan-crt-copy">
              <span className="nishan-crt-badge">{current.badge}</span>
              <h1 className="nishan-crt-headline">{current.headline}</h1>
              <p className="nishan-crt-body">{current.body}</p>
            </div>
          </div>
        </div>

        {/* Tactile Cassette Deck Transport Footer */}
        <div className="nishan-deck-controls">
          <button
            type="button"
            className="nishan-deck-btn"
            onClick={onComplete}
          >
            <FastForward size={14} />
            <span>Skip intro</span>
          </button>

          <div className="nishan-deck-right">
            <button
              type="button"
              className="nishan-deck-btn"
              disabled={isFirst}
              onClick={() => setTrackIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={14} />
              <span>Rewind</span>
            </button>

            <button
              type="button"
              className="nishan-deck-btn nishan-deck-play"
              onClick={() => {
                if (isLast) onComplete();
                else setTrackIndex((i) => Math.min(TRACKS.length - 1, i + 1));
              }}
            >
              {isLast ? <Play size={14} /> : <ChevronRight size={14} />}
              <span>{isLast ? 'Enter Studio' : 'Next Track'}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};
