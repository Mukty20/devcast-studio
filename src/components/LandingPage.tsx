import { useState } from 'react';
import { ArrowRight, Code2, Layers, Sparkles } from 'lucide-react';
import { ScrollOrb } from './ScrollOrb';

interface LandingPageProps {
  savedCount: number;
  isSignedIn: boolean;
  userEmail?: string | null;
  watermark: string;
  onUpdateWatermark: (value: string) => void;
  onSignIn: () => Promise<void>;
  onOpenStudio: () => void;
  onOpenLibrary: () => void;
  onTryAsGuest: () => void;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Paste a topic or script',
    desc: 'Drop in raw notes, a changelog, or a full .srt/.txt script. The planner breaks it into timed vertical beats.',
  },
  {
    num: '02',
    title: 'Mix visuals, motion, and code',
    desc: 'Pair AI visuals with five procedural motion graphics presets and crisp syntax-styled code cards on one timeline.',
  },
  {
    num: '03',
    title: 'Layer voiceover and beat',
    desc: 'Attach narration, pick a soundtrack, and let auto-ducking balance music underneath your voice automatically.',
  },
  {
    num: '04',
    title: 'Export phone-ready MP4',
    desc: 'Render H.264/AAC MP4 at 720p, 1080p, or 4K with faststart metadata so clips open directly in Phone Gallery and Reels.',
  },
];

const MOTION_PRESETS = [
  { id: 'kinetic-title', name: 'Kinetic Title', use: 'Hooks and bold opening lines' },
  { id: 'stat-counter', name: 'Stat Counter', use: 'Animated metrics and growth rings' },
  { id: 'step-flow', name: 'Step Flow', use: 'Numbered 3-step explanations' },
  { id: 'node-network', name: 'Node Network', use: 'Connected systems and APIs' },
  { id: 'audio-pulse', name: 'Audio Pulse', use: 'Voiceover reveals and beats' },
];

type PreviewMode = 'motion' | 'code' | 'story';

