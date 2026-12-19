"""FOR06 ForensicQuery — FastAPI backend for chat-isolated multimodal forensic RAG."""

import io
import logging
import os
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from dotenv import load_dotenv
from elevenlabs.client import ElevenLabs
from fastapi import Body, Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse

from auth import get_current_user
from file_parser import (
    InvalidUploadError,
    MAX_UPLOAD_FILE_BYTES,
    classify_file,
    compute_evidence_fingerprint,
)
from llm_client import LLMServiceError
from rag_engine import DB_DIR, ForensicRAGEngine
from report_generator import build_forensic_report_pdf, safe_report_filename
from schemas import (
    AskRequest,
    AskResponse,
    DeleteChatResponse,
    EvidenceListResponse,
    HealthResponse,
    SpeakRequest,
    SummarizeRequest,
    SummaryOutput,
    UploadResponse,
    UserChatsResponse,
)

# Load environment variables from .env before initializing services
load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

app = FastAPI(
    title="FOR06 ForensicQuery",
    description=(
        "Chat-isolated, multimodal RAG backend for forensic case evidence "
        "with inline citations and two-layer abstention."
    ),
    version="1.0.0",
)

# Allow separate frontend apps (local or LAN/Wi-Fi) including Authorization header
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],  # Allows Authorization: Bearer <token> and Content-Type
    expose_headers=["Content-Disposition", "X-Report-SHA256"],
)

# Initialize the local ChromaDB-backed RAG engine
rag_engine = ForensicRAGEngine()

# Lightweight SQLite store mapping chat_id -> owner_user_id (gitignored inside forensic_db/)
CASE_OWNERS_DB = DB_DIR / "case_owners.sqlite3"
_owners_lock = threading.Lock()


def _init_case_owners_db() -> None:
    DB_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(CASE_OWNERS_DB) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS case_owners (
                chat_id TEXT PRIMARY KEY,
                owner_user_id TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_case_owners_owner ON case_owners(owner_user_id)"
        )
        conn.commit()


_init_case_owners_db()


def get_case_owner(chat_id: str) -> Optional[str]:
    """Return the owner_user_id for chat_id, or None if unassigned."""
    with _owners_lock, sqlite3.connect(CASE_OWNERS_DB) as conn:
        row = conn.execute(
            "SELECT owner_user_id FROM case_owners WHERE chat_id = ?",
            (chat_id,),
        ).fetchone()
    return row[0] if row else None


def save_case_owner(chat_id: str, owner_user_id: str) -> None:
    """Bind chat_id to owner_user_id atomically."""
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with _owners_lock, sqlite3.connect(CASE_OWNERS_DB) as conn:
        conn.execute(
            "INSERT OR IGNORE INTO case_owners (chat_id, owner_user_id, created_at) VALUES (?, ?, ?)",
            (chat_id, owner_user_id, now_iso),
        )
        conn.commit()


def list_user_cases(owner_user_id: str) -> List[str]:
    """Return all chat_ids owned by owner_user_id ordered by creation time."""
    with _owners_lock, sqlite3.connect(CASE_OWNERS_DB) as conn:
        rows = conn.execute(
            "SELECT chat_id FROM case_owners WHERE owner_user_id = ? ORDER BY created_at DESC",
            (owner_user_id,),
        ).fetchall()
    return [row[0] for row in rows]


def delete_case_owner(chat_id: str) -> None:
    """Remove ownership entry for chat_id if present."""
    with _owners_lock, sqlite3.connect(CASE_OWNERS_DB) as conn:
        conn.execute("DELETE FROM case_owners WHERE chat_id = ?", (chat_id,))
        conn.commit()


def assert_case_owner(
    chat_id: str,
    user_id: str,
    create_if_missing: bool = False,
) -> None:
    """Enforce strict per-user case ownership (404 if missing, 403 if owned by another user)."""
    owner = get_case_owner(chat_id)
    if owner is None:
        if create_if_missing:
            save_case_owner(chat_id, user_id)
            owner = get_case_owner(chat_id)
        else:
            raise HTTPException(
                status_code=404,
                detail=f"Case '{chat_id}' not found.",
            )
    if owner != user_id:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: you do not have access to this case.",
        )


