"""Google Gemini client wrapper with structured JSON output and automatic fallback."""

import json
import logging
import os
import random
import re
import time
from typing import Dict, List, Optional

from google import genai
from google.genai import types

from schemas import LLMQAResponse, LLMSummaryResponse, SummaryOutput

logger = logging.getLogger(__name__)

ABSTENTION_MESSAGE = (
    "Insufficient evidence in the uploaded case files to answer this question."
)

CITATION_PATTERN = re.compile(r"\[([^\[\]]+#c\d+)\]")


class LLMServiceError(RuntimeError):
    """Raised when all Gemini models fail after retries (e.g. 429/503)."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.status_code = status_code


def _redact_api_key(text: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        text = text.replace(api_key, "[REDACTED]")
    return text


def _get_client() -> genai.Client:
    """Create a Gemini client using GEMINI_API_KEY from the environment."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your key."
        )
    return genai.Client(api_key=api_key)


def _get_models() -> List[str]:
    """Return deduplicated ordered list of primary, fallback, and tertiary Gemini models."""
    candidates = [
        os.getenv("GEMINI_MODEL", "gemini-3.8-flash").strip(),
        os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite").strip(),
        os.getenv("GEMINI_TERTIARY_MODEL", "gemini-3.1-flash-lite").strip(),
    ]
    models: List[str] = []
    seen = set()
    for name in candidates:
        if name and name not in seen:
            seen.add(name)
            models.append(name)
    return models


def _is_retryable_error(exc: Exception) -> bool:
    """Detect HTTP 429 / 503 / quota / transient unavailability errors."""
    code = getattr(exc, "code", None)
    status = str(getattr(exc, "status", "") or "").upper()
    msg = str(exc).lower()
    return (
        code in (429, 503)
        or status in ("RESOURCE_EXHAUSTED", "UNAVAILABLE")
        or "429" in msg
        or "503" in msg
        or "unavailable" in msg
        or "resource_exhausted" in msg
        or "rate limit" in msg
        or "quota" in msg
    )


def _generate_with_fallback(
    contents,
    config: Optional[types.GenerateContentConfig] = None,
):
    """Call Gemini models in order with up to 3 attempts per model and backoff on 429/503."""
    client = _get_client()
    models = _get_models()
    if not models:
        raise RuntimeError("No Gemini models configured.")

    retry_base_delays = (1.5, 3.0)
    max_attempts = len(retry_base_delays) + 1  # 3 attempts per model
    last_exc: Optional[Exception] = None

    for idx, model_name in enumerate(models):
        for attempt in range(max_attempts):
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
            except Exception as exc:
                last_exc = exc
                if _is_retryable_error(exc):
                    if attempt < max_attempts - 1:
                        delay = retry_base_delays[attempt] + random.uniform(0.1, 0.5)
                        logger.warning(
                            "Model '%s' attempt %d/%d hit retryable error (%s). Retrying in %.2fs.",
                            model_name,
                            attempt + 1,
                            max_attempts,
                            exc,
                            delay,
                        )
                        time.sleep(delay)
                        continue
                    if idx + 1 < len(models):
                        logger.warning(
                            "Model '%s' exhausted %d attempts (%s). Falling back to '%s'.",
                            model_name,
                            max_attempts,
                            exc,
                            models[idx + 1],
                        )
                        break
                    logger.warning(
                        "Model '%s' exhausted %d attempts (%s). No fallback models remaining.",
                        model_name,
                        max_attempts,
                        exc,
                    )
                raise
    assert last_exc is not None
    raise last_exc


def extract_citations_from_text(text: str) -> List[str]:
    """Extract unique citation IDs like 'badge_log.csv#c1' from inline [brackets]."""
    seen = set()
    citations: List[str] = []
    for match in CITATION_PATTERN.findall(text):
        cleaned = match.strip()
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            citations.append(cleaned)
    return citations


