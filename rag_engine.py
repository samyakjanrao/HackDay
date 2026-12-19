"""Chat-isolated ChromaDB RAG engine for FOR06 ForensicQuery."""

import hashlib
import json
import logging
import os
import threading
from pathlib import Path
from typing import Dict, List, Optional

import chromadb

from file_parser import chunk_text, compute_evidence_fingerprint, parse_file_bytes
from llm_client import (
    ABSTENTION_MESSAGE,
    answer_question_grounded,
    generate_guided_summary,
)
from schemas import AskResponse, EvidenceFile, Excerpt, SummaryOutput, UploadResponse

logger = logging.getLogger(__name__)

DB_DIR = Path("./forensic_db")
METADATA_FILE = DB_DIR / "metadata.json"
COLLECTION_NAME = "forensic_evidence"
KB_COLLECTION_NAME = "forensic_reference_kb"
KB_FILE_PATH = Path(__file__).parent / "knowledge_base" / "forensic_reference.md"
KB_META_FILE = DB_DIR / "forensic_kb_meta.json"
KB_DISTANCE_THRESHOLD = 1.45

DEFAULT_BLUEPRINT: List[str] = [
    "Timeline of key events and timestamps",
    "People, suspects, and witnesses involved",
    "Locations, devices, IP addresses, and badge/access IDs",
    "Suspicious actions, anomalies, or contradictions",
]


