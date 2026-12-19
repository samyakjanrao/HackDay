"""File parsing and overlapping word-based chunking for forensic evidence."""

import hashlib
import io
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader

from llm_client import extract_image_facts

# Safe upload limits for Render Free Tier (512 MB RAM)
MAX_UPLOAD_FILE_BYTES = 25 * 1024 * 1024  # 25 MB per file
MAX_IMAGE_SIDE_PX = 1600
JPEG_QUALITY = 85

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
IMAGE_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}

SUPPORTED_EXTENSIONS = (
    TEXT_EXTENSIONS | LOG_EXTENSIONS | PDF_EXTENSIONS | set(IMAGE_MIME_TYPES.keys())
)


class InvalidUploadError(ValueError):
    """Raised when an uploaded file is unsupported, empty, or corrupted."""


def compute_evidence_fingerprint(file_bytes: bytes) -> Dict:
    """Compute SHA-256 digest, byte size, and UTC intake timestamp on raw bytes."""
    return {
        "sha256": hashlib.sha256(file_bytes).hexdigest(),
        "size_bytes": len(file_bytes),
        "uploaded_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def classify_file(filename: str, content_type: Optional[str] = None) -> str:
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
    if content_type and content_type.split(";", 1)[0].strip().lower() in IMAGE_CONTENT_TYPES:
        return "image"
    supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
    raise InvalidUploadError(
        f"Unsupported file type '{ext}' for '{filename}'. Supported: {supported}"
    )


def preprocess_image_bytes(content: bytes, filename: str) -> bytes:
    """Normalize camera/uploaded images in memory for low-RAM, upright JPEG OCR.

    - Applies EXIF orientation so phone/webcam photos are upright.
    - Scales down proportionally so the longest side is at most 1600px (never upscales).
    - Converts non-RGB modes (RGBA, LA, CMYK, P, etc.) to RGB (white background for alpha).
    - Re-encodes as optimized in-memory JPEG (quality=85).
    """
    try:
        with Image.open(io.BytesIO(content)) as img:
            img = ImageOps.exif_transpose(img)
            img.load()

            # Resize proportionally only if oversized
            if max(img.size) > MAX_IMAGE_SIDE_PX:
                img.thumbnail((MAX_IMAGE_SIDE_PX, MAX_IMAGE_SIDE_PX), Image.Resampling.LANCZOS)

            # Convert non-RGB modes safely (composite alpha onto white so dark text stays legible)
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (255, 255, 255))
                background.paste(rgba, mask=rgba.split()[-1])
                img = background
            elif img.mode != "RGB":
                img = img.convert("RGB")

            output = io.BytesIO()
            img.save(output, format="JPEG", quality=JPEG_QUALITY, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise InvalidUploadError(
            f"Image file '{filename}' is corrupted or unreadable."
        ) from exc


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


def parse_file_bytes(
    filename: str,
    content: bytes,
    content_type: Optional[str] = None,
) -> Tuple[str, str]:
    """Parse uploaded file bytes into (file_type, extracted_text)."""
    ext = Path(filename).suffix.lower()
    file_type = classify_file(filename, content_type=content_type)

    if file_type in ("text", "log"):
        extracted_text = _extract_plain_text(content, ext)
    elif file_type == "pdf":
        extracted_text = _extract_pdf_text(content)
    elif file_type == "image":
        jpeg_bytes = preprocess_image_bytes(content, filename)
        extracted_text = extract_image_facts(jpeg_bytes, "image/jpeg", filename)
        if not extracted_text or not extracted_text.strip():
            extracted_text = (
                "VERBATIM VISIBLE TEXT (OCR):\n"
                "[No readable text detected]\n\n"
                "FACTUAL VISUAL DESCRIPTION:\n"
                f"Uploaded image evidence '{filename}' appears blank, dark, or contains no "
                "clearly distinguishable text or details."
            )
    else:
        raise InvalidUploadError(f"Unhandled file type '{file_type}' for '{filename}'.")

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