def extract_image_facts(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    file_name: str = "photo.jpg",
) -> str:
    """Extract verbatim OCR text and strictly factual visual description via Gemini Vision."""
    prompt = (
        f"You are a forensic evidence intake specialist analyzing the image '{file_name}'.\n"
        "Respond with plain text formatted in EXACTLY these two labeled sections:\n\n"
        "VERBATIM VISIBLE TEXT (OCR):\n"
        "- Transcribe every readable character, word, number, date, timestamp, ID, receipt "
        "line, handwritten note, badge label, header, serial number, IP address, or screen text "
        "EXACTLY as shown, preserving line breaks.\n"
        "- Mark unclear or unreadable portions as [illegible].\n"
        "- NEVER fabricate, autocomplete, or guess missing text.\n"
        "- If the image contains no readable text (or is blank/dark), write: "
        "[No readable text visible]\n\n"
        "FACTUAL VISUAL DESCRIPTION:\n"
        "- Provide a concise, strictly observable description of the document/object type, "
        "visible people or objects, stamps, labels, layout, colors, timestamps, lighting, and "
        "notable physical details.\n"
        "- Zero speculation, motive inference, or identity guessing.\n"
        "- If the image is blank or very dark, state that factually."
    )

    response = None
    try:
        response = _generate_with_fallback(
            contents=[
                prompt,
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            ]
        )
    except Exception as exc:
        safe_msg = _redact_api_key(str(exc) or exc.__class__.__name__)
        if _is_retryable_error(exc):
            code = getattr(exc, "code", None)
            status_code = 429 if code == 429 or "429" in safe_msg else 503
            raise LLMServiceError(
                f"Gemini Vision OCR is temporarily unavailable after retries across all "
                f"configured models ({safe_msg}). Please try uploading '{file_name}' again shortly.",
                status_code=status_code,
            ) from exc
        raise RuntimeError(
            f"Gemini Vision OCR failed for '{file_name}': {safe_msg}"
        ) from exc

    text = (getattr(response, "text", None) or "").strip()
    if not text or len(text) < 10:
        return (
            "VERBATIM VISIBLE TEXT (OCR):\n[No readable text visible]\n\n"
            f"FACTUAL VISUAL DESCRIPTION:\nImage '{file_name}' was processed, but appears "
            "blank, dark, or contains no clearly visible text or details."
        )
    if "FACTUAL VISUAL DESCRIPTION" not in text.upper():
        text = (
            f"{text}\n\n"
            "FACTUAL VISUAL DESCRIPTION:\n"
            f"Uploaded image evidence '{file_name}' (sparse OCR output; see visible text above)."
        )
    return text


def _format_chunks_for_prompt(chunks: List[Dict]) -> str:
    """Format retrieved chunks with explicit citation tags and evidence IDs for Gemini."""
    blocks = []
    for chunk in chunks:
        citation = chunk["citation"]
        text = chunk["text"]
        meta = chunk.get("metadata") or {}
        evidence_id = meta.get("evidence_id")
        file_name = meta.get("file_name")
        if evidence_id and file_name:
            header = f"[{citation}] (evidence_id: {evidence_id}, file_name: {file_name})"
        elif evidence_id:
            header = f"[{citation}] (evidence_id: {evidence_id})"
        else:
            header = f"[{citation}]"
        blocks.append(f"{header}\n{text}")
    return "\n\n---\n\n".join(blocks)


def generate_guided_summary(chunks: List[Dict], topics: List[str]) -> SummaryOutput:
    """Generate a cited forensic base-data summary aligned with the blueprint topics."""
    if not chunks:
        return SummaryOutput(
            key_points=["No evidence found."],
            citations=[],
        )

    evidence_block = _format_chunks_for_prompt(chunks)
    topics_block = "\n".join(f"{idx + 1}. {topic}" for idx, topic in enumerate(topics))

    system_instruction = (
        "You are FOR06 ForensicQuery, a strict forensic evidence summarization assistant.\n"
        "Rules:\n"
        "- Use ONLY the facts explicitly stated in the provided evidence chunks.\n"
        "- Do NOT speculate or add outside knowledge.\n"
        "- Cover each blueprint topic in order.\n"
        "- Every factual bullet point in key_points MUST end with an inline citation "
        "matching a provided chunk ID, formatted exactly like [filename#c1].\n"
        "- If multiple chunks support a point, cite them like [file_a#c1] [file_b#c2].\n"
        "- If a topic has NO supporting evidence in the chunks, include a bullet point "
        "reading: '<Topic>: No evidence found.'\n"
        "- Populate the citations array with every unique citation ID used (without brackets)."
    )

    user_prompt = (
        f"BLUEPRINT TOPICS:\n{topics_block}\n\n"
        f"EVIDENCE CHUNKS:\n{evidence_block}\n\n"
        "Produce the structured JSON summary now."
    )

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        response_mime_type="application/json",
        response_schema=LLMSummaryResponse,
        temperature=0.0,
    )

    try:
        response = _generate_with_fallback(contents=user_prompt, config=config)
        data = json.loads(response.text)
        parsed = LLMSummaryResponse.model_validate(data)

        valid_citations = {c["citation"] for c in chunks}
        inline_citations = extract_citations_from_text(" ".join(parsed.key_points))
        combined: List[str] = []
        seen = set()
        for cit in list(parsed.citations) + inline_citations:
            cleaned = cit.strip().strip("[]")
            if cleaned in valid_citations and cleaned not in seen:
                seen.add(cleaned)
                combined.append(cleaned)

        return SummaryOutput(key_points=parsed.key_points, citations=combined)
    except Exception as exc:
        logger.error("Guided summary generation failed: %s", exc)
        fallback_points = []
        fallback_citations = []
        for chunk in chunks[:5]:
            snippet = " ".join(chunk["text"].split()[:30])
            cit = chunk["citation"]
            fallback_points.append(
                f"Summary unavailable (LLM error); raw excerpt: {snippet}... [{cit}]"
            )
            fallback_citations.append(cit)
        return SummaryOutput(key_points=fallback_points, citations=fallback_citations)


