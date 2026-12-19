"""In-memory forensic PDF report generator using fpdf2."""

import hashlib
import re
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from fpdf import FPDF
from fpdf.enums import XPos, YPos

# Common Unicode punctuation replacements for core latin-1 PDF fonts
_UNICODE_REPLACEMENTS = {
    "\u2014": "--",   # em dash
    "\u2013": "-",    # en dash
    "\u2018": "'",    # left single quote
    "\u2019": "'",    # right single quote
    "\u201c": '"',    # left double quote
    "\u201d": '"',    # right double quote
    "\u2022": "-",    # bullet
    "\u2026": "...",  # ellipsis
    "\u2192": "->",   # right arrow
    "\u2190": "<-",   # left arrow
    "\u2194": "<->",  # left-right arrow
    "\u00a0": " ",    # non-breaking space
    "\u00b7": ".",    # middle dot
    "\u200b": "",     # zero-width space
    "\u2212": "-",    # minus sign
}


def safe_report_filename(chat_id: str) -> str:
    """Sanitize chat_id into a safe PDF download filename."""
    slug = re.sub(r"[^A-Za-z0-9_-]+", "_", (chat_id or "").strip()).strip("_")
    if not slug:
        slug = "case"
    return f"forensic_report_{slug}.pdf"


def _break_long_tokens(text: str, max_len: int = 64) -> str:
    """Insert breakable spaces inside very long unbroken tokens so multi_cell wraps cleanly."""
    parts: List[str] = []
    for line in text.splitlines() or [""]:
        words = line.split(" ")
        safe_words: List[str] = []
        for word in words:
            if len(word) <= max_len:
                safe_words.append(word)
            else:
                chunks = [word[i : i + max_len] for i in range(0, len(word), max_len)]
                safe_words.append(" ".join(chunks))
        parts.append(" ".join(safe_words))
    return "\n".join(parts)


def _safe_text(value: object, max_token_len: int = 64) -> str:
    """Normalize Unicode punctuation and encode safely to latin-1 for core PDF fonts."""
    text = "" if value is None else str(value)
    for src, dst in _UNICODE_REPLACEMENTS.items():
        text = text.replace(src, dst)
    text = text.replace("\t", "    ").replace("\r\n", "\n").replace("\r", "\n")
    text = text.encode("latin-1", errors="replace").decode("latin-1")
    if max_token_len > 0:
        text = _break_long_tokens(text, max_len=max_token_len)
    return text


def _format_size(size_bytes: Optional[int]) -> str:
    """Format byte size into a human-readable string."""
    if size_bytes is None:
        return "N/A"
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / (1024 * 1024):.2f} MB"


class ForensicReportPDF(FPDF):
    """A4 PDF layout with forensic header, UTC timestamp, and page numbering."""

    def __init__(self, case_id: str, generated_at: str) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.case_id = _safe_text(case_id)
        self.generated_at = _safe_text(generated_at)
        self.alias_nb_pages()
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(left=14, top=22, right=14)

    def header(self) -> None:
        self.set_y(10)
        self.set_font("Helvetica", "B", 8)
        self.set_text_color(70, 80, 95)
        self.cell(
            95,
            5,
            _safe_text(f"FOR06 ForensicQuery | Case: {self.case_id}"),
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
            align="L",
        )
        self.set_font("Helvetica", "", 8)
        self.cell(
            0,
            5,
            _safe_text(f"Generated: {self.generated_at}"),
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
            align="R",
        )
        self.set_draw_color(200, 210, 220)
        self.set_line_width(0.3)
        self.line(14, 16, 196, 16)
        self.ln(3)

    def footer(self) -> None:
        self.set_y(-13)
        self.set_draw_color(210, 215, 220)
        self.set_line_width(0.2)
        self.line(14, self.get_y(), 196, self.get_y())
        self.set_font("Helvetica", "", 8)
        self.set_text_color(110, 120, 130)
        self.cell(
            120,
            6,
            "Read-only forensic export | Grounded citations & SHA-256 intake integrity",
            new_x=XPos.RIGHT,
            new_y=YPos.TOP,
            align="L",
        )
        self.cell(
            0,
            6,
            f"Page {self.page_no()}/{{nb}}",
            new_x=XPos.LMARGIN,
            new_y=YPos.NEXT,
            align="R",
        )


