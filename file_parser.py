"""File parsing and overlapping word-based chunking for forensic evidence."""

import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

from pypdf import PdfReader

from llm_client import extract_image_facts

# Mapping of lowercase file extensions to normalized evidence types
TEXT_EXTENSIONS = {".txt", ".md", ".json"}
LOG_EXTENSIONS = {".csv", ".log"}
PDF_EXTENSIONS = {".pdf"}
IMAGE_MIME_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}

SUPPORTED_EXTENSIONS = (
    TEXT_EXTENSIONS | LOG_EXTENSIONS | PDF_EXTENSIONS | set(IMAGE_MIME_TYPES.keys())
)


def compute_evidence_fingerprint(file_bytes: bytes) -> Dict:
    """Compute SHA-256 digest, byte size, and UTC intake timestamp on raw bytes."""
    return {
        "sha256": hashlib.sha256(file_bytes).hexdigest(),
        "size_bytes": len(file_bytes),
        "uploaded_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def classify_file(filename: str) -> str:
    """Return normalized file type ('text', 'log', 'pdf', or 'image') for a filename."""
    ext = Path(filename).suffix.lower()
    if ext in LOG_EXTENSIONS:
        return "log"
    if ext in TEXT_EXTENSIONS:
        return "text"
    if ext in PDF_EXTENSIONS:
        return "pdf"
    if ext in IMAGE_MIME_TYPES:
        return "image"
    supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
    raise ValueError(f"Unsupported file type '{ext}' for '{filename}'. Supported: {supported}")


def _extract_pdf_text(content: bytes) -> str:
    """Extract text page-by-page from a PDF byte stream."""
    reader = PdfReader(io.BytesIO(content))
    pages: List[str] = []
    for index, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(f"--- Page {index} ---\n{text}")
    return "\n\n".join(pages)


def _extract_plain_text(content: bytes, ext: str) -> str:
    """Decode text, log, CSV, Markdown, or JSON bytes cleanly."""
    decoded = content.decode("utf-8-sig", errors="replace").strip()
    if ext == ".json" and decoded:
        try:
            parsed = json.loads(decoded)
            return json.dumps(parsed, indent=2, ensure_ascii=False)
        except json.JSONDecodeError:
            pass
    return decoded


def parse_file_bytes(filename: str, content: bytes) -> Tuple[str, str]:
    """Parse uploaded file bytes into (file_type, extracted_text)."""
    ext = Path(filename).suffix.lower()
    file_type = classify_file(filename)

    if file_type in ("text", "log"):
        extracted_text = _extract_plain_text(content, ext)
    elif file_type == "pdf":
        extracted_text = _extract_pdf_text(content)
    elif file_type == "image":
        mime_type = IMAGE_MIME_TYPES[ext]
        extracted_text = extract_image_facts(content, mime_type, filename)
    else:
        raise ValueError(f"Unhandled file type '{file_type}' for '{filename}'.")

    return file_type, extracted_text.strip()


def chunk_text(text: str, chunk_size: int = 200, overlap: int = 30) -> List[str]:
    """Split text into overlapping word chunks (~200 words, 30-word overlap)."""
    words = text.split()
    if not words:
        return []
    if len(words) <= chunk_size:
        return [" ".join(words)]

    step = max(1, chunk_size - overlap)
    chunks: List[str] = []
    start = 0

    while start < len(words):
        end = start + chunk_size
        chunks.append(" ".join(words[start:end]))
        if end >= len(words):
            break
        start += step

    return chunks

