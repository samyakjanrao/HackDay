# FOR06 ForensicQuery

A **multi-user, chat-isolated multimodal RAG platform** for investigating forensic case evidence. Built with **FastAPI**, **ChromaDB** (local default embeddings), **Google Gemini** (`google-genai`), **ElevenLabs** (optional two-way voice Q&A), **React + Vite**, and **Supabase** (Auth + Postgres).

---

## Key Features

- **Evidence Upload & Direct Camera Capture:** Upload `.txt`, `.md`, `.csv`, `.json`, `.log`, `.pdf` (`pypdf`), and images (`.jpg`, `.jpeg`, `.png`, `.webp`)—or capture live webcam/phone photos directly into a case. Oversized photos are safely EXIF-transposed, resized (max `1600px`), and JPEG-compressed in memory with **Pillow** for low-RAM deployments.
- **Sequential Multi-Image & Document RAG:** Non-colliding `evidence_id` assignment (`e1`, `e2`, ...) and balanced multi-file ChromaDB retrieval ensure uploading multiple photos or documents into the same case keeps every file independently retrievable and citable.
- **Gemini Vision OCR + Visual Context:** Extracts both `VERBATIM VISIBLE TEXT (OCR)` and `FACTUAL VISUAL DESCRIPTION` (with no speculation) so both text-heavy and visual-only photos are answerable. Includes a 3-model retry/fallback chain (`GEMINI_MODEL -> GEMINI_FALLBACK_MODEL -> GEMINI_TERTIARY_MODEL`) on `429`/`503` errors.
- **Two-Layer Abstention & Built-In Forensic Reference KB:**
  - **Case-specific questions** strictly cite active evidence chunks (`[filename#cN]`) and abstain (`abstained: true`) when unsupported—with an image-friendly distance ceiling for generic visual questions so uploaded photos are never falsely dropped.
  - **General forensic concepts** can be answered from the isolated global `forensic_reference_kb` collection (`knowledge_base/forensic_reference.md`) with `answer_type: "general_forensic"` and `citations: []`.
- **SHA-256 Intake Integrity & Forensic PDF Export:** Computes lowercase SHA-256 digests on raw unmodified uploaded bytes and exports an in-memory A4 PDF audit report (`GET /chats/{chat_id}/report`) with `X-Report-SHA256` verification header via `fpdf2`.
- **Interactive Investigation Workspace:**
  - **Evidence Relationship Graph** (`EvidenceGraphModal.jsx`)
  - **Dual-Pane Split View** (`DualPaneWorkspace.jsx` + `CasePane.jsx`) with cross-case reference cards and resizable divider
  - **Timeline View** & **Source Excerpts Inspector** with entity highlighting
  - **Speaking Mode** (optional ElevenLabs STT `POST /transcribe` & TTS `POST /speak`)
- **Supabase Multi-User Security & Persistence:**
  - **Email Authentication** (`AuthScreen.jsx` / `AuthContext.jsx`) with Supabase JS client.
  - **FastAPI JWT Verification** (`auth.py`) against Supabase's JWKS endpoint (`ES256`/`RS256`, `audience="authenticated"`, `issuer="{SUPABASE_URL}/auth/v1"`), with optional legacy HS256 fallback.
  - **Per-User Case Isolation:** SQLite ownership table (`./forensic_db/case_owners.sqlite3`), disk uploads namespaced under `uploads/{user_id}/{chat_id}/`, ChromaDB metadata scoped with `$and` on `user_id` + `chat_id` (+ `evidence_id` filter when active), and Postgres **Row Level Security (RLS)** on `public.cases` and `public.messages`.

---

## Architecture & Project Structure

