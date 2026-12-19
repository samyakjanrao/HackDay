"""FOR06 ForensicQuery — FastAPI backend for chat-isolated multimodal forensic RAG."""

import logging
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from file_parser import classify_file
from rag_engine import ForensicRAGEngine
from schemas import (
    AskRequest,
    AskResponse,
    EvidenceListResponse,
    HealthResponse,
    UploadResponse,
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

# Allow separate frontend apps (local or hosted) to connect easily
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize the local ChromaDB-backed RAG engine
rag_engine = ForensicRAGEngine()


@app.get("/health", response_model=HealthResponse, tags=["System"])
def health_check() -> HealthResponse:
    """Simple liveness probe."""
    return HealthResponse(status="ok")


@app.post("/chats/{chat_id}/upload", response_model=UploadResponse, tags=["Evidence"])
async def upload_evidence(
    chat_id: str,
    files: List[UploadFile] = File(...),
    summary_focus: Optional[str] = Form(default=None),
) -> UploadResponse:
    """Upload, parse, chunk, and index evidence files under a specific chat_id."""
    if not files:
        raise HTTPException(status_code=400, detail="At least one file is required.")

    uploaded_payload: List[tuple[str, bytes]] = []
    for upload in files:
        filename = upload.filename or ""
        try:
            classify_file(filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        content = await upload.read()
        if not content:
            raise HTTPException(
                status_code=400,
                detail=f"Uploaded file '{filename}' is empty.",
            )
        uploaded_payload.append((filename, content))

    try:
        return rag_engine.ingest_files(
            chat_id=chat_id,
            uploaded_files=uploaded_payload,
            summary_focus=summary_focus,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to ingest evidence files: {exc}",
        ) from exc


@app.get("/chats/{chat_id}/evidence", response_model=EvidenceListResponse, tags=["Evidence"])
def get_evidence(chat_id: str) -> EvidenceListResponse:
    """List all evidence files indexed under a specific chat_id."""
    return EvidenceListResponse(files=rag_engine.list_evidence(chat_id))


@app.post("/chats/{chat_id}/ask", response_model=AskResponse, tags=["Q&A"])
def ask_evidence(chat_id: str, request: AskRequest) -> AskResponse:
    """Answer a question strictly from this chat's evidence with citations and abstention."""
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    return rag_engine.ask_question(
        chat_id=chat_id,
        question=question,
        active_evidence_ids=request.active_evidence_ids,
    )
