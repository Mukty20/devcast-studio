# DevCast Studio

A local-first short-form vertical video studio for creating **1080p Full HD** and **4K Ultra HD** 9:16 videos (YouTube Shorts, TikTok, Instagram Reels) straight from your browser or Android phone. Turn a topic or your own uploaded script (`.txt`, `.md`, `.srt`, `.vtt`) into timed scenes, bespoke visuals, AI voiceovers, auto-ducked background music, publishing metadata, and a local post schedule.

## Features

- **Topic → Script & Your Script → Video Automation**: Generate a complete storyboard from a short idea, or upload/paste your own script (timestamps from `.srt`/`.vtt` are stripped automatically) to preserve your exact wording and auto-build scenes, visuals, voiceover, and export.
- **Manual Scene Editor**: Add **AI Image** or **Code Card** scenes anywhere, duplicate, reorder up/down, delete, upload custom images, or pick built-in studio B-roll.
- **Universal Phone-Ready MP4 Export**: Export at **720p HD** (`720×1280`), **1080p Full HD** (`1080×1920`), or **4K Ultra HD** (`2160×3840`) at **30fps** or **60fps** as universal **H.264 / AAC `+faststart` MP4** (plays natively in Android/iPhone Gallery, WhatsApp, Instagram Reels, TikTok, and YouTube Shorts with no VLC needed) plus direct **Share / Post Manually** support and matching cover PNGs. Exporting renders silently offscreen while recording the full audio mix (voiceover, music, auto-ducking, and SFX).
- **Sound Studio**: Procedural synth beats (`phonk`, `synthwave`, `lofi`), track preview mixing, auto-ducking, transition SFX (`subdrop`, `whoosh`, `keystroke`), Gemini AI voiceover, microphone recording, and transcription.
- **Plan & Schedule**: Queue upcoming posts locally (`localStorage`), track countdowns, save reloadable project snapshots, export `.ics` calendar reminders for Android/Google/Apple Calendar, enable in-app browser notifications, and dispatch payloads to **n8n**, **Make**, or **Zapier** webhooks.
- **Installable Android PWA**: Includes a Web App Manifest, maskable Android icons, Workbox offline caching, and an in-app **Install** button to run full-screen from your Android home screen.

---

## Prerequisites

Before cloning and running locally, make sure you have:

- **Node.js `20+`** (Node 22 LTS recommended) — [nodejs.org](https://nodejs.org)
- **npm `9+`** (bundled with Node.js)
- **Git** — [git-scm.com](https://git-scm.com)
- **FFmpeg** *(recommended for universal phone-ready MP4 export)* — [ffmpeg.org](https://ffmpeg.org) (e.g. `brew install ffmpeg`, `sudo apt install ffmpeg`, or `winget install Gyan.FFmpeg`). Without FFmpeg installed locally, exports fall back cleanly to your browser's native MP4/WebM format.
- A modern **Chromium browser** (Google Chrome, Edge, or Brave) for the best hardware-accelerated 1080p/4K `MediaRecorder` export and PWA installation support.

Check your versions in a terminal:

```bash
node -v
npm -v
```

---

## Quick Start (Run Locally)

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd <YOUR_REPO_FOLDER_NAME>
```

### 2. Install npm packages

Install all dependencies defined in `package.json`:

```bash
npm install
```

Key packages installed automatically by `npm install`:

| Category | Packages |
| --- | --- |
| **Runtime** | `react`, `react-dom`, `express`, `dotenv`, `@google/genai`, `lucide-react`, `motion`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` |
| **Development** | `typescript`, `tsx`, `tailwindcss`, `autoprefixer`, `esbuild`, `vite-plugin-pwa`, `@types/node`, `@types/express`, `@types/react`, `@types/react-dom` |

> You do **not** need to install any of these one by one—`npm install` installs everything from `package.json` cleanly.

### 3. Set up your environment variables (`.env`)

Copy the example file to create your local `.env`:

```bash
# macOS / Linux / Git Bash
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Open `.env` and fill in your keys (never commit `.env` to GitHub—it is ignored by `.gitignore`):

```env
# Required for AI script generation, script-to-video, metadata, TTS, transcription & vector fallback
GEMINI_API_KEY="your_gemini_api_key_here"

# Optional: Your local or hosted app URL
APP_URL="http://localhost:3000"

# Optional (FREE tier: 10,000 neurons/day, no credit card required)
# Fast real FLUX.1-schnell 9:16 images via Cloudflare Workers AI
CF_ACCOUNT_ID="your_32_char_cloudflare_account_id"
CF_API_TOKEN="your_cloudflare_workers_ai_token"

# Optional: Hugging Face inference token (for HF TTS / funded image inference)
HF_TOKEN=""

# Optional: Pollinations API key (removes the ~45s anonymous cooldown on free real images)
POLLINATIONS_API_KEY=""
```

#### Where to get free API keys

- **`GEMINI_API_KEY`** (required for full AI features): Create a free API key in [Google AI Studio](https://aistudio.google.com/apikey).
- **`CF_ACCOUNT_ID` & `CF_API_TOKEN`** (recommended, free tier): Sign up at [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers AI** → copy your 32-character Account ID and create a **Workers AI** API token.
- **`HF_TOKEN`** (optional): Create an access token at [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).
- **`POLLINATIONS_API_KEY`** (optional): Register at [pollinations.ai](https://pollinations.ai) if you want higher limits without the anonymous cooldown.

> **Note:** Even if optional image keys are left blank, the studio falls back cleanly to free anonymous Pollinations, Gemini custom SVG vector artwork, built-in studio B-roll photos, or your own uploaded images.

### 4. Start the development server

```bash
npm run dev
```

This runs `tsx server.ts`, starting the Express API backend and Vite frontend together on port **3000**.

Open your browser to:

```text
http://localhost:3000
```

You can verify server and API key status anytime at:

```text
http://localhost:3000/api/health
```

---

## Available npm Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the local full-stack dev server (`tsx server.ts`) at `http://localhost:3000`. |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`). |
| `npm run build` | Builds the production frontend and PWA assets into `dist/`. |
| `npm start` | Starts the server with `node server.ts` (set `NODE_ENV=production` to serve `dist/`). |
| `npm run preview` | Previews the built static `dist/` bundle via Vite (note: `/api/*` backend routes require `server.ts`). |
| `npm run clean` | Removes `dist/` and `server.js`. |

### Running a Production Build Locally

```bash
# Build frontend + PWA service worker into dist/
npm run build

# macOS / Linux
NODE_ENV=production npm start

# Windows PowerShell
$env:NODE_ENV="production"; npm start
```

> If your installed Node version does not execute `.ts` files directly with `node server.ts`, run with `NODE_ENV=production npx tsx server.ts`.

---

## Changing the Port

By default, `server.ts` listens on port `3000`. To run on another port:

```bash
# macOS / Linux
PORT=4000 npm run dev

# Windows PowerShell
$env:PORT=4000; npm run dev
```

---

## Installing on Android (PWA)

DevCast Studio is packaged as an installable **Progressive Web App (PWA)** (it runs as a full-screen standalone app from your Android home screen without needing a Play Store `.apk` build):

1. Open the app URL in **Google Chrome on Android** (must be served over `https://` for full PWA install support; on your PC, `http://localhost:3000` also works).
2. Tap the **Install** button in the top header—or open Chrome's **⋮ menu → Install app / Add to Home screen**.
3. Launch **DevCast** from your home screen. Offline assets are cached automatically.

---

## Project Structure

```text
├── public/                 # App icons (SVG, PNG, maskable Android icon, apple-touch-icon)
├── src/
│   ├── components/         # LiveViewport, SoundStudio, SchedulePlanner, PWAInstallButton
│   ├── engine/             # Canvas compositor (scales cleanly to 1080p/4K) & Web Audio engine
│   ├── hooks/              # PWA install prompt & online status hooks
│   ├── services/           # AI, script-to-video, TTS, transcription & IndexedDB storage helpers
│   ├── types/              # Shared TypeScript studio interfaces
│   ├── App.tsx             # Main multi-step studio workspace
│   └── index.css           # Tailwind CSS v4 styles
├── server.ts               # Express API proxy (/api/ai/*, /api/webhook/dispatch, /api/health)
├── vite.config.ts          # Vite 8 + Tailwind + VitePWA configuration
├── .env.example            # Template for local environment variables
└── package.json            # Dependencies and npm scripts
```

---

## Troubleshooting

- **API routes return `503 GEMINI_API_KEY is not configured`**: Confirm `.env` exists in the project root (next to `package.json`), has a valid `GEMINI_API_KEY=...`, and restart `npm run dev`.
- **4K export fails or runs slowly**: 4K (`2160×3840`) encoding uses substantial GPU/RAM. Switch to **1080p Full HD (30fps)** on laptops or phones with lower encoder memory.
- **Export downloads `.webm` instead of `.mp4`**: Ensure **FFmpeg** is installed and on your `PATH` (check `/api/health` → `"ffmpegAvailable": true`) and keep **Universal Phone MP4 (H.264)** enabled in the Export panel. When FFmpeg is present, DevCast automatically transcodes browser WebM/fragmented recordings into standard H.264 (`yuv420p`) + AAC `+faststart` `.mp4` files playable directly on phones and social platforms.
- **Scheduled posts and background publishing**: All drafts, projects, growth logs, and schedules are stored locally in your browser (`localStorage` + `IndexedDB`). Use **Reminder (.ics)** for phone calendar alerts when the app is closed, or attach a public `https://` webhook URL (**n8n**, **Make**, or **Zapier**) for automated publishing workflows.
- **Localhost webhooks blocked**: For security (SSRF protection), `/api/webhook/dispatch` only dispatches to public `http`/`https` hostnames—private IPs and `localhost` targets are rejected.
- **Port 3000 already in use**: Close the other process using port `3000` or start with `PORT=3001 npm run dev`.

---

## Security Notes

- Never commit your `.env` file or hardcode API keys inside `src/` files.
- All AI API calls run server-side through `server.ts` (`/api/ai/*`) so secret keys stay off the browser client.