class ForensicRAGEngine:
    """Manages local vector storage, metadata tracking, summary, and cited Q&A."""

    def __init__(self) -> None:
        DB_DIR.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        # PersistentClient uses ChromaDB's built-in local ONNX MiniLM embedding model
        self._client = chromadb.PersistentClient(path=str(DB_DIR))
        self._collection = self._client.get_or_create_collection(
            name=COLLECTION_NAME,
            metadata={"description": "Chat-isolated forensic evidence chunks"},
        )
        # Dedicated global reference KB collection (never mixed with case evidence)
        self._kb_collection = self._client.get_or_create_collection(
            name=KB_COLLECTION_NAME,
            metadata={"description": "Global forensic science reference knowledge base"},
        )
        if not METADATA_FILE.exists():
            self._save_metadata({})
        self.ensure_forensic_kb_indexed()

    def ensure_forensic_kb_indexed(self) -> int:
        """Idempotently index knowledge_base/forensic_reference.md into the global KB collection."""
        if not KB_FILE_PATH.exists():
            logger.warning("Global forensic reference KB file not found: %s", KB_FILE_PATH)
            return 0

        raw_bytes = KB_FILE_PATH.read_bytes()
        file_sha256 = hashlib.sha256(raw_bytes).hexdigest()

        with self._lock:
            existing_count = self._kb_collection.count()
            stored_sha = None
            if KB_META_FILE.exists():
                try:
                    stored_sha = json.loads(KB_META_FILE.read_text(encoding="utf-8")).get("sha256")
                except (json.JSONDecodeError, OSError):
                    stored_sha = None

            if existing_count > 0 and stored_sha == file_sha256:
                return existing_count

            # Clear stale KB chunks only (never touches per-chat case evidence collection)
            if existing_count > 0:
                stale_ids = self._kb_collection.get(include=[]).get("ids") or []
                if stale_ids:
                    self._kb_collection.delete(ids=stale_ids)

            text = raw_bytes.decode("utf-8-sig", errors="replace").strip()
            chunks = chunk_text(text, chunk_size=200, overlap=30)
            if chunks:
                ids: List[str] = []
                documents: List[str] = []
                metadatas: List[Dict] = []
                for idx, chunk_body in enumerate(chunks, start=1):
                    citation = f"{KB_FILE_PATH.name}#c{idx}"
                    ids.append(f"kb::{KB_FILE_PATH.name}::c{idx}")
                    documents.append(chunk_body)
                    metadatas.append(
                        {
                            "source": KB_FILE_PATH.name,
                            "citation": citation,
                            "kb": True,
                            "sha256": file_sha256,
                        }
                    )
                self._kb_collection.upsert(
                    ids=ids,
                    documents=documents,
                    metadatas=metadatas,
                )

            DB_DIR.mkdir(parents=True, exist_ok=True)
            KB_META_FILE.write_text(
                json.dumps({"sha256": file_sha256, "chunk_count": len(chunks)}, indent=2),
                encoding="utf-8",
            )
            logger.info(
                "Indexed global forensic reference KB '%s' (%d chunks, sha256=%s).",
                KB_FILE_PATH.name,
                len(chunks),
                file_sha256[:12],
            )
            return len(chunks)

    def query_forensic_kb(
        self,
        question: str,
        top_k: int = 4,
        max_distance: Optional[float] = None,
    ) -> List[Dict]:
        """Query the global forensic reference KB for relevant general knowledge chunks."""
        total = self.ensure_forensic_kb_indexed()
        if total == 0:
            return []

        threshold = KB_DISTANCE_THRESHOLD if max_distance is None else max_distance
        n_results = min(top_k, total)
        results = self._kb_collection.query(
            query_texts=[question],
            n_results=n_results,
            include=["documents", "metadatas", "distances"],
        )

        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]
        distances = (results.get("distances") or [[]])[0]

        chunks: List[Dict] = []
        for doc, meta, dist in zip(docs, metas, distances):
            dist_val = float(dist)
            if dist_val <= threshold:
                chunks.append(
                    {
                        "citation": meta.get("citation", "forensic_reference.md#c0"),
                        "text": doc,
                        "distance": dist_val,
                        "metadata": meta,
                    }
                )
        return chunks

    def _get_threshold(self) -> float:
        raw = os.getenv("ABSTENTION_DISTANCE_THRESHOLD", "1.25")
        try:
            return float(raw)
        except ValueError:
            return 1.25

    def _load_metadata(self) -> Dict[str, List[Dict]]:
        if not METADATA_FILE.exists():
            return {}
        try:
            with METADATA_FILE.open("r", encoding="utf-8") as handle:
                return json.load(handle)
        except (json.JSONDecodeError, OSError):
            return {}

    def _save_metadata(self, data: Dict[str, List[Dict]]) -> None:
        DB_DIR.mkdir(parents=True, exist_ok=True)
        with METADATA_FILE.open("w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2, ensure_ascii=False)

    def _build_where_filter(
        self,
        chat_id: str,
        active_evidence_ids: Optional[List[str]] = None,
    ) -> Dict:
        """Always isolate queries by chat_id, optionally restricting to active_evidence_ids."""
        clean_ids = [eid.strip() for eid in (active_evidence_ids or []) if eid and eid.strip()]
        if clean_ids:
            return {
                "$and": [
                    {"chat_id": chat_id},
                    {"evidence_id": {"$in": clean_ids}},
                ]
            }
        return {"chat_id": chat_id}

    def list_evidence(self, chat_id: str) -> List[EvidenceFile]:
        """Return all uploaded evidence files for a single chat_id."""
        with self._lock:
            metadata = self._load_metadata()
            records = metadata.get(chat_id, [])
        return [EvidenceFile(**record) for record in records]

    def _get_all_chat_chunks(self, chat_id: str) -> List[Dict]:
        """Fetch every chunk belonging strictly to chat_id."""
        results = self._collection.get(
            where={"chat_id": chat_id},
            include=["documents", "metadatas"],
        )
        chunks: List[Dict] = []
        documents = results.get("documents") or []
        metadatas = results.get("metadatas") or []
        for doc, meta in zip(documents, metadatas):
            chunks.append(
                {
                    "citation": meta.get("citation", "unknown#c0"),
                    "text": doc,
                    "metadata": meta,
                }
            )
        # Sort deterministically by file_name and citation ID
        chunks.sort(key=lambda item: (item["metadata"].get("evidence_id", ""), item["citation"]))
        return chunks

    def _query_chunks(
        self,
        chat_id: str,
        query_text: str,
        top_k: int = 5,
        active_evidence_ids: Optional[List[str]] = None,
    ) -> List[Dict]:
        """Query ChromaDB strictly scoped to chat_id (and optional active_evidence_ids)."""
        where_filter = self._build_where_filter(chat_id, active_evidence_ids)
        # Count matching documents first so n_results never exceeds available chunks
        matching = self._collection.get(where=where_filter, include=[])
        available_count = len(matching.get("ids") or [])
        if available_count == 0:
            return []

        n_results = min(top_k, available_count)
        results = self._collection.query(
            query_texts=[query_text],
            n_results=n_results,
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]
        distances = (results.get("distances") or [[]])[0]

        chunks: List[Dict] = []
        for doc, meta, dist in zip(docs, metas, distances):
            chunks.append(
                {
                    "citation": meta.get("citation", "unknown#c0"),
                    "text": doc,
                    "distance": float(dist),
                    "metadata": meta,
                }
            )
        return chunks

    def _select_summary_chunks(self, chat_id: str, topics: List[str]) -> List[Dict]:
        """Use all chunks if <= 15; otherwise gather top unique chunks per topic."""
        all_chunks = self._get_all_chat_chunks(chat_id)
        if len(all_chunks) <= 15:
            return all_chunks

        selected: Dict[str, Dict] = {}
        for topic in topics:
            matches = self._query_chunks(chat_id=chat_id, query_text=topic, top_k=4)
            for match in matches:
                selected[match["citation"]] = match
        return list(selected.values())

    def ingest_files(
        self,
        chat_id: str,
        uploaded_files: List[tuple[str, bytes]],
        summary_focus: Optional[str] = None,
        file_fingerprints: Optional[List[Dict]] = None,
    ) -> UploadResponse:
        """Parse, chunk, index evidence files under chat_id, and build a guided summary."""
        indexed_files: List[EvidenceFile] = []

        with self._lock:
            metadata = self._load_metadata()
            chat_files = list(metadata.get(chat_id, []))
            next_index = len(chat_files) + 1

            for idx, (file_name, content) in enumerate(uploaded_files):
                safe_name = Path(file_name).name
                fingerprint = (
                    file_fingerprints[idx]
                    if file_fingerprints and idx < len(file_fingerprints)
                    else compute_evidence_fingerprint(content)
                )
                file_type, extracted_text = parse_file_bytes(safe_name, content)
                evidence_id = f"e{next_index}"
                next_index += 1

                chunks = chunk_text(extracted_text, chunk_size=200, overlap=30)
                if chunks:
                    ids: List[str] = []
                    documents: List[str] = []
                    metadatas: List[Dict] = []
                    for chunk_idx, chunk_body in enumerate(chunks, start=1):
                        citation = f"{safe_name}#c{chunk_idx}"
                        ids.append(f"{chat_id}::{evidence_id}::c{chunk_idx}")
                        documents.append(chunk_body)
                        metadatas.append(
                            {
                                "chat_id": chat_id,
                                "evidence_id": evidence_id,
                                "file_name": safe_name,
                                "file_type": file_type,
                                "citation": citation,
                                "sha256": fingerprint["sha256"],
                                "size_bytes": fingerprint["size_bytes"],
                                "uploaded_at": fingerprint["uploaded_at"],
                            }
                        )
                    self._collection.upsert(
                        ids=ids,
                        documents=documents,
                        metadatas=metadatas,
                    )

                record = EvidenceFile(
                    evidence_id=evidence_id,
                    name=safe_name,
                    type=file_type,
                    sha256=fingerprint["sha256"],
                    size_bytes=fingerprint["size_bytes"],
                    uploaded_at=fingerprint["uploaded_at"],
                    chunk_count=len(chunks),
                )
                indexed_files.append(record)
                chat_files.append(record.model_dump())

            metadata[chat_id] = chat_files
            self._save_metadata(metadata)

        # Build guided summary blueprint (+ optional user focus)
        topics = list(DEFAULT_BLUEPRINT)
        if summary_focus and summary_focus.strip():
            topics.append(f"Priority investigation focus: {summary_focus.strip()}")

        all_chunks_count = len(self._get_all_chat_chunks(chat_id))
        summary_chunks = self._select_summary_chunks(chat_id, topics)
        summary: SummaryOutput = generate_guided_summary(summary_chunks, topics)

        return UploadResponse(
            chat_id=chat_id,
            files_indexed=indexed_files,
            chunk_count=all_chunks_count,
            summary=summary,
        )

    def summarize_chat(
        self,
        chat_id: str,
        summary_focus: Optional[str] = None,
    ) -> Optional[SummaryOutput]:
        """Regenerate the cited Case Brief from already-indexed chunks for chat_id."""
        all_chunks = self._get_all_chat_chunks(chat_id)
        if not all_chunks:
            return None

        topics = list(DEFAULT_BLUEPRINT)
        if summary_focus and summary_focus.strip():
            topics.append(f"Priority investigation focus: {summary_focus.strip()}")

        summary_chunks = self._select_summary_chunks(chat_id, topics)
        return generate_guided_summary(summary_chunks, topics)

    def delete_chat(self, chat_id: str) -> None:
        """Safely and idempotently delete all ChromaDB chunks and metadata for chat_id."""
        with self._lock:
            try:
                existing = self._collection.get(where={"chat_id": chat_id}, include=[])
                if existing.get("ids"):
                    self._collection.delete(where={"chat_id": chat_id})
            except Exception as exc:
                logger.warning("Ignoring ChromaDB delete error for chat '%s': %s", chat_id, exc)

            metadata = self._load_metadata()
            if chat_id in metadata:
                del metadata[chat_id]
                self._save_metadata(metadata)

    def ask_question(
        self,
        chat_id: str,
        question: str,
        active_evidence_ids: Optional[List[str]] = None,
    ) -> AskResponse:
        """Retrieve case chunks + global KB chunks, enforce strict grounding in one LLM call."""
        retrieved_case = self._query_chunks(
            chat_id=chat_id,
            query_text=question,
            top_k=5,
            active_evidence_ids=active_evidence_ids,
        )

        # Layer 1 distance gate for case evidence (strictly isolated to chat_id)
        threshold = self._get_threshold()
        case_chunks: List[Dict] = []
        if retrieved_case:
            best_distance = min(item["distance"] for item in retrieved_case)
            if best_distance <= threshold:
                case_chunks = retrieved_case
            else:
                logger.info(
                    "Case Layer 1 gate filtered out chunks for chat '%s': best_distance=%.4f > threshold=%.4f",
                    chat_id,
                    best_distance,
                    threshold,
                )

        # Retrieve global forensic reference KB chunks (never mixed into case excerpts/evidence)
        kb_chunks = self.query_forensic_kb(question=question, top_k=4)

        case_excerpts = [
            Excerpt(source=item["citation"], text=item["text"])
            for item in case_chunks
        ]

        # Single Gemini call handles routing + grounding across case evidence and reference KB
        try:
            llm_result = answer_question_grounded(
                question=question,
                chunks=case_chunks,
                kb_chunks=kb_chunks,
            )

            answer_type = llm_result.answer_type
            if llm_result.abstained or answer_type == "abstained":
                return AskResponse(
                    answer=ABSTENTION_MESSAGE,
                    abstained=True,
                    citations=[],
                    excerpts=case_excerpts,
                    answer_type="abstained",
                )

            if answer_type == "general_forensic":
                # Keep citations empty for general KB answers so frontend citation chips
                # never attempt to open forensic_reference.md in the case-evidence drawer
                return AskResponse(
                    answer=llm_result.answer,
                    abstained=False,
                    citations=[],
                    excerpts=[],
                    answer_type="general_forensic",
                )

            # Grounded case evidence answer
            return AskResponse(
                answer=llm_result.answer,
                abstained=False,
                citations=llm_result.citations,
                excerpts=case_excerpts,
                answer_type="case_evidence",
            )
        except Exception as exc:
            logger.error("LLM Q&A failed for chat '%s': %s", chat_id, exc)
            if not case_chunks:
                return AskResponse(
                    answer=ABSTENTION_MESSAGE,
                    abstained=True,
                    citations=[],
                    excerpts=[],
                    answer_type="abstained",
                )
            top_excerpts = case_excerpts[:3]
            fallback_citations = [ex.source for ex in top_excerpts]
            bullet_lines = [f"- {ex.text} [{ex.source}]" for ex in top_excerpts]
            fallback_answer = (
                "The language model is temporarily unavailable, so here are the "
                "most relevant raw evidence excerpts:\n" + "\n".join(bullet_lines)
            )
            return AskResponse(
                answer=fallback_answer,
                abstained=False,
                citations=fallback_citations,
                excerpts=case_excerpts,
                answer_type="case_evidence",
            )
