# DevCast Studio — Product & Technical Blueprint

**Niche:** Tech Breakdowns, Reviews, Coding Journeys & Build-in-Public  
**Target Formats:** Vertical Short-Form (9:16 — TikTok, Instagram Reels, YouTube Shorts)  
**Cost Architecture:** $0 / Month (100% Free-Tier APIs + Client-Side Browser Rendering)

---

## 1. Core Problem & Solution
New tech creators stall because of **tool fragmentation**: jumping between chat apps for scripts, image generators for B-roll, royalty-free sites for background beats/SFX, CapCut for assembly, and spreadsheets for posting. 

**DevCast Studio** unifies the entire pipeline into a single, local-first browser workspace:
1. **Ideate & Script:** Turns raw code, Git commits, or tech opinions into high-retention 30–45s scripts.
2. **Visual & Code Generation:** Creates Flux AI B-roll and syntax-highlighted code cards per beat.
3. **Catchy & Trending Audio Engine:** Pairs voiceovers with BPM-matched tech beats, SFX risers/whooshes, and live trending audio radar cues.
4. **In-Browser Video Assembler:** Composites visuals, animated captions, voiceover, and background music into a downloadable `1080x1920` `.mp4` locally.
5. **Publish & Auto-Schedule:** Generates platform-specific metadata and dispatches to free-tier schedulers.

---

## 2. $0 Free API & Browser Engine Stack

| Layer | Primary Free Tool / API | Backup / Alternative | Role & Quota Notes |
| :--- | :--- | :--- | :--- |
| **LLM Script & Hook Engine** | **Google Gemini API** (`gemini-2.5-flash` / `flash-lite` via AI Studio) | **Groq API** (`llama-3.3-70b-versatile`) | Free tier, no credit card. Gemini handles long code/README dumps; Groq delivers instant hook variations. |
| **AI B-Roll Generator** | **Pollinations.ai** (`image.pollinations.ai/prompt/...` — Flux) | **Cloudflare Workers AI** (10,000 free Neurons/day) | Pollinations requires zero API keys or signup for direct Flux image generation. |
| **Code & Terminal Cards** | **HTML5 Canvas + Prism/Highlight.js** | **Mermaid.js** (Architecture diagrams) | 100% client-side, unlimited renders, crisp 1080×1920 dark-mode developer slides. |
| **Trending & Catchy Audio** | **Jamendo API v3** (35,000 free req/mo) + **Freesound API v2** | **iTunes Search / Deezer API** (30s preview & chart discovery) + **Curated Trending Radar** | **Jamendo:** Copyright-safe synthwave, lo-fi, phonk, and tech beats.<br>**Freesound:** UI clicks, keyboard typing, bass drops, whooshes.<br>**Trending Radar:** Tracks viral TikTok/Reels audio formats & BPM pacing. |
| **Voiceover & Captions** | **Web Audio Recorder** + **Groq Whisper (`whisper-large-v3-turbo`)** | **Web Speech Synthesis / Edge-TTS** | Records mic input, trims silence, and uses Groq Whisper free tier for word-level caption timestamps. |
| **In-Browser Video Editor** | **HTML5 Canvas Compositor + Web Audio API** | **`ffmpeg.wasm` + WebCodecs** | Renders Ken Burns motion, sliding code cards, word-by-word captions, audio ducking, and exports `.mp4`/`.webm`. |
| **Screen Capture** | **`navigator.mediaDevices.getDisplayMedia()`** | Local `.mp4` file upload | Records VS Code, terminal, or live app demos directly inside the studio. |
| **Auto-Posting & Scheduling** | **YouTube Data API v3** (10,000 units/day free) | **Buffer / Metricool Free Tier** + **Webhook (n8n/Make)** | Direct YouTube Shorts upload via OAuth; cross-posting to TikTok & Reels via Buffer/Metricool free tiers. |

---

## 3. The Sound & Trending Audio Strategy
Short-form tech videos live or die by audio pacing. The **Audio Studio Module** solves three problems:
1. **Copyright-Safe Viral Beats (Jamendo + Built-In Synth Engine):**
   * Pre-filtered tags: `darksynth`, `lofi-hiphop`, `phonk`, `ambient-tech`, `cyberpunk` (`110–135 BPM`).
   * **Web Audio Procedural Backup:** Even offline without an API key, a built-in Web Audio synthesizer generates clean lo-fi chords, sub-bass pulses, and transition whooshes.