```text
Browser (React + Vite on Vercel)
  ├─ Supabase Auth (Email / JWT) ──────────────┐
  ├─ Supabase Postgres (cases & messages, RLS) ┼──▶ Supabase Project
  └─ Authorization: Bearer <access_token> ─────▼
                                    FastAPI Backend (Render)
                                      ├─ auth.py (JWKS JWT verification)
                                      ├─ main.py (Ownership SQLite + REST API)
                                      ├─ rag_engine.py (ChromaDB + user/chat isolation)
                                      ├─ file_parser.py (Pillow + pypdf + SHA-256)
                                      ├─ llm_client.py (google-genai 3-model fallback)
                                      └─ report_generator.py (in-memory fpdf2 PDF)
                                      ├─ ./forensic_db/ (ChromaDB, metadata, owners)
                                      └─ ./uploads/{user_id}/{chat_id}/
```

```text
.
├── auth.py                          # Supabase JWT verification (JWKS ES256/RS256 + optional HS256)
├── main.py                          # FastAPI app, CORS, ownership store, API routes, ElevenLabs voice
├── rag_engine.py                    # Per-user/chat ChromaDB engine, balanced retrieval, global KB
├── file_parser.py                   # Text/log/PDF/image parsing, Pillow preprocessing, SHA-256 hashing
├── llm_client.py                    # google-genai Vision OCR, summaries, grounded Q&A, 3-model retry
├── report_generator.py              # In-memory A4 forensic PDF report generator (fpdf2)
├── schemas.py                       # Pydantic request/response and structured LLM schemas
├── requirements.txt                 # Pinned Python dependencies (tokenizers<1.0.0, Pillow, PyJWT[crypto])
├── .env.example                     # Backend environment variable template
├── test_api.py                      # Pytest regression/security suite + optional live-server runner
├── knowledge_base/
│   └── forensic_reference.md        # Built-in global digital/physical forensics reference KB
├── sample_case/                     # 5 fictional forensic files (Helix BioLabs IR-2026-1114-09)
└── frontend/
    ├── .env.example                 # Frontend environment variable template
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── components/
        │   ├── auth/                # AuthScreen.jsx
        │   ├── case/                # CasePane, Conversation, CameraUploadModal, PrintBrief, etc.
        │   ├── evidence/            # EvidenceGraphModal, EvidenceList, ExcerptCard, Inspector, TimelineView
        │   ├── layout/              # AppShell, CaseRail, DualPaneWorkspace, RightPanel, TopBar
        │   └── ui/                  # CommandPalette, CitationBadge, Button, Toast, etc.
        ├── lib/                     # supabase.js, citations.js, entities.js, format.js, graph*, timeline.js
        ├── services/                # api.js, casePersistence.js, mockData.js
        └── state/                   # AuthContext.jsx, CaseStore.jsx
```

---

## Prerequisites

