<div align="center">

# Creekside

### Riverside-quality remote video podcasts. Creek-sized bills.

**The open-source, bring-your-own-storage alternative to Riverside.fm.**
Record up to **4K local video + uncompressed 48 kHz WAV audio** on every participant's device with crash-safe OPFS disk buffering, and stream chunks directly from every guest's browser to **Google Drive, Cloudflare R2, Backblaze B2, AWS S3, or your own NAS** — deployed on **Vercel** for **\$0/month**.

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](./LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![LiveKit WebRTC](https://img.shields.io/badge/WebRTC-LiveKit-blueviolet)](https://livekit.io)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmeetjames24%2Fcreekside&env=LIVEKIT_API_KEY,LIVEKIT_API_SECRET,NEXT_PUBLIC_LIVEKIT_URL,GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,GOOGLE_REDIRECT_URI,GOOGLE_DRIVE_REFRESH_TOKEN)

<br />

![Creekside Live Studio](docs/screenshots/03-live-studio.png)

</div>

---

## Why Creekside?

Most remote podcast studios charge \$19–\$29+/month, cap your hours, and lock your raw 4K files behind proprietary cloud storage. **Creekside** gives you the exact same **dual-pipeline local recording architecture** as Riverside.fm — completely open-source and wired to the cheapest storage you already own:

- **Uncompromised Local Quality (Up to 4K + 48 kHz WAV):** Even if a guest's Wi-Fi drops to 1 Mbps, their browser records full-resolution video and uncompressed 48 kHz WAV audio locally — zero internet compression artifacts.
- **Crash-Safe OPFS Disk Buffer:** Chunks flush every 5 seconds straight to the browser's Origin Private File System (local disk, not RAM). Tab crash? Dead battery? Reopen `/recover` and download or finish uploading without losing a second.
- **Zero Video Bytes Through Your Server:** Every participant uploads chunks directly from their browser via signed URLs (S3/R2/B2) or CORS-enabled Resumable Upload URIs (**Google Drive**). Guests **never** need an account or Google login.
- **Stay-Online Upload Guard:** Clear live `% uploaded` progress bars per participant, top-of-stage completion banners, browser tab-close warnings, and a Leave Confirmation modal prevent guests from closing the tab before uploads hit 100%.
- **Full Studio Experience:** Green Room with VU meter & headphone/AEC toggle, live Camera/Mic/Speaker hot-swapping, Grid / Speaker / 9:16 layouts, live Lower Thirds, Producer remote-mute, Room + Backstage chat, `M` clip markers, soundboard, and **1-click `FCPXML` (Final Cut / DaVinci Resolve / Premiere Pro)** synced timeline exports.

---

## How It Works (Dual-Pipeline Architecture)

```mermaid
flowchart LR
    subgraph Device["Each Participant Browser (Host / Guest / Mobile)"]
        CAM["Camera (up to 4K) + Mic (48 kHz)"]
        LIVE["Pipeline A: 720p Adaptive WebRTC Call"]
        REC["Pipeline B: Full-Res Local Video + 48 kHz WAV"]
        OPFS["OPFS Local Disk Buffer (5s Chunks)"]
        UP["Progressive Background Uploader"]
        CAM --> LIVE
        CAM --> REC --> OPFS --> UP
    end

    LIVE <-->|"Sub-200ms A/V + Sync DataChannel"| LK["LiveKit Cloud SFU"]
    Device <-->|"Tokens & Signed Upload URLs"| VERCEL["Vercel (Next.js App + Serverless API)"]
    UP -->|"Direct Browser Chunks (Zero Server Bandwidth)"| STORAGE["Google Drive / Cloudflare R2 / Backblaze B2 / S3 / NAS"]
```

---

## Tour of the App

### 1. Workspace Dashboard & Pluggable Storage Picker
Launch an episode in seconds, choose local master quality (`4K 30fps`, `1080p 60fps`, `1080p 30fps`), and pick your storage backend.

![Creekside Dashboard](docs/screenshots/01-dashboard.png)

### 2. Pre-Call Green Room
Hardware check before going live: camera preview with actual resolution readout, 24-segment live VU meter, `"Using Headphones"` vs `"No Headphones (AEC)"` toggle, and live OPFS disk space check.

![Creekside Green Room](docs/screenshots/02-green-room.png)

### 3. Live Studio (Host, Guest & Producer Controls)
Multi-tile stage with red local-recording dots, Grid / Speaker / 9:16 layout switcher, live Lower Third banner editor, inline **Cam / Mic / Speaker** quick-switch chevrons + full **Audio & Video Source Settings** modal, Stay-Online upload progress banner, `Studio` / `Media` / `Chat` sidebar, and 1-click Guest / Producer / Co-Host invite links.

![Creekside Live Studio](docs/screenshots/03-live-studio.png)

### 4. Bring-Your-Own Cheap Storage Settings
Connect **Google Drive** in one click (Host connects once with narrow `drive.file` scope; guests upload directly without signing in) or test any **Cloudflare R2, Backblaze B2, AWS S3, Wasabi, or self-hosted MinIO/NAS** bucket live.

![Creekside Storage Settings](docs/screenshots/04-storage-settings.png)

### 5. Episode Hub, Layout Composer & Pro NLE Exports
Preview 16:9 full-episode or 9:16 vertical social layouts, download isolated raw tracks, export synced **`FCPXML`** timelines (Final Cut Pro / DaVinci Resolve / Premiere Pro) & YouTube chapters, or copy a pre-built **FFmpeg `-16 LUFS` composite render command**.

![Creekside Episode Hub](docs/screenshots/05-episodes-hub.png)

---

## Monthly Cost Comparison (for ~40 hrs/mo of 4K Podcasting)

| Stack | Live Video Call | App Hosting | Storage (500 GB) | Total / Month |
| :--- | :--- | :--- | :--- | :--- |
| **Creekside + Google Drive** | LiveKit Cloud Free (5,000 mins) | Vercel Hobby Free | Existing Google One / Workspace | **\$0 extra** |
| **Creekside + Backblaze B2** | LiveKit Cloud Free | Vercel Hobby Free | Backblaze B2 (\$0.006/GB) | **~\$3 / mo** |
| **Creekside + Cloudflare R2** | LiveKit Cloud Free | Vercel Hobby Free | Cloudflare R2 (\$0 egress) | **~\$7 / mo** |
| **Creekside + Home NAS (MinIO)** | LiveKit Cloud Free | Vercel Hobby Free | Your own hard drive | **\$0 / mo** |
| Typical SaaS Podcast Studio | Bundled | Bundled | Proprietary | \$19 – \$29+ / mo |

---

## 5-Minute Deploy to Vercel (Google Drive Setup)

You only need **two free accounts** — no S3 bucket and no database required to start recording:

1. **LiveKit Cloud** ([cloud.livekit.io](https://cloud.livekit.io) — free Build plan includes 5,000 WebRTC mins + 50 GB/mo):
   ```env
   LIVEKIT_API_KEY="API..."
   LIVEKIT_API_SECRET="..."
   NEXT_PUBLIC_LIVEKIT_URL="wss://your-project.livekit.cloud"
   ```
2. **Google Cloud OAuth** ([console.cloud.google.com](https://console.cloud.google.com) — enable **Google Drive API**, create an OAuth 2.0 Web Client):
   ```env
   GOOGLE_CLIENT_ID="...apps.googleusercontent.com"
   GOOGLE_CLIENT_SECRET="..."
   GOOGLE_REDIRECT_URI="https://your-app.vercel.app/api/storage/google-drive/callback"
   # Optional for single-host setups without a DB so ALL guests upload to your Drive:
   GOOGLE_DRIVE_REFRESH_TOKEN="..."
   ```
3. *(Optional)* Prefer **Cloudflare R2, Backblaze B2, AWS S3, or MinIO** instead? Set `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`.

Click **Deploy with Vercel** above (the repo includes a preconfigured `vercel.json` for the pnpm monorepo).

---

## Local Development

```bash
git clone https://github.com/meetjames24/creekside.git
cd creekside
cp .env.example apps/web/.env.local
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Even before adding LiveKit or storage keys, Creekside runs in **Local Preview Mode** so you can test the Green Room, A/V device switching, OPFS local recording, 48 kHz WAV capture, `/recover`, and `/episodes` immediately.

---

## Monorepo Structure

```text
creekside/
├── apps/web/                 # Next.js 15 App Router (Vercel) — UI + Serverless API routes
├── packages/media-engine/    # OPFS chunk store, 48 kHz WAV recorder, progressive direct uploader, NTP clock sync
├── packages/storage/         # Unified StorageAdapter: S3-compatible (R2/B2/AWS/MinIO) + Google Drive Resumable API
├── packages/shared/          # Zod schemas, LiveKit DataChannel protocol, FCPXML & FFmpeg generators
├── packages/db/              # Drizzle ORM PostgreSQL schema (Neon / Supabase ready)
└── docs/screenshots/         # App walkthrough screenshots
```

---

## License

[MIT](./LICENSE) — build with it, self-host it, fork it, and record your show without paying a monthly storage tax.
