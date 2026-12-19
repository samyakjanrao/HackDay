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
    sha256: Optional[str] = Field(
        default=None,
        description="Lowercase SHA-256 hex digest of original uploaded bytes",
    )
    size_bytes: Optional[int] = Field(
        default=None,
        description="Size of original uploaded file in bytes",
    )
    uploaded_at: Optional[str] = Field(
        default=None,
        description="UTC ISO-8601 upload timestamp ending in Z",
    )
    chunk_count: Optional[int] = Field(
        default=None,
        description="Number of indexed text chunks extracted from this file",
    )
    chunks_indexed: Optional[int] = Field(
        default=None,
        description="Alias for chunk_count showing chunks written for this upload",
    )
    filename: Optional[str] = Field(
        default=None,
        description="Alias for name matching uploaded file name",
    )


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
    answer_type: Optional[str] = Field(
        default=None,
        description="Response mode: 'case_evidence', 'general_forensic', or 'abstained'",
    )


class SummarizeRequest(BaseModel):
    summary_focus: Optional[str] = Field(
        default=None,
        description="Optional priority investigation topic to emphasize in the Case Brief",
    )


class DeleteChatResponse(BaseModel):
    deleted: bool = True
    chat_id: str
    status: str = "deleted"


class UserChatsResponse(BaseModel):
    chats: List[str] = Field(
        default_factory=list,
        description="List of chat_ids owned by the authenticated user",
    )


class SpeakRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None


# --- Internal Structured Output Schemas for Gemini ---

class LLMSummaryResponse(BaseModel):
    key_points: List[str]
    citations: List[str]


class LLMQAResponse(BaseModel):
    answer: str
    abstained: bool
    citations: List[str]
    answer_type: Optional[str] = None