def _render_section_heading(pdf: FPDF, title: str) -> None:
    pdf.ln(3)
    pdf.set_fill_color(234, 240, 248)
    pdf.set_text_color(20, 42, 74)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(
        0,
        7.5,
        _safe_text(title),
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
        align="L",
    )
    pdf.ln(2)


def build_forensic_report_pdf(
    chat_id: str,
    evidence_items: List[Dict],
    summary: Optional[Dict] = None,
    qa_history: Optional[List[Dict]] = None,
    summary_focus: Optional[str] = None,
) -> Tuple[bytes, str]:
    """Build an in-memory A4 forensic report PDF and return (pdf_bytes, sha256_hex)."""
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    evidence_list = evidence_items or []
    qa_list = qa_history or []

    pdf = ForensicReportPDF(case_id=chat_id, generated_at=generated_at)
    pdf.add_page()

    # --- Title Block ---
    pdf.set_fill_color(18, 34, 58)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(
        0,
        11,
        "  FOR06 ForensicQuery -- Case Integrity & Audit Report",
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
        align="L",
    )

    pdf.set_fill_color(245, 247, 250)
    pdf.set_draw_color(210, 218, 228)
    pdf.set_text_color(35, 45, 60)
    pdf.set_font("Helvetica", "", 9.5)

    meta_lines = [
        f"Case ID: {chat_id}",
        f"Generated (UTC): {generated_at}",
        f"Total Evidence Files: {len(evidence_list)}    |    Total Q&A Entries: {len(qa_list)}",
    ]
    if summary_focus and summary_focus.strip():
        meta_lines.append(f"Summary Focus: {summary_focus.strip()}")

    pdf.multi_cell(
        0,
        6,
        _safe_text("\n".join(meta_lines)),
        border=1,
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.ln(3)

    # --- Section 1: Evidence Registry & SHA-256 Integrity Fingerprints ---
    _render_section_heading(pdf, "Section 1 -- Evidence Registry & SHA-256 Integrity Fingerprints")
    if not evidence_list:
        pdf.set_font("Helvetica", "I", 9.5)
        pdf.set_text_color(100, 105, 115)
        pdf.cell(0, 6, "No evidence files registered for this case.", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        for idx, item in enumerate(evidence_list, start=1):
            name = item.get("name", "unknown")
            evidence_id = item.get("evidence_id", "N/A")
            file_type = item.get("type", "N/A")
            size_text = _format_size(item.get("size_bytes"))
            uploaded_at = item.get("uploaded_at") or "N/A"
            chunk_count = item.get("chunk_count")
            sha256 = item.get("sha256") or "N/A (not recorded)"

            chunks_part = f" | Chunks: {chunk_count}" if chunk_count is not None else ""

            pdf.set_draw_color(218, 224, 232)
            pdf.set_fill_color(251, 252, 254)
            pdf.set_text_color(20, 30, 45)
            pdf.set_font("Helvetica", "B", 9.5)
            pdf.multi_cell(
                0,
                5.5,
                _safe_text(f"{idx}. {name}  [{evidence_id}]"),
                border="TLR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.set_font("Helvetica", "", 8.5)
            pdf.set_text_color(60, 70, 85)
            pdf.multi_cell(
                0,
                5,
                _safe_text(
                    f"Type: {file_type} | Size: {size_text} | Uploaded (UTC): {uploaded_at}{chunks_part}"
                ),
                border="LR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.set_font("Courier", "", 7.8)
            pdf.set_text_color(30, 45, 65)
            # Keep 64-char SHA-256 hex digest unbroken on a single line
            pdf.multi_cell(
                0,
                5,
                _safe_text(f"SHA-256: {sha256}", max_token_len=0),
                border="BLR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.ln(2)

    # --- Section 2: Case Brief (Cited Summary) ---
    _render_section_heading(pdf, "Section 2 -- Case Brief (Cited Summary)")
    key_points = (summary or {}).get("key_points") or []
    summary_citations = (summary or {}).get("citations") or []

    if not key_points:
        pdf.set_font("Helvetica", "I", 9.5)
        pdf.set_text_color(100, 105, 115)
        pdf.cell(0, 6, "No case brief summary recorded yet.", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        pdf.set_font("Helvetica", "", 9.2)
        pdf.set_text_color(30, 35, 45)
        for point in key_points:
            pdf.multi_cell(
                0,
                5.3,
                _safe_text(f"- {point}"),
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.ln(0.8)

        if summary_citations:
            pdf.ln(1)
            pdf.set_font("Helvetica", "B", 8.5)
            pdf.set_text_color(45, 60, 80)
            pdf.multi_cell(
                0,
                5,
                _safe_text(f"Referenced Citations: {', '.join(summary_citations)}"),
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

    # --- Section 3: Grounded Q&A Audit Log ---
    _render_section_heading(pdf, "Section 3 -- Grounded Q&A Audit Log")
    if not qa_list:
        pdf.set_font("Helvetica", "I", 9.5)
        pdf.set_text_color(100, 105, 115)
        pdf.cell(0, 6, "No investigator questions recorded in this session.", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        for idx, entry in enumerate(qa_list, start=1):
            question = entry.get("question", "")
            answer = entry.get("answer", "")
            abstained = bool(entry.get("abstained", False))
            citations = entry.get("citations") or []
            asked_at = entry.get("asked_at") or "N/A"

            pdf.set_draw_color(218, 224, 232)
            pdf.set_fill_color(250, 251, 253)
            pdf.set_text_color(20, 30, 45)
            pdf.set_font("Helvetica", "B", 9.5)
            pdf.multi_cell(
                0,
                5.5,
                _safe_text(f"Q{idx}: {question}"),
                border="TLR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.set_font("Helvetica", "", 8)
            pdf.set_text_color(95, 105, 120)
            pdf.cell(
                0,
                4.8,
                _safe_text(f"Asked (UTC): {asked_at}"),
                border="LR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

            # Visual status indicator: green=grounded case evidence, blue/slate=general forensic KB, amber=abstained
            answer_type = entry.get("answer_type")
            if abstained or answer_type == "abstained":
                pdf.set_text_color(175, 105, 0)
                status_text = "STATUS: ABSTAINED (Insufficient Evidence)"
            elif answer_type == "general_forensic":
                pdf.set_text_color(38, 86, 148)
                status_text = "STATUS: GENERAL FORENSIC REFERENCE"
            else:
                pdf.set_text_color(20, 125, 58)
                status_text = "STATUS: GROUNDED ANSWER"

            pdf.set_font("Helvetica", "B", 8.5)
            pdf.cell(
                0,
                5.2,
                status_text,
                border="LR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

            pdf.set_font("Helvetica", "", 9)
            pdf.set_text_color(30, 35, 45)
            pdf.multi_cell(
                0,
                5.2,
                _safe_text(answer),
                border="LR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )

            citations_line = f"Citations: {', '.join(citations)}" if citations else "Citations: None"
            pdf.set_font("Helvetica", "I", 8.2)
            pdf.set_text_color(70, 82, 98)
            pdf.multi_cell(
                0,
                5,
                _safe_text(citations_line),
                border="BLR",
                fill=True,
                new_x=XPos.LMARGIN,
                new_y=YPos.NEXT,
            )
            pdf.ln(2.5)

    # --- Verification Note ---
    pdf.ln(2)
    pdf.set_fill_color(242, 245, 249)
    pdf.set_draw_color(195, 205, 218)
    pdf.set_text_color(55, 65, 80)
    pdf.set_font("Helvetica", "B", 8.5)
    pdf.cell(
        0,
        5.5,
        "Verification Note",
        border="TLR",
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )
    pdf.set_font("Helvetica", "", 8)
    pdf.multi_cell(
        0,
        4.6,
        _safe_text(
            "Each SHA-256 fingerprint above was computed over the raw, unmodified uploaded "
            "file bytes prior to parsing, text extraction, or image transcription. All Q&A "
            "responses are strictly isolated by case ID and gated by a two-layer abstention "
            "check (ChromaDB distance threshold + LLM grounding verification) to prevent "
            "unsupported claims. Verify this PDF itself using the X-Report-SHA256 HTTP header."
        ),
        border="BLR",
        fill=True,
        new_x=XPos.LMARGIN,
        new_y=YPos.NEXT,
    )

    pdf_bytes = bytes(pdf.output())
    report_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    return pdf_bytes, report_sha256