export function LandingPage({
  savedCount,
  isSignedIn,
  userEmail,
  watermark,
  onUpdateWatermark,
  onSignIn,
  onOpenStudio,
  onOpenLibrary,
  onTryAsGuest,
}: LandingPageProps) {
  const [previewMode, setPreviewMode] = useState<PreviewMode>('motion');
  const [signingIn, setSigningIn] = useState(false);

  const handleSignInClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0e14] text-[#f1f5f9] flex flex-col relative">
      {/* Lightweight Scroll-Following Interactive Orb */}
      <ScrollOrb onOpenStudio={onOpenStudio} />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#232c3b] bg-[#0a0e14]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#f1f5f9] whitespace-nowrap shrink-0"
          >
            DevCast Studio
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#94a3b8]">
            <a href="#workflow" className="hover:text-[#f1f5f9] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#capabilities" className="hover:text-[#f1f5f9] transition-colors whitespace-nowrap shrink-0">
              Engine
            </a>
            <a href="#presets" className="hover:text-[#f1f5f9] transition-colors whitespace-nowrap shrink-0">
              Motion Presets
            </a>
            <button
              type="button"
              onClick={onOpenLibrary}
              className="hover:text-[#f1f5f9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Library
            </button>
          </nav>

          {isSignedIn ? (
            <button
              type="button"
              onClick={onOpenStudio}
              className="px-4 py-2 rounded-lg bg-[#3b82f6] hover:bg-[#60a5fa] text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Studio
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSignInClick()}
              disabled={signingIn}
              className="px-4 py-2 rounded-lg bg-[#3b82f6] hover:bg-[#60a5fa] text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {signingIn ? 'Signing in...' : 'Sign up'}
            </button>
          )}
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-medium tracking-wide text-[#60a5fa]">
                Short-form vertical video workspace
              </p>

              <h1 className="font-display text-[clamp(2.35rem,4.4vw,3.65rem)] font-bold leading-[1.06] tracking-tight text-[#f1f5f9]">
                From raw script to finished 9:16 video in one room.
              </h1>

              <p className="text-base leading-relaxed text-[#94a3b8] max-w-[48ch]">
                Mix animated motion graphics with code cards and AI visuals, balance narration over music, add your own watermark, and export H.264 MP4 files ready for any phone.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                {isSignedIn ? (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#3b82f6] hover:bg-[#60a5fa] text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Open Studio
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSignInClick()}
                      disabled={signingIn}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#3b82f6] hover:bg-[#60a5fa] text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {signingIn ? 'Connecting Google...' : 'Sign up with Google'}
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={onTryAsGuest}
                      className="px-4 py-3 rounded-lg border border-[#232c3b] bg-[#11161f] hover:border-[#3b82f6]/60 text-sm font-medium text-[#e2e8f0] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Try without signing up
                    </button>
                  </>
                )}
              </div>

              <p className="text-xs text-[#64748b]">
                {isSignedIn
                  ? `Signed in${userEmail ? ` as ${userEmail}` : ''} · Cloud drafts enabled (${savedCount} saved).`
                  : 'Test every editor tool right away. Sign up with Google anytime to save drafts to the cloud.'}
              </p>

              <div className="pt-5 border-t border-[#232c3b] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748b] font-mono">
                <span>9:16 H.264 MP4</span>
                <span aria-hidden="true">·</span>
                <span>720p / 1080p / 4K</span>
                <span aria-hidden="true">·</span>
                <span>Custom watermark</span>
              </div>
            </div>

            {/* Lightweight Interactive 9:16 Preview Showcase */}
            <div className="lg:col-span-6 flex flex-col items-center">
              <div className="w-full max-w-[340px] rounded-2xl border border-[#232c3b] bg-[#11161f] p-4 space-y-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
                {/* Mode switcher */}
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#232c3b] bg-[#0a0e14] p-1">
                  {([
                    { id: 'motion', label: 'Motion', icon: Sparkles },
                    { id: 'code', label: 'Code', icon: Code2 },
                    { id: 'story', label: 'Story', icon: Layers },
                  ] as const).map((m) => {
                    const Icon = m.icon;
                    const active = previewMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPreviewMode(m.id)}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#3b82f6] text-white'
                            : 'text-[#94a3b8] hover:text-[#f1f5f9]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Live 9:16 Frame */}
                <div className="relative aspect-9/16 w-full rounded-xl overflow-hidden border border-[#232c3b] bg-[radial-gradient(circle_at_50%_30%,#172554_0%,#0a0e14_75%)] p-5 flex flex-col justify-between">
                  {/* Top progress bar & watermark preview */}
                  <div className="space-y-3">
                    <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full w-2/3 rounded-full bg-[#3b82f6]" />
                    </div>
                    {watermark.trim() && (
                      <div className="inline-flex items-center rounded-full border border-white/15 bg-[#0a0e14]/75 px-3 py-1 font-mono text-[11px] font-semibold text-[#e2e8f0]">
                        {watermark.trim()}
                      </div>
                    )}
                  </div>

                  {/* Dynamic center content */}
                  {previewMode === 'motion' && (
                    <div className="my-auto flex flex-col items-center text-center gap-4">
                      <div className="w-28 h-28 rounded-full border-[5px] border-[#3b82f6]/30 flex items-center justify-center relative">
                        <div className="absolute inset-0 rounded-full border-[5px] border-t-[#60a5fa] border-r-[#60a5fa] border-b-transparent border-l-transparent rotate-45" />
                        <div className="flex items-end gap-1.5 h-10">
                          {[24, 38, 28, 40, 22, 34].map((h, i) => (
                            <span
                              key={i}
                              className="w-1.5 rounded-full bg-[#60a5fa]"
                              style={{ height: `${h}px`, opacity: 0.7 + (i % 3) * 0.12 }}
                            />
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="font-display text-xl font-bold text-[#f1f5f9]">Build in 9:16</p>
                        <p className="text-xs text-[#94a3b8] mt-1">Five animated storytelling presets</p>
                      </div>
                    </div>
                  )}

                  {previewMode === 'code' && (
                    <div className="my-auto rounded-lg border border-[#232c3b] bg-[#0a0e14]/90 p-3.5 font-mono text-[11px] leading-relaxed">
                      <p className="text-[#64748b]">// phone-ready export</p>
                      <p className="text-[#60a5fa] mt-1">export const video = {'{'}</p>
                      <p className="text-[#e2e8f0] pl-3">codec: &apos;h264/aac&apos;,</p>
                      <p className="text-[#e2e8f0] pl-3">size: &apos;1080×1920&apos;,</p>
                      <p className="text-[#93c5fd] pl-3">fps: 60,</p>
                      <p className="text-[#60a5fa]">{'};'}</p>
                    </div>
                  )}

                  {previewMode === 'story' && (
                    <div className="my-auto space-y-2.5">
                      {[
                        '01 · Hook & Angle',
                        '02 · Timed Visual Beats',
                        '03 · Voiceover + Auto-Duck',
                        '04 · Universal MP4',
                      ].map((label, idx) => (
                        <div
                          key={label}
                          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                            idx === 1
                              ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#dbeafe]'
                              : 'border-[#232c3b] bg-[#0a0e14]/80 text-[#cbd5e1]'
                          }`}
                        >
                          {label}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bottom caption preview */}
                  <div className="rounded-lg border border-white/10 bg-[#11161f]/90 px-3 py-2 text-center">
                    <p className="font-display text-sm font-bold text-[#f1f5f9]">
                      {previewMode === 'motion'
                        ? 'Your story, in motion'
                        : previewMode === 'code'
                          ? 'Clean syntax cards'
                          : 'Tap preview to play'}
                    </p>
                  </div>
                </div>

                {/* Live Watermark Try-Out Input */}
                <div className="flex items-center gap-2 rounded-lg border border-[#232c3b] bg-[#0a0e14] px-3 py-2 text-xs">
                  <span className="text-[#94a3b8] whitespace-nowrap shrink-0">Your watermark</span>
                  <input
                    type="text"
                    value={watermark}
                    maxLength={28}
                    onChange={(e) => onUpdateWatermark(e.target.value)}
                    placeholder="your_handle"
                    aria-label="Preview your custom watermark"
                    className="flex-1 min-w-0 bg-transparent text-[#f1f5f9] placeholder:text-[#64748b] font-mono text-xs focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Proof Strip */}
        <section className="border-y border-[#232c3b] bg-[#11161f]">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="font-mono text-xl font-semibold text-[#f1f5f9] tabular-nums">5</p>
              <p className="text-xs text-[#94a3b8] mt-1">Procedural motion presets built into the canvas engine</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-[#f1f5f9] tabular-nums">30 / 60 fps</p>
              <p className="text-xs text-[#94a3b8] mt-1">Timer-driven export loop with zero mid-video freeze</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-[#f1f5f9] tabular-nums">H.264 / AAC</p>
              <p className="text-xs text-[#94a3b8] mt-1">Universal MP4 faststart playable in any phone gallery</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-[#f1f5f9] tabular-nums">Custom</p>
              <p className="text-xs text-[#94a3b8] mt-1">Set or hide your own creator watermark on any video</p>
            </div>
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="max-w-7xl mx-auto px-5 sm:px-8 py-16 lg:py-20">
          <div className="max-w-xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#f1f5f9]">
              Four steps, zero tab hunting
            </h2>
            <p className="text-sm sm:text-base text-[#94a3b8] mt-2 leading-relaxed">
              The studio puts a focused scene inspector, a horizontal timeline, and a tap-to-play 9:16 stage on one screen.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px bg-[#232c3b] border border-[#232c3b] rounded-xl overflow-hidden">
            {WORKFLOW_STEPS.map((item) => (
              <article key={item.num} className="bg-[#11161f] p-6 space-y-3">
                <p className="font-mono text-xs text-[#60a5fa] tabular-nums">{item.num}</p>
                <h3 className="font-display text-base font-semibold text-[#f1f5f9]">{item.title}</h3>
                <p className="text-sm text-[#94a3b8] leading-relaxed">{item.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Asymmetric Capabilities Bento */}
        <section id="capabilities" className="max-w-7xl mx-auto px-5 sm:px-8 pb-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-xl border border-[#232c3b] bg-[#11161f] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f1f5f9]">
                  Built for phone playback, not just desktop players
                </h2>
                <p className="text-sm sm:text-base text-[#94a3b8] mt-2 leading-relaxed max-w-[58ch]">
                  Browser recordings often default to WebM files that only open inside VLC. DevCast includes a server-side chunked FFmpeg converter that outputs H.264 MP4 with moov faststart so you can download straight to your phone and post anywhere manually.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-4 border-t border-[#232c3b] text-xs font-mono text-[#94a3b8]">
                <span>720×1280 HD</span>
                <span aria-hidden="true">·</span>
                <span>1080×1920 Full HD</span>
                <span aria-hidden="true">·</span>
                <span>2160×3840 4K</span>
                <span aria-hidden="true">·</span>
                <span>Auto-ducked audio mix</span>
              </div>
            </div>

            <div className="rounded-xl border border-[#232c3b] bg-[#11161f] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <h2 className="font-display text-xl font-bold text-[#f1f5f9]">
                  Cloud drafts &amp; instant replay
                </h2>
                <p className="text-sm text-[#94a3b8] mt-2 leading-relaxed">
                  Test the full studio as a guest immediately, or sign in with Google to save drafts, switch between multiple videos, and sync your scene plans across devices.
                </p>
              </div>

              <button
                type="button"
                onClick={isSignedIn ? onOpenLibrary : () => void handleSignInClick()}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#60a5fa] hover:text-[#93c5fd] transition-colors cursor-pointer self-start"
              >
                {isSignedIn ? 'Open your library' : 'Sign up to save drafts'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Motion Presets List */}
        <section id="presets" className="max-w-7xl mx-auto px-5 sm:px-8 pb-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f1f5f9]">
                Five built-in motion graphics presets
              </h2>
              <p className="text-sm text-[#94a3b8] mt-1">
                Every preset stays safely above your captions bar and scales cleanly to 4K.
              </p>
            </div>
            <button
              type="button"
              onClick={onTryAsGuest}
              className="text-sm font-medium text-[#cbd5e1] hover:text-white underline underline-offset-4 decoration-[#313d50] hover:decoration-[#3b82f6] transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              Try them in the editor
            </button>
          </div>

          <div className="border-t border-[#232c3b]">
            {MOTION_PRESETS.map((p, idx) => (
              <div
                key={p.id}
                className="py-4 border-b border-[#232c3b] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-baseline gap-4 min-w-0">
                  <span className="font-mono text-xs text-[#64748b] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="font-display text-base font-semibold text-[#f1f5f9]">
                    {p.name}
                  </span>
                </div>
                <span className="text-sm text-[#94a3b8] sm:text-right">{p.use}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#232c3b] bg-[#0a0e14]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="font-display text-sm font-semibold text-[#f1f5f9]">DevCast Studio</p>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#94a3b8]">
            <a href="#workflow" className="hover:text-[#f1f5f9] transition-colors">Workflow</a>
            <a href="#capabilities" className="hover:text-[#f1f5f9] transition-colors">Engine</a>
            <button type="button" onClick={onOpenLibrary} className="hover:text-[#f1f5f9] transition-colors cursor-pointer">
              Library
            </button>
            <button type="button" onClick={onOpenStudio} className="text-[#60a5fa] hover:text-[#93c5fd] font-medium transition-colors cursor-pointer">
              Open Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
