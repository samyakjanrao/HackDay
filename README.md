# FOR06 ForensicQuery — Backend API

A beginner-friendly, **chat-isolated multimodal RAG backend** built with **FastAPI**, **ChromaDB** (local default embeddings), and **Google Gemini** (`google-genai` SDK) for investigating forensic case evidence with inline citations and two-layer abstention.

---

## Features

- **Strict Chat Isolation:** Every chunk and uploaded file is tagged with `chat_id`, `evidence_id`, `file_name`, `file_type`, and `citation` (e.g., `badge_log.csv#c1`). All ChromaDB queries filter strictly by `chat_id`.
- **Multimodal Ingestion:** Supports `.txt`, `.md`, `.csv`, `.json`, `.log`, `.pdf` (`pypdf`), and images (`.png`, `.jpg`, `.jpeg`, `.webp` transcribed factually by Gemini).
- **Local Vector Storage:** Uses ChromaDB `PersistentClient` saved to `./forensic_db` with ChromaDB's built-in default local embeddings (no paid embedding API required).
- **Guided Summary ("Base Data" Blueprint):** Automatically summarizes uploaded evidence around timeline, people, locations/devices/IDs, and anomalies—plus any optional `summary_focus`.
- **Two-Layer Abstention Gate:**
  - **Layer 1 (Distance Check):** Abstains immediately without calling the LLM if no chunks match or the best distance exceeds `ABSTENTION_DISTANCE_THRESHOLD`.
  - **Layer 2 (LLM Grounding Check):** Uses Gemini structured JSON output to abstain whenever chunks don't directly prove the answer.
- **Rate-Limit Resilience:** Automatically falls back from `GEMINI_MODEL` to `GEMINI_FALLBACK_MODEL` on `429` / rate-limit errors, and returns raw matching excerpts if both models fail.

---

## Project Structure

```text
.
├── main.py             # FastAPI app, CORS config, and API routes
├── rag_engine.py       # Chat-isolated ChromaDB engine, blueprint summary & Q&A
├── llm_client.py       # google-genai SDK wrapper with fallback & structured JSON
├── file_parser.py      # Text/log/PDF/image parsing and ~200-word overlapping chunker
├── schemas.py          # Pydantic request/response and LLM output schemas
├── requirements.txt    # Python dependencies
├── .env.example        # Environment variable template
├── test_api.py         # End-to-end test script
└── sample_case/        # 5 fictional forensic files forming one cohesive mystery
    ├── badge_log.csv
    ├── server_auth.log
    ├── chat_export.txt
    ├── witness_statement.md
    └── incident_report.txt
```

---

## Windows PowerShell Setup

1. **Create and activate a virtual environment**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
   > If PowerShell blocks activation, run:
   > ```powershell
   > Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
   > ```

2. **Install dependencies**
   ```powershell
   pip install -r requirements.txt
   ```

3. **Configure environment variables**
   ```powershell
   Copy-Item .env.example .env
   ```
   Open `.env` and set your `GEMINI_API_KEY`:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   GEMINI_MODEL=gemini-4-hydrogen
   GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
   ABSTENTION_DISTANCE_THRESHOLD=1.25
   ```

4. **Start the server**
   ```powershell
   uvicorn main:app --reload --port 8000
   ```
   Interactive Swagger docs will be available at:
   - `http://127.0.0.1:8000/docs`

5. **Run the end-to-end tests** (in a second PowerShell terminal with `.venv` activated)
   ```powershell
   python test_api.py
   ```

---

## API Contract

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns `{"status": "ok"}` |
| `POST` | `/chats/{chat_id}/upload` | `multipart/form-data` with `files` (multiple) and optional `summary_focus` |
| `GET` | `/chats/{chat_id}/evidence` | Lists indexed files for `chat_id` |
| `POST` | `/chats/{chat_id}/ask` | JSON `{"question": "...", "active_evidence_ids": [...]}` |

### Example `POST /chats/case_1/ask`
```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/chats/case_1/ask" `
  -Method Post `
  -ContentType "application/json" `
  -Body '{"question": "Who entered the server room after midnight?", "active_evidence_ids": ["e1"]}'
```

---

## Sample Mystery (`sample_case/`)

The included fictional case (**Helix BioLabs — Incident IR-2026-1114-09**) covers the unauthorized exfiltration of `project_cobalt_v4.tar.gz` from `SRV-COBALT-02` after midnight on `2026-11-15`:
- `badge_log.csv` — Physical badge entries/exits showing `B-402` leaving at 21:19 then re-entering Server Room B2 at 00:42.
- `server_auth.log` — SSH, sudo, archive creation, outbound SCP to `198.51.100.44`, and `/var/log/auth.log` truncation alert.
- `chat_export.txt` — Messages revealing spare badge `B-402` was left inside Locker 14.
- `witness_statement.md` — Night security sighting of someone shorter than Marcus Vance near Server Room B2.
- `incident_report.txt` — SOC summary explicitly listing unresolved items (ideal for verifying abstention).