- **Python** `3.11+` (or `3.12+`)
- **Node.js** `18+` and **npm**
- A **Supabase** project (with Email Auth enabled)
- A **Google Gemini API key** ([Google AI Studio](https://aistudio.google.com/))
- *(Optional)* An **ElevenLabs API key** for Speaking Mode (`/transcribe` and `/speak`)

---

## Environment Variables

> **Security Rule:** Never commit `.env` or `frontend/.env`, and **never** put a Supabase `service_role` key in `frontend/.env`.

### Backend (`.env` in repository root)

Copy `.env.example` to `.env` and fill in your values:

| Variable | Required | Default / Placeholder | Purpose |
| :--- | :---: | :--- | :--- |
| `GEMINI_API_KEY` | Yes | `your_gemini_api_key_here` | Google Gemini API key for Vision OCR, summaries, and Q&A |
| `GEMINI_MODEL` | No | `gemini-4-hydrogen` | Primary Gemini model |
| `GEMINI_FALLBACK_MODEL` | No | `gemini-3.5-flash-lite` | Secondary fallback model on `429`/`503` |
| `GEMINI_TERTIARY_MODEL` | No | `gemini-3.1-flash-lite` | Tertiary fallback model on `429`/`503` |
| `ABSTENTION_DISTANCE_THRESHOLD` | No | `1.25` | Layer 1 ChromaDB distance cutoff (lower = stricter) |
| `SUPABASE_URL` | Yes | `https://YOUR_PROJECT_REF.supabase.co` | Used for JWKS URL and JWT issuer check |
| `SUPABASE_USE_LEGACY_HS256` | No | `false` | Set `true` only if your Supabase project uses legacy HS256 JWTs |
| `SUPABASE_JWT_SECRET` | Conditional | `your_legacy_supabase_jwt_secret` | Required only when `SUPABASE_USE_LEGACY_HS256=true` |
| `ELEVENLABS_API_KEY` | Optional | `your_elevenlabs_api_key_here` | Enables Speaking Mode (`POST /transcribe`, `POST /speak`) |
| `ELEVENLABS_VOICE_ID` | Optional | `JBFqnCBsd6RMkjVDRZzb` | Default ElevenLabs TTS voice ID |

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` and fill in your values:

| Variable | Required | Placeholder | Purpose |
| :--- | :---: | :--- | :--- |
| `VITE_API_BASE_URL` | Yes | `http://127.0.0.1:8000` | Base URL of the FastAPI backend |
| `VITE_SUPABASE_URL` | Yes | `https://your-project-ref.supabase.co` | Supabase project URL for browser Auth & Postgres |
| `VITE_SUPABASE_ANON_KEY` | Yes | `your-supabase-anon-key` | Supabase **anon/public** key (never `service_role`) |

*(Optional: set `VITE_USE_MOCK=true` in `frontend/.env` only if you want offline mock mode.)*

---

## Database Setup (Supabase Postgres + RLS)

Run the following SQL in your Supabase **SQL Editor** to create `public.cases` and `public.messages` with strict Row Level Security (`auth.uid() = user_id`):

```sql
-- 1. Cases table
create table if not exists public.cases (
  chat_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  case_number text not null default '',
  status text not null default 'under_investigation',
  updated_at timestamptz not null default now()
);

create index if not exists idx_cases_user_updated
  on public.cases (user_id, updated_at desc);

-- 2. Messages table (cascades when parent case is deleted)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id text not null references public.cases (chat_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_user_chat_created
  on public.messages (user_id, chat_id, created_at asc);

-- 3. Enable Row Level Security
alter table public.cases enable row level security;
alter table public.messages enable row level security;

-- 4. RLS Policies for public.cases
create policy "Users can view their own cases"
  on public.cases for select
  using (auth.uid() = user_id);

create policy "Users can insert their own cases"
  on public.cases for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own cases"
  on public.cases for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own cases"
  on public.cases for delete
  using (auth.uid() = user_id);

-- 5. RLS Policies for public.messages
create policy "Users can view their own messages"
  on public.messages for select
  using (auth.uid() = user_id);

create policy "Users can insert their own messages"
  on public.messages for insert
  with check (auth.uid() = user_id);

create policy "Users can delete their own messages"
  on public.messages for delete
  using (auth.uid() = user_id);
```

---

## Local Setup & Run Guide (Windows PowerShell)

### 1. Backend

```powershell
# Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install Python dependencies
pip install -r requirements.txt

# Create local .env and fill in GEMINI_API_KEY and SUPABASE_URL
Copy-Item .env.example .env

# Run FastAPI server
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Interactive API docs: `http://127.0.0.1:8000/docs`

> Tip: If another laptop on the same Wi-Fi needs to reach your backend, run with `--host 0.0.0.0`.

### 2. Frontend (Second PowerShell Terminal)

```powershell
cd frontend
npm install

# Create frontend/.env and fill in VITE_API_BASE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
Copy-Item .env.example .env

# Start Vite dev server (http://localhost:5173)
npm run dev
```

### 3. Tests & Production Build

```powershell
# Backend security, isolation, OCR & multi-image regression tests (inside .venv)
.\.venv\Scripts\python.exe -m pytest test_api.py -v

# Frontend production build check
npm --prefix frontend run build
```

---

## API Endpoints

All `/chats` and `/chats/{chat_id}/*` endpoints require:

```http
Authorization: Bearer <supabase_access_token>
```

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :---: | :--- |
| `GET` | `/health` | Public | Returns `{"status": "ok"}` for Render health checks |
| `GET` | `/chats` | Bearer JWT | Lists all `chat_id`s owned by the authenticated user |
| `POST` | `/chats/{chat_id}/upload` | Bearer JWT | Multipart upload (`files`, optional `summary_focus`); claims ownership if new, hashes raw bytes (SHA-256), parses/OCRs, indexes chunks, returns Case Brief summary |
| `GET` | `/chats/{chat_id}/evidence` | Bearer JWT | Lists evidence files (with `evidence_id`, `type`, `sha256`, `size_bytes`, `uploaded_at`, `chunk_count`/`chunks_indexed`) for an owned case |
| `POST` | `/chats/{chat_id}/ask` | Bearer JWT | Grounded Q&A (`question`, optional `active_evidence_ids`) with citations, verbatim excerpts, `answer_type`, and two-layer abstention |
| `POST` | `/chats/{chat_id}/summarize` | Bearer JWT | Regenerates the cited Case Brief from already-indexed chunks (optional `summary_focus`) |
| `GET` | `/chats/{chat_id}/report` | Bearer JWT | Downloads an in-memory A4 forensic PDF report with `Content-Disposition` and `X-Report-SHA256` headers |
| `DELETE` | `/chats/{chat_id}` | Bearer JWT | Deletes an owned case's ChromaDB chunks, uploaded files, ownership entry, and cached state (`{"deleted": true, "chat_id": "..."}`) |
| `POST` | `/transcribe` | Public* | ElevenLabs Speech-to-Text (`scribe_v3`) for uploaded mic audio (`file`) |
| `POST` | `/speak` | Public* | ElevenLabs Text-to-Speech (`eleven_flash_v2_5`, `audio/mpeg`) for `{"text": "...", "voice_id": "..."}` |

*\*Voice endpoints require `ELEVENLABS_API_KEY` on the server.*

---

## Deployment Notes

### Backend — Render

- **Build Command:** `pip install -r requirements.txt` (keeps `tokenizers<1.0.0`, `Pillow>=10.0.0`, and `PyJWT[crypto]>=2.9.0` pinned for ChromaDB compatibility and low RAM usage).
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`
- **Environment Variables:** Set `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_TERTIARY_MODEL`, `ABSTENTION_DISTANCE_THRESHOLD`, `SUPABASE_URL`, `SUPABASE_USE_LEGACY_HS256` (and `SUPABASE_JWT_SECRET` only if `true`), plus optional `ELEVENLABS_API_KEY` / `ELEVENLABS_VOICE_ID`.
- **Storage Note:** Free-tier Render disks are ephemeral—evidence files under `uploads/` and `./forensic_db/` reset on redeploys/restarts, while Supabase Postgres preserves `public.cases` and `public.messages`.

### Frontend — Vercel

- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_BASE_URL` → your deployed Render backend URL (no trailing slash)
  - `VITE_SUPABASE_URL` → your Supabase project URL
  - `VITE_SUPABASE_ANON_KEY` → your Supabase **anon/public** key
- **Supabase Auth Settings:** Add your Vercel production URL (and `http://localhost:5173`) under **Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).

---

## Sample Case (`sample_case/`)

Includes 5 fictional forensic files (**Helix BioLabs — Incident IR-2026-1114-09**) for testing timeline correlation, citations, and abstention:
- `badge_log.csv` — Physical badge entries/exits around Server Room B2
- `server_auth.log` — SSH/sudo activity, `project_cobalt_v4.tar.gz` SCP exfiltration, and log-truncation alert
- `chat_export.txt` — Internal messages referencing spare badge `B-402` inside Locker 14
- `witness_statement.md` — Night security sighting near the East Stairwell
- `incident_report.txt` — SOC summary listing confirmed facts and unresolved items