def answer_question_grounded(
    question: str,
    chunks: List[Dict],
    kb_chunks: Optional[List[Dict]] = None,
) -> LLMQAResponse:
    """Single-call router & grounding check across case evidence and general forensic KB."""
    evidence_block = (
        _format_chunks_for_prompt(chunks)
        if chunks
        else "(No uploaded case evidence chunks matched for this chat.)"
    )
    kb_block = (
        _format_chunks_for_prompt(kb_chunks)
        if kb_chunks
        else "(No general forensic reference chunks matched.)"
    )

    system_instruction = (
        "You are FOR06 ForensicQuery, a forensic investigation assistant with strict evidence "
        "grounding and a built-in general forensic reference mode.\n"
        "Classify the user's question into EXACTLY ONE of the three modes below:\n\n"
        "1. CASE-SPECIFIC QUESTION (answer_type: \"case_evidence\" or \"abstained\"):\n"
        "   - Applies whenever the question asks about a specific person, suspect, witness, "
        "company, file name, badge ID, device serial, IP address, timestamp, location, "
        "incident, locker, buyer, amount, or payment.\n"
        "   - Use ONLY the CASE EVIDENCE CHUNKS block. NEVER use GENERAL FORENSIC REFERENCE KB "
        "to answer a case-specific question.\n"
        "   - If CASE EVIDENCE CHUNKS are empty or do NOT directly prove the answer (even if "
        "similar names, topics, or times appear), you MUST abstain:\n"
        f'     set "abstained": true, "answer_type": "abstained", '
        f'"answer": "{ABSTENTION_MESSAGE}", and "citations": [].\n'
        "   - If CASE EVIDENCE CHUNKS DO directly prove the answer:\n"
        '     set "abstained": false, "answer_type": "case_evidence", write a concise factual '
        "answer where EVERY claim includes an inline citation formatted exactly like "
        "[filename#cN], and list all unique citation IDs (without brackets) in citations.\n\n"
        "2. GENERAL FORENSIC QUESTION (answer_type: \"general_forensic\"):\n"
        "   - Applies ONLY when the question is purely a general conceptual, methodological, "
        "or educational question about forensic science, digital forensics, cyber investigations, "
        "incident response, or evidence handling (NOT asking about any specific case, person, "
        "company, file, or incident).\n"
        "   - Set \"abstained\": false, \"answer_type\": \"general_forensic\", and \"citations\": [].\n"
        "   - Answer accurately and concisely using GENERAL FORENSIC REFERENCE KB first "
        "(you may supplement with established general forensic science knowledge if a valid "
        "general forensic concept is not fully covered in the KB).\n"
        "   - Start the answer with \"General Forensic Knowledge: \" so investigators clearly "
        "see it is reference guidance rather than uploaded case evidence.\n\n"
        "3. OUT-OF-SCOPE / NON-FORENSIC QUESTION (answer_type: \"abstained\"):\n"
        "   - If the question is unrelated to forensics AND unrelated to the case (e.g., general "
        "trivia, cooking recipes, sports, casual chat, unrelated coding help), you MUST abstain:\n"
        f'     set "abstained": true, "answer_type": "abstained", '
        f'"answer": "{ABSTENTION_MESSAGE}", and "citations": [].'
    )

    user_prompt = (
        f"=== CASE EVIDENCE CHUNKS (Uploaded by user for this chat) ===\n{evidence_block}\n\n"
        f"=== GENERAL FORENSIC REFERENCE KB (Built-in educational reference) ===\n{kb_block}\n\n"
        f"QUESTION:\n{question}\n\n"
        "Respond strictly with the JSON schema."
    )

    config = types.GenerateContentConfig(
        system_instruction=system_instruction,
        response_mime_type="application/json",
        response_schema=LLMQAResponse,
        temperature=0.0,
    )

    response = _generate_with_fallback(contents=user_prompt, config=config)
    data = json.loads(response.text)
    parsed = LLMQAResponse.model_validate(data)

    answer_type = (parsed.answer_type or "").strip().lower()

    if parsed.abstained or answer_type == "abstained":
        return LLMQAResponse(
            answer=ABSTENTION_MESSAGE,
            abstained=True,
            citations=[],
            answer_type="abstained",
        )

    if answer_type == "general_forensic":
        answer_text = parsed.answer.strip()
        prefix = "General Forensic Knowledge: "
        if not answer_text.startswith("General Forensic Knowledge:"):
            answer_text = prefix + answer_text
        return LLMQAResponse(
            answer=answer_text,
            abstained=False,
            citations=[],
            answer_type="general_forensic",
        )

    # Safety guardrail: never return a case_evidence answer when zero case chunks were provided
    if not chunks:
        return LLMQAResponse(
            answer=ABSTENTION_MESSAGE,
            abstained=True,
            citations=[],
            answer_type="abstained",
        )

    valid_citations = {c["citation"] for c in chunks}
    inline_citations = extract_citations_from_text(parsed.answer)
    combined: List[str] = []
    seen = set()
    for cit in list(parsed.citations) + inline_citations:
        cleaned = cit.strip().strip("[]")
        if cleaned in valid_citations and cleaned not in seen:
            seen.add(cleaned)
            combined.append(cleaned)

    return LLMQAResponse(
        answer=parsed.answer,
        abstained=False,
        citations=combined,
        answer_type="case_evidence",
    )