2. **Micro-SFX Layering (Freesound API):**
   * Automatically suggests transition SFX at beat boundaries (`0:03` hook drop $\rightarrow$ *bass boom*; code reveal $\rightarrow$ *mechanical keystroke / digital pop*).
3. **Auto-Ducking Mixer:**
   * Automatically lowers background music to `-18dB` whenever your voiceover speaks, and swells back to `-6dB` during visual transitions.
4. **Trending Sound Sync Mode:**
   * Lets you select a trending TikTok/Reels audio archetype (e.g., *"Fast-cut Phonk Dev Build"*, *"Chill Lo-Fi Code Review"*, *"Suspenseful Tech Reveal"*), auto-matching your beat cuts to the track's BPM so you can attach the native trending sound inside TikTok/Reels upon upload without audio clashes.

---

## 4. End-to-End Application Modules

### Module A: Idea & Hook Lab
* **Input:** Raw code snippet, Git commit log, tech news link, or 1-line idea.
* **Output:** 3 distinct angles:
  * *The Builder Log:* "How I fixed [bug] in 20 lines of code"
  * *The Hot Take / Review:* "Stop using [tool] before watching this"
  * *The Breakdown:* "How [system/tech] actually works under the hood"
* **Hook Scorer:** Evaluates the first 3 seconds for curiosity gap, clarity, and visual action.

### Module B: Beat-by-Beat Storyboard & Asset Deck
Splits the video into 5–6 timed cards (`3s–8s` each):
* **Narration Line** (editable)
* **Visual Mode Toggle:** `AI Flux Image` | `Code Card` | `Screen Recording` | `Split Screen`
* **Transition SFX Selector:** `None` | `Whoosh` | `Keystroke` | `Sub-Drop` | `Glitch`

### Module C: Timeline Editor & Live Canvas Preview
* **9:16 Real-Time Viewport (`1080x1920` scaled):** Live playback with animated captions (Pop, Highlight, Karaoke styles).
* **Multi-Track Strip:**
  * Track 1: Visual Clips (trim duration, zoom/pan toggle)
  * Track 2: Voiceover + Auto-Captions
  * Track 3: Background Beat + SFX Markers (with Auto-Ducking toggle)
* **Export Engine:** Compiles Canvas frames + mixed Web Audio stream into a downloadable video file right in the browser.

### Module D: Publish & Growth Tracker
* Generates SEO titles, punchy captions, and 5 targeted hashtags per platform (TikTok, Reels, Shorts).
* One-click **Download Asset Bundle** (`.mp4` + `.txt` metadata + cover thumbnail) or **Send to Webhook / YouTube Shorts**.
* Post-publish checklist & retention diagnostic log.

---

## 5. Folder & Project Architecture (Vite + React + TypeScript)

```text
devcast-studio/
├── index.html
├── package.json
├── vite.config.ts              # Includes COOP/COEP headers for ffmpeg.wasm
└── src/
    ├── types/
    │   └── studio.ts           # Project, Beat, AudioTrack, CaptionStyle interfaces
    ├── services/
    │   ├── llmService.ts       # Gemini AI Studio + Groq failover + Demo fallback
    │   ├── imageService.ts     # Pollinations Flux + Canvas Code Card generator
    │   ├── audioService.ts     # Jamendo + Freesound + Web Audio SFX synth
    │   └── whisperService.ts   # Groq Whisper transcription & word timestamps
    ├── engine/
    │   ├── canvasRenderer.ts   # 1080x1920 frame compositor (Ken Burns + Captions)
    │   ├── audioMixer.ts       # Web Audio API voice ducking & SFX scheduler
    │   └── videoExporter.ts    # MediaRecorder / ffmpeg.wasm MP4 encoder
    ├── components/
    │   ├── ApiSettingsModal.tsx
    │   ├── IdeaHookLab.tsx
    │   ├── StoryboardEditor.tsx
    │   ├── SoundStudio.tsx
    │   ├── VideoTimeline.tsx
    │   └── PublishPack.tsx
    └── App.tsx