"""Pydantic schemas defining the API contract and structured LLM outputs."""

from typing import List, Optional
from pydantic import BaseModel, Field


# --- Public API Schemas ---

class HealthResponse(BaseModel):
    status: str = "ok"


class EvidenceFile(BaseModel):
    evidence_id: str = Field(..., description="Unique evidence ID within a chat, e.g. 'e1'")
    name: str = Field(..., description="Original uploaded file name, e.g. 'badge_log.csv'")
    type: str = Field(..., description="Normalized file type: 'text', 'log', 'pdf', or 'image'")


class SummaryOutput(BaseModel):
    key_points: List[str] = Field(
        default_factory=list,
        description="Bullet points ending with inline citations like [filename#c1]",
    )
    citations: List[str] = Field(
        default_factory=list,
        description="Unique citation IDs referenced in key_points",
    )


class UploadResponse(BaseModel):
    chat_id: str
    files_indexed: List[EvidenceFile]
    chunk_count: int
    summary: SummaryOutput


class EvidenceListResponse(BaseModel):
    files: List[EvidenceFile]


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, description="Investigator's question")
    active_evidence_ids: Optional[List[str]] = Field(
        default=None,
        description="Optional list of evidence_ids to restrict retrieval to",
    )


class Excerpt(BaseModel):
    source: str = Field(..., description="Chunk citation ID, e.g. 'badge_log.csv#c3'")
    text: str = Field(..., description="Exact retrieved text chunk")


class AskResponse(BaseModel):
    answer: str
    abstained: bool
    citations: List[str]
    excerpts: List[Excerpt]


# --- Internal Structured Output Schemas for Gemini ---

class LLMSummaryResponse(BaseModel):
    key_points: List[str]
    citations: List[str]


class LLMQAResponse(BaseModel):
    answer: str
    abstained: bool
    citations: List[str]
