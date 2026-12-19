"""Google Gemini client wrapper with structured JSON output and automatic fallback."""

import json
import logging
import os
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


def _get_client() -> genai.Client:
    """Create a Gemini client using GEMINI_API_KEY from the environment."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise RuntimeError(
            "GEMINI_API_KEY is not configured. Copy .env.example to .env and add your key."
        )
    return genai.Client(api_key=api_key)


def _get_models() -> tuple[str, str]:
    primary = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    fallback = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-2.5-flash-lite").strip()
    return primary, fallback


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
    """Call GEMINI_MODEL with retry, automatically falling back on 429/503."""
    client = _get_client()
    primary_model, fallback_model = _get_models()
    models = [primary_model]
    if fallback_model and fallback_model != primary_model:
        models.append(fallback_model)

    last_exc = None
    for idx, model_name in enumerate(models):
        for attempt in range(2):
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
            except Exception as exc:
                last_exc = exc
                if _is_retryable_error(exc):
                    if attempt == 0:
                        time.sleep(1.5)
                        continue
                    if idx + 1 < len(models):
                        logger.warning(
                            "Model '%s' unavailable (%s). Falling back to '%s'.",
                            model_name,
                            exc,
                            models[idx + 1],
                        )
                        break
                raise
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


def extract_image_facts(image_bytes: bytes, mime_type: str, file_name: str) -> str:
    """Send an evidence image to Gemini for strict factual transcription and description."""
    prompt = (
        f"You are a forensic evidence intake assistant analyzing the image '{file_name}'.\n"
        "Follow these strict rules:\n"
        "1. Transcribe ALL visible text, timestamps, dates, names, labels, badge IDs, "
        "IP addresses, serial numbers, and file names accurately.\n"
        "2. Describe only clearly visible physical facts (objects, locations, screen contents, "
        "lighting, timestamps).\n"
        "3. Do NOT speculate, guess identities, infer motives, or assume anything not directly visible.\n"
        "4. If any text is blurry or unreadable, mark it explicitly as [unreadable].\n"
        "Return plain, structured text suitable for forensic indexing."
    )

    response = _generate_with_fallback(
        contents=[
            prompt,
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        ]
    )
    return (response.text or "").strip()


def _format_chunks_for_prompt(chunks: List[Dict]) -> str:
    """Format retrieved chunks with explicit citation tags for Gemini."""
    blocks = []
    for chunk in chunks:
        citation = chunk["citation"]
        text = chunk["text"]
        blocks.append(f"[{citation}]\n{text}")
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


def answer_question_grounded(question: str, chunks: List[Dict]) -> LLMQAResponse:
    """Layer 2 grounding check: answer ONLY if retrieved chunks directly prove the answer."""
    evidence_block = _format_chunks_for_prompt(chunks)

    system_instruction = (
        "You are FOR06 ForensicQuery, a forensic evidence Q&A assistant with strict abstention.\n"
        "Rules:\n"
        "- Answer ONLY using facts explicitly stated in the provided evidence chunks.\n"
        "- NEVER guess, extrapolate, or use outside knowledge.\n"
        "- Even if similar names, times, or topics appear in the chunks, if the chunks do NOT "
        "directly prove the answer to the user's question, you MUST abstain:\n"
        f'  set "abstained": true, "answer": "{ABSTENTION_MESSAGE}", and "citations": [].\n'
        "- When the chunks DO directly answer the question:\n"
        '  set "abstained": false, write a concise factual answer where EVERY claim includes '
        "an inline citation formatted exactly like [filename#cN], and list all unique citation "
        "IDs (without brackets) in the citations array."
    )

    user_prompt = (
        f"EVIDENCE CHUNKS:\n{evidence_block}\n\n"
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

    if parsed.abstained:
        return LLMQAResponse(
            answer=ABSTENTION_MESSAGE,
            abstained=True,
            citations=[],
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
    )