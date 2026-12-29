import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface ScrollOrbProps {
  onOpenStudio: () => void;
}

/**
 * Lightweight, GPU-composited interactive orb that smoothly follows scroll progress
 * from the hero all the way down to the footer without WebGL overhead.
 */
export function ScrollOrb({ onOpenStudio }: ScrollOrbProps) {
  const [progress, setProgress] = useState(0);
  const [activeSection, setActiveSection] = useState('Top');
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const sections = [
      { id: 'top', label: 'Hero' },
      { id: 'workflow', label: 'Workflow' },
      { id: 'capabilities', label: 'Engine' },
      { id: 'presets', label: 'Presets' },
    ];

    let rafId = 0;
    const update = () => {
      const scrollTop = window.scrollY;
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const nextProgress = Math.max(0, Math.min(1, scrollTop / docHeight));
      setProgress(nextProgress);

      let current = 'Top';
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= window.innerHeight * 0.45) {
            current = s.label;
          }
        }
      }
      if (nextProgress > 0.94) current = 'Footer';
      setActiveSection(current);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const nearBottom = progress > 0.85;
  const pct = Math.round(progress * 100);
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  // Subtle vertical drift tracking scroll position along right viewport rail
  const travelVh = 14 + progress * 64;

  const handleClick = () => {
    if (nearBottom) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollBy({ top: Math.round(window.innerHeight * 0.78), behavior: 'smooth' });
    }
  };

  return (
    <div
      className="fixed right-4 sm:right-6 z-40 pointer-events-auto transition-transform duration-300 ease-out"
      style={{
        top: 0,
        transform: `translate3d(0, ${travelVh}vh, 0)`,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative flex items-center gap-2.5 orb-gentle-float">
        {/* Quiet label tooltip shown on hover */}
        <div
          className={`hidden sm:flex items-center gap-2 rounded-lg border border-[#232c3b] bg-[#11161f]/95 px-2.5 py-1.5 text-xs text-[#e2e8f0] whitespace-nowrap transition-all duration-200 ${
            hovered ? 'opacity-100 translate-x-0 pointer-events-auto' : 'opacity-0 translate-x-2 pointer-events-none'
          }`}
        >
          <span className="font-mono text-[11px] text-[#60a5fa] tabular-nums">{pct}%</span>
          <span aria-hidden="true" className="text-[#334155]">·</span>
          <span>{activeSection}</span>
          <button
            type="button"
            onClick={onOpenStudio}
            className="ml-1 text-[11px] font-semibold text-[#60a5fa] hover:text-[#93c5fd] cursor-pointer"
          >
            Studio
          </button>
        </div>

        {/* Interactive Progress Orb */}
        <button
          type="button"
          onClick={handleClick}
          aria-label={nearBottom ? 'Scroll back to top' : `Scroll down (${pct}% through page)`}
          title={nearBottom ? 'Back to top' : `${activeSection} · ${pct}%`}
          className="group relative w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#3b82f6] transition-transform duration-200 hover:scale-105 active:scale-95"
        >
          {/* Soft ambient halo */}
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,rgba(96,165,250,0.42),rgba(59,130,246,0.16)_52%,rgba(17,22,31,0.92)_100%)] border border-[#3b82f6]/40 shadow-[0_8px_28px_rgba(37,99,235,0.28)]"
          />

          {/* Scroll Progress Ring SVG */}
          <svg
            className="relative w-12 h-12 sm:w-14 sm:h-14 -rotate-90"
            viewBox="0 0 52 52"
            aria-hidden="true"
          >
            <circle
              cx="26"
              cy="26"
              r={radius}
              fill="none"
              stroke="rgba(148,163,184,0.18)"
              strokeWidth="2.2"
            />
            <circle
              cx="26"
              cy="26"
              r={radius}
              fill="none"
              stroke="#60a5fa"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 120ms linear' }}
            />
          </svg>

          {/* Center Core Icon */}
          <span className="absolute inset-0 flex items-center justify-center text-[#dbeafe]">
            {nearBottom ? (
              <ArrowUp className="w-4 h-4 transition-transform group-hover:-translate-y-0.5" />
            ) : (
              <ArrowDown className="w-4 h-4 transition-transform group-hover:translate-y-0.5" />
            )}
          </span>
        </button>
      </div>
    </div>
  );
}