# In-memory per-chat caches powering the forensic PDF report endpoint
CASE_EVIDENCE_META: Dict[str, List[dict]] = {}
CASE_BRIEFS: Dict[str, dict] = {}
CASE_QA_HISTORY: Dict[str, List[dict]] = {}
CASE_SUMMARY_FOCUS: Dict[str, str] = {}


@app.get("/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    """Simple public liveness probe (unauthenticated for Render health checks)."""
    return HealthResponse(status="ok")


@app.get("/chats", response_model=UserChatsResponse, tags=["Cases"])
def list_chats(current_user: dict = Depends(get_current_user)) -> UserChatsResponse:
    """Return all chat_ids owned by the authenticated user."""
    return UserChatsResponse(chats=list_user_cases(current_user["user_id"]))


@app.post("/chats/{chat_id}/upload", response_model=UploadResponse, tags=["Evidence"])
async def upload_evidence(
    chat_id: str,
    files: List[UploadFile] = File(...),
    summary_focus: Optional[str] = Form(default=None),
    current_user: dict = Depends(get_current_user),
) -> UploadResponse:
    """Upload, parse, chunk, and index evidence files under a specific (user_id, chat_id)."""
    user_id = current_user["user_id"]
    assert_case_owner(chat_id, user_id, create_if_missing=True)

    if not files:
        raise HTTPException(status_code=400, detail="At least one file is required.")

    uploaded_payload: List[tuple[str, bytes]] = []
    file_fingerprints: List[dict] = []
    for upload in files:
        filename = upload.filename or ""
        try:
            classify_file(filename, content_type=upload.content_type)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        content = await upload.read()
        if not content:
            raise HTTPException(
                status_code=400,
                detail=f"Uploaded file '{filename}' is empty.",
            )
        if len(content) > MAX_UPLOAD_FILE_BYTES:
            raise HTTPException(
                status_code=413,
                detail=(
                    f"Uploaded file '{filename}' exceeds the "
                    f"{MAX_UPLOAD_FILE_BYTES // (1024 * 1024)} MB limit."
                ),
            )
        # Fingerprint the original unmodified bytes before any preprocessing, parsing, or OCR
        file_fingerprints.append(compute_evidence_fingerprint(content))
        uploaded_payload.append((filename, content))

    try:
        response = rag_engine.ingest_files(
            chat_id=chat_id,
            uploaded_files=uploaded_payload,
            summary_focus=summary_focus,
            file_fingerprints=file_fingerprints,
            user_id=user_id,
        )
    except InvalidUploadError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LLMServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to ingest evidence files: {exc}",
        ) from exc

    # Update in-memory per-chat report caches (keyed by unique evidence_id so uploads always append)
    existing_meta = list(CASE_EVIDENCE_META.get(chat_id, []))
    meta_by_id = {
        item["evidence_id"]: item for item in existing_meta if item.get("evidence_id")
    }
    for ev in response.files_indexed:
        meta_by_id[ev.evidence_id] = ev.model_dump()
    CASE_EVIDENCE_META[chat_id] = list(meta_by_id.values())

    CASE_BRIEFS[chat_id] = response.summary.model_dump()
    if summary_focus and summary_focus.strip():
        CASE_SUMMARY_FOCUS[chat_id] = summary_focus.strip()

    return response


@app.get("/chats/{chat_id}/evidence", response_model=EvidenceListResponse, tags=["Evidence"])
def get_evidence(
    chat_id: str,
    current_user: dict = Depends(get_current_user),
) -> EvidenceListResponse:
    """List evidence files for a case; auto-claims uninitialized Supabase cases for current user."""
    user_id = current_user["user_id"]
    assert_case_owner(chat_id, user_id, create_if_missing=True)
    return EvidenceListResponse(files=rag_engine.list_evidence(chat_id, user_id=user_id))


@app.post("/chats/{chat_id}/ask", response_model=AskResponse, tags=["Q&A"])
def ask_evidence(
    chat_id: str,
    request: AskRequest,
    current_user: dict = Depends(get_current_user),
) -> AskResponse:
    """Answer a question strictly from this user's owned case (or general forensic KB if empty)."""
    user_id = current_user["user_id"]
    assert_case_owner(chat_id, user_id, create_if_missing=True)

    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    response = rag_engine.ask_question(
        chat_id=chat_id,
        question=question,
        active_evidence_ids=request.active_evidence_ids,
        user_id=user_id,
    )

    CASE_QA_HISTORY.setdefault(chat_id, []).append(
        {
            "question": question,
            "answer": response.answer,
            "abstained": response.abstained,
            "answer_type": response.answer_type,
            "citations": list(response.citations),
            "asked_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
    )

    return response


@app.get("/chats/{chat_id}/report", tags=["Report"])
def download_case_report(
    chat_id: str,
    current_user: dict = Depends(get_current_user),
) -> Response:
    """Generate and download an in-memory forensic PDF integrity & audit report."""
    user_id = current_user["user_id"]
    assert_case_owner(chat_id, user_id, create_if_missing=False)

    evidence_items = CASE_EVIDENCE_META.get(chat_id)
    if evidence_items is None:
        persisted = rag_engine.list_evidence(chat_id, user_id=user_id)
        evidence_items = [item.model_dump() for item in persisted]

    summary = CASE_BRIEFS.get(chat_id)
    qa_history = CASE_QA_HISTORY.get(chat_id, [])
    summary_focus = CASE_SUMMARY_FOCUS.get(chat_id)

    if not evidence_items and not summary and not qa_history:
        raise HTTPException(
            status_code=404,
            detail=f"No evidence, summary, or Q&A history found for chat '{chat_id}'.",
        )

    pdf_bytes, report_sha256 = build_forensic_report_pdf(
        chat_id=chat_id,
        evidence_items=evidence_items,
        summary=summary,
        qa_history=qa_history,
        summary_focus=summary_focus,
    )
    filename = safe_report_filename(chat_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Report-SHA256": report_sha256,
        },
    )


@app.post("/chats/{chat_id}/summarize", response_model=SummaryOutput, tags=["Evidence"])
def summarize_case(
    chat_id: str,
    request: Optional[SummarizeRequest] = Body(default=None),
    current_user: dict = Depends(get_current_user),
) -> SummaryOutput:
    """Regenerate the cited Case Brief from already-indexed chunks without re-uploading."""
    user_id = current_user["user_id"]
    assert_case_owner(chat_id, user_id, create_if_missing=False)

    provided_focus = (request.summary_focus or "").strip() if request and request.summary_focus else ""
    effective_focus = provided_focus or CASE_SUMMARY_FOCUS.get(chat_id)

    summary = rag_engine.summarize_chat(
        chat_id=chat_id,
        summary_focus=effective_focus,
        user_id=user_id,
    )
    if summary is None:
        raise HTTPException(
            status_code=404,
            detail=f"No indexed evidence chunks found for chat '{chat_id}'.",
        )

    CASE_BRIEFS[chat_id] = summary.model_dump()
    if provided_focus:
        CASE_SUMMARY_FOCUS[chat_id] = provided_focus

    return summary


@app.delete("/chats/{chat_id}", response_model=DeleteChatResponse, tags=["Evidence"])
def delete_chat(
    chat_id: str,
    current_user: dict = Depends(get_current_user),
) -> DeleteChatResponse:
    """Delete an owned case (returns 200 idempotently if uninitialized; 403 if owned by another user)."""
    user_id = current_user["user_id"]
    owner = get_case_owner(chat_id)
    if owner is not None and owner != user_id:
        raise HTTPException(
            status_code=403,
            detail="Forbidden: you do not have access to this case.",
        )

    rag_engine.delete_chat(chat_id, user_id=user_id)
    if owner == user_id:
        delete_case_owner(chat_id)
    CASE_EVIDENCE_META.pop(chat_id, None)
    CASE_BRIEFS.pop(chat_id, None)
    CASE_QA_HISTORY.pop(chat_id, None)
    CASE_SUMMARY_FOCUS.pop(chat_id, None)
    return DeleteChatResponse(deleted=True, chat_id=chat_id, status="deleted")


# --- Speaking Mode (ElevenLabs STT & TTS) ---

_DEFAULT_ELEVEN_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
_SPEECH_CITATION_RE = re.compile(r"\[[^\[\]]+#c\d+\]")


def _get_eleven_client() -> ElevenLabs:
    """Create an ElevenLabs SDK client from ELEVENLABS_API_KEY."""
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if not api_key or api_key == "your_elevenlabs_api_key_here":
        raise HTTPException(
            status_code=500,
            detail="ELEVENLABS_API_KEY is missing in .env",
        )
    return ElevenLabs(api_key=api_key)


def _safe_error_detail(prefix: str, exc: Exception) -> str:
    """Format an upstream error message without ever leaking API keys."""
    detail = str(exc) or exc.__class__.__name__
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if api_key:
        detail = detail.replace(api_key, "[REDACTED]")
    return f"{prefix}: {detail}"


def _clean_for_speech(text: str) -> str:
    """Strip inline citations and basic Markdown so spoken answers sound natural."""
    if not text:
        return ""
    cleaned = _SPEECH_CITATION_RE.sub("", text)
    # Remove leading Markdown heading hashes and bullet prefixes per line
    lines: List[str] = []
    for line in cleaned.splitlines():
        line = re.sub(r"^\s*#+\s*", "", line)
        line = re.sub(r"^\s*[-*+]\s+", "", line)
        lines.append(line)
    cleaned = " ".join(lines)
    # Strip Markdown emphasis and inline code delimiters
    cleaned = cleaned.replace("**", "").replace("*", "").replace("`", "")
    # Collapse extra spaces and remove stray space before punctuation
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = re.sub(r"\s+([.,!?;:])", r"\1", cleaned)
    return cleaned.strip()


@app.post("/transcribe", tags=["Voice"])
async def transcribe_audio(file: UploadFile = File(...)) -> Dict[str, str]:
    """Transcribe uploaded audio (e.g. WebM from browser mic) using ElevenLabs STT."""
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")

    client = _get_eleven_client()
    filename = file.filename or "question.webm"
    content_type = file.content_type or "audio/webm"

    try:
        result = client.speech_to_text.convert(
            file=(filename, io.BytesIO(audio_bytes), content_type),
            model_id="scribe_v3",
        )
        transcript = (getattr(result, "text", None) or "").strip()
        return {"text": transcript}
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=_safe_error_detail("ElevenLabs transcription failed", exc),
        ) from exc


@app.post("/speak", tags=["Voice"])
def speak_text(payload: SpeakRequest) -> StreamingResponse:
    """Convert answer text into MP3 speech using ElevenLabs TTS."""
    spoken_text = _clean_for_speech(payload.text)
    if not spoken_text:
        raise HTTPException(
            status_code=400,
            detail="No speakable text provided after removing formatting and citations.",
        )

    client = _get_eleven_client()
    voice_id = (
        (payload.voice_id or "").strip()
        or os.getenv("ELEVENLABS_VOICE_ID", "").strip()
        or _DEFAULT_ELEVEN_VOICE_ID
    )

    try:
        audio_stream = client.text_to_speech.convert(
            voice_id=voice_id,
            text=spoken_text,
            model_id="eleven_flash_v2_5",
            output_format="mp3_44100_128",
        )
        audio_buffer = io.BytesIO()
        for chunk in audio_stream:
            if chunk:
                audio_buffer.write(chunk)
        audio_buffer.seek(0)
        return StreamingResponse(audio_buffer, media_type="audio/mpeg")
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=_safe_error_detail("ElevenLabs speech synthesis failed", exc),
        ) from exc
