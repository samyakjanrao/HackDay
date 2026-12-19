# FOR06 ForensicQuery — Frontend

A calm, citation-grounded evidence investigation interface built with React, Vite, and Tailwind CSS v4.

## Run Locally

```bash
cd HackDay/frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Switching to the Live FastAPI Backend

Change one line in `HackDay/frontend/.env`:

```env
VITE_USE_MOCK=false
VITE_API_BASE_URL=http://localhost:8000
```

Restart `npm run dev` (or use the **Demo data | Live API** segmented toggle in the bottom-left rail to override at runtime via `localStorage` key `fq:mock`).

### CORS Note for FastAPI

Your FastAPI backend must allow requests from `http://localhost:5173`:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### API Contract

1. `POST /chats/{chat_id}/upload` — `multipart/form-data` with repeated `files` entries and optional `summary_focus`.
   Returns `{ chat_id, files_indexed: [{ evidence_id, name, type }], chunk_count, summary: { key_points: [], citations: [] } }`.
2. `GET /chats/{chat_id}/evidence` — Returns `{ files: [{ evidence_id, name, type }] }`.
3. `POST /chats/{chat_id}/ask` — JSON `{ question, active_evidence_ids }`.
   Returns `{ answer, abstained, citations: [], excerpts: [{ source, text }] }`.

### Optional Backend Enhancement: `summary.excerpts`

The Case Brief supports an optional `summary.excerpts` map (`{ "badge_log.csv#c2": { "source": "badge_log.csv#c2", "text": "..." } }`). When supplied, clicking a citation badge inside the Case Brief displays the verbatim excerpt immediately in the Evidence Inspector. When omitted, the Inspector gracefully shows `"Excerpt text wasn't returned for this citation."` with an **Ask about this source** shortcut that prefills the composer.

## Live Demo Script

1. Open **Case #101 · Server Breach** — the Case Brief and `Evidence 5/5` are loaded immediately.
2. Click **"Who entered the server room between 1:30 and 2:30 AM?"** — observe the thinking sequence, then a **Verified · 3 sources** answer including the Loading Dock CCTV note.
3. Click any numbered citation badge — the **Evidence Inspector** opens, auto-scrolls to the excerpt, and highlights it in verbatim monospace.
4. Uncheck `badge_log.csv` in the Evidence panel and re-ask — the system returns **Insufficient evidence** with closest active passages only and an **Include all 5 files** button.
5. Re-check `badge_log.csv`, uncheck all files, and ask any question — `active_evidence_ids: []` is sent, the scope chip turns amber, and the assistant abstains cleanly.
6. Click **"Was the CEO notified before the data was exfiltrated?"** — abstains with zero green indicators or citation badges.
7. Click **New case**, drag in files from `public/sample-evidence/case-101/` (or `case-102/`), enter an optional focus prompt, and click **Index evidence & build brief**.
8. Toggle **Live API** in the bottom-left rail with the backend stopped to demonstrate inline error handling and **Retry**.
