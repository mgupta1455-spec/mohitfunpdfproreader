# Folio – PDF Reader, Synthesizer, Q&A and Video

Folio is a PDF reader for **files of any size**: hundreds of MB and thousands of pages. It can **synthesize** a PDF into an overview, key points, section summaries, key facts and key terms. It can also turn a PDF into **Q&A** (a quiz, flashcards or a downloadable file) or a short **video summary**. It works on phones and laptops, and you can install it like an app on both.

It's built with **React + Vite** and **pdf.js**. Sound effects use the Web Audio API and videos use Canvas + MediaRecorder. There's no database, no login and no paid service. The only optional extra is AI-written questions.

---

## Features

| Area | What you get |
|---|---|
| 📖 Reader | Sharp on high-resolution screens, page-flip animation, swipe on phones, arrow keys on laptops, zoom / fit width, Day · Sepia · Night modes, page thumbnails, search, bookmarks, read-aloud, fullscreen, remembers your last page |
| 📚 Library | Drag and drop PDFs **of any size**, cover thumbnails, reading progress. PDFs stay **on the device** and work offline. The app warns you before importing if device storage is too low |
| 🐘 Large PDFs | PDFs over 24 MB are **streamed in pieces** straight from device storage, so only the pages you look at are loaded, never the whole file. Text is extracted once (4 pages at a time, with progress and time left) and cached, so it's instant next time. Heavy processing runs in a background **Web Worker**, so the app doesn't freeze. Thumbnails, search and canvas size are tuned for 5,000+ page documents |
| ✨ Synthesize | Overview, key points, section-by-section summaries (uses the PDF's own chapter headings when it can find them), key facts and figures, and a key-terms cloud. Click any page tag to jump to that page. Choose Brief, Standard or Detailed. Listen with read-aloud, copy it, or export as **.md, .txt or .csv**. Free offline engine; if you add an API key it automatically gets an **AI** pass that summarizes section by section, then combines the results |
| 🧠 PDF → Q&A | A free built-in question generator (fill-in-the-blank, true/false, definitions). It switches to AI questions on its own if you add an API key. Choose 5, 10 or 20 questions. Play it as a quiz (timer, lives, combos, 50/50), use flashcards, or export to Markdown |
| 🎬 PDF → Video | Animated summary of the key ideas with page images, typing text, 4 colour styles, 16:9 or 9:16 (Reels/TikTok) format, generated background music, voice narration in preview, and MP4/WebM download and share |
| 🎨 Look & feel | 4 themes (Aurora, Sunset, Deep Ocean, Matcha Light), animated background, splash screen, confetti, smooth page transitions |
| 🔊 Sound options | Sounds on/off, volume slider, 3 sound packs (Soft, Arcade, Calm) and a "Test sounds" button. A mute button sits in the top bar |
| 🌀 Animation options | Full or Reduced motion. Reduced turns off page flips, the floating background and confetti |
| 📲 Installable | Phone (Android, iPhone/iPad) and laptop (Windows, Mac, Linux). Works offline and opens in its own window |

---

## 1. Run it on your computer

Install [Node.js 18+](https://nodejs.org), then in this folder run:

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173) and click **Try a sample PDF**.

`npm run dev` and `npm run build` first copy pdf.js font and character-map files into `public/pdfjs/` (this is automatic; the folder is git-ignored).

## 2. Push to GitHub

First create an empty repository called `folio` on github.com. Then run:

```bash
git init
git add .
git commit -m "Folio PDF reader"
git branch -M main
git remote add origin https://github.com/<your-username>/folio.git
git push -u origin main
```

## 3. Deploy on Vercel

1. Go to **vercel.com/new**, then **Import** your `folio` repo.
2. Vercel detects **Vite** on its own. Keep the defaults: build `npm run build`, output `dist`.
3. Click **Deploy**. You get a link like `https://folio-abc.vercel.app`.

Every `git push` redeploys automatically.

### Optional: AI-written questions
In Vercel, go to **Settings → Environment Variables**. Add **one** of these, then redeploy:

- `ANTHROPIC_API_KEY` (optional `ANTHROPIC_MODEL`, default `claude-haiku-4-5`)
- `OPENAI_API_KEY` (optional `OPENAI_MODEL`, default `gpt-4o-mini`)

Q&A then shows **"✨ AI generated"** and Synthesize shows **"✨ AI synthesis"**. With no key, the free built-in engines are used.

How AI works with huge PDFs: the PDF is **never uploaded**. The browser extracts the text, splits the document into at most 16 sections and sends one section at a time (about 13,000 characters each, sampled evenly for very long sections). That keeps every request well under Vercel's 4.5 MB request-size limit and 60-second time limit, and limits AI cost to roughly 17 calls per summary, however big the PDF is. Keys stay on the server and never reach the browser.

## 4. Install the app

Open your Vercel link, then:

- **Android (Chrome):** tap **Install** in the app's banner, or ⋮ → *Install app*.
- **iPhone / iPad (Safari):** Share → *Add to Home Screen*.
- **Windows / Mac / Linux (Chrome or Edge):** click the install icon in the address bar, or menu → *Install Folio*.
- **Mac (Safari 17+):** File → *Add to Dock*.

Installing needs **https**, which Vercel gives you automatically.

---

## Project structure

```
api/qa.js                 optional AI Q&A (Vercel serverless function)
api/synthesize.js         optional AI synthesis (section summaries → combined)
api/_lib/llm.js           shared Anthropic/OpenAI helper (not a route)
scripts/copy-pdf-assets.mjs  copies pdf.js fonts/cmaps before dev & build
public/                   manifest, service worker (offline), icons, sample.pdf
src/main.jsx              app entry + service-worker registration
src/App.jsx               screens & navigation (phone back button works)
src/styles.css            design system, themes and animations
src/lib/pdf.js            pdf.js helpers – streams large PDFs from device storage piece by piece
src/lib/doctext.js        whole-document text extraction with progress + caching
src/lib/synth.js          offline synthesizer + Markdown/TXT/CSV export
src/lib/synthAI.js        AI section-by-section summarizing in the browser
src/lib/worker.js         Web Worker for heavy text processing
src/lib/compute.js        runs work in the worker (falls back to the main thread)
src/lib/db.js             IndexedDB storage for your PDFs
src/lib/qa.js             Q&A engine + key-idea extraction
src/lib/video.js          canvas video renderer + generated music
src/lib/sound.js          sound effects with volume & sound packs
src/lib/settings.jsx      theme / sound / animation settings + toasts
src/components/           Library, Reader, Synthesize, Quiz, VideoStudio, Settings, Nav, Fx, Install, Icon
```

## Good to know

- **Scanned PDFs** (photos of pages) have no selectable text, so they can't become Q&A or video. You could add OCR, for example Tesseract.js.
- **Voice in videos:** browsers can't record their built-in voices, so narration plays in the preview only. Exported videos contain music. A text-to-speech API would fix this.
- **Video export** works best in Chrome/Edge (WebM) and Safari 17+ (MP4). Keep the tab open while it records.
- **How big can a PDF be?** The limit is your device's free storage, not the app. Phones usually allow several GB per site, and Settings shows how much is used. The first full read of a 3,000-page PDF takes about 1–3 minutes, depending on the device; after that it's cached.
- **Password-protected PDFs** aren't supported yet.
- **Data is per device.** PDFs and settings are saved in the browser and don't sync between devices.

## Troubleshooting Vercel builds

- **`Rollup failed to resolve import "/src/main.jsx"`**: the `src` folder didn't reach GitHub. Upload with `git` (see step 2) rather than dragging files into the GitHub website, and check that `src/main.jsx` shows up in your repo.
- **Root Directory**: in Vercel → Settings → Build and Deployment, leave it empty unless your repo puts the project inside a subfolder.
- **Node version**: Node 18 or newer (Vercel's default is fine).
