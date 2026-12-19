"""Chat-isolated ChromaDB RAG engine for FOR06 ForensicQuery."""

import hashlib
import json
import logging
import os
import re
import shutil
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
UPLOADS_DIR = Path("./uploads")
METADATA_FILE = DB_DIR / "metadata.json"
COLLECTION_NAME = "forensic_evidence"
KB_COLLECTION_NAME = "forensic_reference_kb"
KB_FILE_PATH = Path(__file__).parent / "knowledge_base" / "forensic_reference.md"
KB_META_FILE = DB_DIR / "forensic_kb_meta.json"
# ChromaDB's default collection metric is squared L2 distance (not cosine) with
# all-MiniLM-L6-v2. Empirically on nova_* text logs and camera OCR chunks, valid
# forensic queries commonly land in 1.0-1.72 while unrelated trivia lands >1.79.
DEFAULT_ABSTENTION_DISTANCE_THRESHOLD = 1.75
KB_DISTANCE_THRESHOLD = 1.45
IMAGE_VISUAL_DISTANCE_CEILING = 1.75
VISUAL_QUESTION_RE = re.compile(
    r"\b(image|images|photo|photos|picture|pictures|pic|snapshot|screenshot|"
    r"caption|ocr|describe|depict|depicts|shown|shows|visible|wearing|holding|"
    r"color|colors|object|objects|scene|background|text)\b",
    re.IGNORECASE,
)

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
        raw = os.getenv(
            "ABSTENTION_DISTANCE_THRESHOLD",
            str(DEFAULT_ABSTENTION_DISTANCE_THRESHOLD),
        )
        try:
            return float(raw)
        except ValueError:
            return DEFAULT_ABSTENTION_DISTANCE_THRESHOLD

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

    def _sanitize_path_segment(self, value: str, fallback: str = "item") -> str:
        """Sanitize user/chat/file path segments to prevent path traversal."""
        cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", (value or "").strip()).strip("._-")
        return cleaned or fallback

    def _chat_upload_dir(self, user_id: str, chat_id: str) -> Path:
        """Resolve uploads/{user_id}/{chat_id}/ strictly within UPLOADS_DIR."""
        base = UPLOADS_DIR.resolve()
        safe_user = self._sanitize_path_segment(user_id, "user")
        safe_chat = self._sanitize_path_segment(chat_id, "chat")
        target = (base / safe_user / safe_chat).resolve()
        target.relative_to(base)  # Raises ValueError if traversal escapes UPLOADS_DIR
        return target

    def _meta_key(self, chat_id: str, user_id: Optional[str] = None) -> str:
        return f"{user_id}::{chat_id}" if user_id else chat_id

    def _build_where_filter(
        self,
        chat_id: str,
        active_evidence_ids: Optional[List[str]] = None,
        user_id: Optional[str] = None,
    ) -> Dict:
        """Always isolate queries by user_id + chat_id (and optional active_evidence_ids)."""
        clean_ids = [eid.strip() for eid in (active_evidence_ids or []) if eid and eid.strip()]
        clauses: List[Dict] = []
        if user_id:
            clauses.append({"user_id": user_id})
        clauses.append({"chat_id": chat_id})
        if clean_ids:
            clauses.append({"evidence_id": {"$in": clean_ids}})
        if len(clauses) == 1:
            return clauses[0]
        return {"$and": clauses}

    def list_evidence(self, chat_id: str, user_id: Optional[str] = None) -> List[EvidenceFile]:
        """Return all uploaded evidence files for a single (user_id, chat_id)."""
        key = self._meta_key(chat_id, user_id)
        with self._lock:
            metadata = self._load_metadata()
            records = metadata.get(key, [])
        return [EvidenceFile(**record) for record in records]

    def _next_evidence_index(
        self,
        chat_id: str,
        chat_files: List[Dict],
        user_id: Optional[str] = None,
    ) -> int:
        """Compute the next non-colliding numeric evidence index (e1, e2, ...) for (user_id, chat_id)."""
        pattern = re.compile(r"^e(\d+)$")
        max_index = 0

        for record in chat_files:
            eid = str(record.get("evidence_id", "")).strip()
            match = pattern.match(eid)
            if match:
                max_index = max(max_index, int(match.group(1)))

        # Also inspect existing ChromaDB chunks in case metadata.json was reset/out-of-sync
        try:
            where_filter = self._build_where_filter(chat_id, user_id=user_id)
            existing = self._collection.get(
                where=where_filter,
                include=["metadatas"],
            )
            for meta in existing.get("metadatas") or []:
                eid = str((meta or {}).get("evidence_id", "")).strip()
                match = pattern.match(eid)
                if match:
                    max_index = max(max_index, int(match.group(1)))
        except Exception as exc:
            logger.warning("Failed to inspect existing ChromaDB IDs for '%s': %s", chat_id, exc)

        return max_index + 1

    def _get_all_chat_chunks(self, chat_id: str, user_id: Optional[str] = None) -> List[Dict]:
        """Fetch every chunk belonging strictly to (user_id, chat_id)."""
        where_filter = self._build_where_filter(chat_id, user_id=user_id)
        results = self._collection.get(
            where=where_filter,
            include=["documents", "metadatas"],
        )
        chunks: List[Dict] = []
        ids = results.get("ids") or []
        documents = results.get("documents") or []
        metadatas = results.get("metadatas") or []
        for chunk_id, doc, meta in zip(ids, documents, metadatas):
            chunks.append(
                {
                    "chunk_id": chunk_id,
                    "citation": meta.get("citation", "unknown#c0"),
                    "text": doc,
                    "metadata": meta,
                }
            )
        # Sort deterministically by evidence_id and citation ID
        chunks.sort(key=lambda item: (item["metadata"].get("evidence_id", ""), item["citation"]))
        return chunks

    def _query_chunks(
        self,
        chat_id: str,
        query_text: str,
        top_k: int = 5,
        active_evidence_ids: Optional[List[str]] = None,
        user_id: Optional[str] = None,
    ) -> List[Dict]:
        """Query ChromaDB strictly scoped to (user_id, chat_id) and optional active_evidence_ids."""
        where_filter = self._build_where_filter(chat_id, active_evidence_ids, user_id=user_id)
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

        ids = (results.get("ids") or [[]])[0]
        docs = (results.get("documents") or [[]])[0]
        metas = (results.get("metadatas") or [[]])[0]
        distances = (results.get("distances") or [[]])[0]

        chunks: List[Dict] = []
        for chunk_id, doc, meta, dist in zip(ids, docs, metas, distances):
            chunks.append(
                {
                    "chunk_id": chunk_id,
                    "citation": meta.get("citation", "unknown#c0"),
                    "text": doc,
                    "distance": float(dist),
                    "metadata": meta,
                }
            )
        return chunks

    def _query_chunks_balanced(
        self,
        chat_id: str,
        query_text: str,
        active_evidence_ids: Optional[List[str]] = None,
        per_file_k: int = 3,
        max_total: int = 12,
        user_id: Optional[str] = None,
    ) -> List[Dict]:
        """Retrieve chunks balanced across active evidence files so one file cannot crowd out another."""
        clean_ids: List[str] = []
        seen_eids = set()
        for eid in active_evidence_ids or []:
            val = (eid or "").strip()
            if val and val not in seen_eids:
                seen_eids.add(val)
                clean_ids.append(val)

        # When no active_evidence_ids are explicitly sent, discover all distinct evidence_ids in chat
        if not clean_ids:
            all_meta = self._collection.get(
                where=self._build_where_filter(chat_id, user_id=user_id),
                include=["metadatas"],
            )
            for meta in all_meta.get("metadatas") or []:
                eid = str((meta or {}).get("evidence_id", "")).strip()
                if eid and eid not in seen_eids:
                    seen_eids.add(eid)
                    clean_ids.append(eid)
            clean_ids.sort()

        if not clean_ids:
            return []

        if len(clean_ids) == 1:
            return self._query_chunks(
                chat_id=chat_id,
                query_text=query_text,
                top_k=5,
                active_evidence_ids=clean_ids,
                user_id=user_id,
            )

        # Balanced retrieval: guarantee representation from each active evidence file
        per_file_best: Dict[str, Dict] = {}
        combined_by_id: Dict[str, Dict] = {}

        # Also execute the multi-file $and/$in query filter directly
        overall_matches = self._query_chunks(
            chat_id=chat_id,
            query_text=query_text,
            top_k=max_total,
            active_evidence_ids=clean_ids,
            user_id=user_id,
        )
        for item in overall_matches:
            combined_by_id[item["chunk_id"]] = item

        for eid in clean_ids:
            matches = self._query_chunks(
                chat_id=chat_id,
                query_text=query_text,
                top_k=per_file_k,
                active_evidence_ids=[eid],
                user_id=user_id,
            )
            if matches:
                per_file_best[eid] = matches[0]
            for item in matches:
                combined_by_id[item["chunk_id"]] = item

        # Keep at least the top chunk from every active file, then fill remaining slots by distance
        selected: Dict[str, Dict] = {}
        for best in sorted(per_file_best.values(), key=lambda c: c["distance"]):
            if len(selected) >= max_total:
                break
            selected[best["chunk_id"]] = best

        for item in sorted(combined_by_id.values(), key=lambda c: c["distance"]):
            if len(selected) >= max_total:
                break
            selected.setdefault(item["chunk_id"], item)

        return sorted(selected.values(), key=lambda c: c["distance"])

    def _select_summary_chunks(
        self,
        chat_id: str,
        topics: List[str],
        user_id: Optional[str] = None,
    ) -> List[Dict]:
        """Use all chunks if <= 15; otherwise gather top unique chunks per topic + one per file."""
        all_chunks = self._get_all_chat_chunks(chat_id, user_id=user_id)
        if len(all_chunks) <= 15:
            return all_chunks

        selected: Dict[str, Dict] = {}
        # Guarantee every uploaded file contributes at least its first chunk to the Case Brief
        seen_eids = set()
        for chunk in all_chunks:
            eid = chunk["metadata"].get("evidence_id")
            if eid and eid not in seen_eids:
                seen_eids.add(eid)
                key = chunk.get("chunk_id") or chunk["citation"]
                selected[key] = chunk

        for topic in topics:
            matches = self._query_chunks(
                chat_id=chat_id,
                query_text=topic,
                top_k=4,
                user_id=user_id,
            )
            for match in matches:
                key = match.get("chunk_id") or match["citation"]
                selected[key] = match
        return list(selected.values())

    def ingest_files(
        self,
        chat_id: str,
        uploaded_files: List[tuple[str, bytes]],
        summary_focus: Optional[str] = None,
        file_fingerprints: Optional[List[Dict]] = None,
        user_id: str = "legacy",
    ) -> UploadResponse:
        """Parse, store, chunk, index evidence files under (user_id, chat_id), and summarize."""
        indexed_files: List[EvidenceFile] = []
        meta_key = self._meta_key(chat_id, user_id)
        upload_dir = self._chat_upload_dir(user_id, chat_id)

        with self._lock:
            metadata = self._load_metadata()
            chat_files = list(metadata.get(meta_key, []))
            next_index = self._next_evidence_index(chat_id, chat_files, user_id=user_id)
            upload_dir.mkdir(parents=True, exist_ok=True)

            for idx, (file_name, content) in enumerate(uploaded_files):
                safe_name = Path(file_name).name
                disk_name = self._sanitize_path_segment(safe_name, "evidence")
                fingerprint = (
                    file_fingerprints[idx]
                    if file_fingerprints and idx < len(file_fingerprints)
                    else compute_evidence_fingerprint(content)
                )
                file_type, extracted_text = parse_file_bytes(safe_name, content)
                evidence_id = f"e{next_index}"
                next_index += 1

                # Save original unmodified bytes under uploads/{user_id}/{chat_id}/
                saved_path = (upload_dir / f"{evidence_id}_{disk_name}").resolve()
                saved_path.relative_to(upload_dir.resolve())
                saved_path.write_bytes(content)

                # Guarantee every uploaded image produces at least one searchable chunk
                if file_type == "image" and not (extracted_text or "").strip():
                    extracted_text = (
                        "VERBATIM VISIBLE TEXT (OCR):\n[No readable text visible]\n\n"
                        f"FACTUAL VISUAL DESCRIPTION:\nUploaded image evidence '{safe_name}' "
                        f"(evidence_id: {evidence_id}). No readable text or distinct visual "
                        "details were extracted."
                    )

                chunks = chunk_text(extracted_text, chunk_size=200, overlap=30)
                if chunks:
                    ids: List[str] = []
                    documents: List[str] = []
                    metadatas: List[Dict] = []
                    for chunk_idx, chunk_body in enumerate(chunks, start=1):
                        citation = f"{safe_name}#c{chunk_idx}"
                        ids.append(f"{user_id}::{chat_id}::{evidence_id}::c{chunk_idx}")
                        documents.append(chunk_body)
                        metadatas.append(
                            {
                                "user_id": user_id,
                                "chat_id": chat_id,
                                "evidence_id": evidence_id,
                                "filename": safe_name,
                                "file_name": safe_name,
                                "file_type": file_type,
                                "chunk_index": chunk_idx,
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
                    filename=safe_name,
                    type=file_type,
                    sha256=fingerprint["sha256"],
                    size_bytes=fingerprint["size_bytes"],
                    uploaded_at=fingerprint["uploaded_at"],
                    chunk_count=len(chunks),
                    chunks_indexed=len(chunks),
                )
                logger.info(
                    "UPLOAD user_id=%s chat_id=%s evidence_id=%s filename=%s type=%s extracted_chars=%d chunks_indexed=%d",
                    user_id,
                    chat_id,
                    evidence_id,
                    safe_name,
                    file_type,
                    len(extracted_text or ""),
                    len(chunks),
                )
                indexed_files.append(record)
                chat_files.append(record.model_dump())

            metadata[meta_key] = chat_files
            self._save_metadata(metadata)

        # Build guided summary blueprint (+ optional user focus)
        topics = list(DEFAULT_BLUEPRINT)
        if summary_focus and summary_focus.strip():
            topics.append(f"Priority investigation focus: {summary_focus.strip()}")

        all_chunks_count = len(self._get_all_chat_chunks(chat_id, user_id=user_id))
        summary_chunks = self._select_summary_chunks(chat_id, topics, user_id=user_id)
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
        user_id: Optional[str] = None,
    ) -> Optional[SummaryOutput]:
        """Regenerate the cited Case Brief from already-indexed chunks for (user_id, chat_id)."""
        all_chunks = self._get_all_chat_chunks(chat_id, user_id=user_id)
        if not all_chunks:
            return None

        topics = list(DEFAULT_BLUEPRINT)
        if summary_focus and summary_focus.strip():
            topics.append(f"Priority investigation focus: {summary_focus.strip()}")

        summary_chunks = self._select_summary_chunks(chat_id, topics, user_id=user_id)
        return generate_guided_summary(summary_chunks, topics)

    def delete_chat(self, chat_id: str, user_id: Optional[str] = None) -> None:
        """Safely and idempotently delete all ChromaDB chunks, files, and metadata for (user_id, chat_id)."""
        where_filter = self._build_where_filter(chat_id, user_id=user_id)
        meta_key = self._meta_key(chat_id, user_id)
        with self._lock:
            try:
                existing = self._collection.get(where=where_filter, include=[])
                if existing.get("ids"):
                    self._collection.delete(where=where_filter)
            except Exception as exc:
                logger.warning("Ignoring ChromaDB delete error for chat '%s': %s", chat_id, exc)

            if user_id:
                try:
                    upload_dir = self._chat_upload_dir(user_id, chat_id)
                    if upload_dir.exists():
                        shutil.rmtree(upload_dir, ignore_errors=True)
                except ValueError:
                    pass

            metadata = self._load_metadata()
            if meta_key in metadata:
                del metadata[meta_key]
                self._save_metadata(metadata)

    def delete_evidence_file(self, chat_id: str, evidence_id: str, user_id: str) -> None:
        """Delete a single evidence file's chunks strictly scoped by (user_id, chat_id, evidence_id)."""
        where_filter = {
            "$and": [
                {"user_id": user_id},
                {"chat_id": chat_id},
                {"evidence_id": evidence_id},
            ]
        }
        meta_key = self._meta_key(chat_id, user_id)
        with self._lock:
            try:
                existing = self._collection.get(where=where_filter, include=[])
                if existing.get("ids"):
                    self._collection.delete(where=where_filter)
            except Exception as exc:
                logger.warning(
                    "Ignoring ChromaDB delete error for file '%s/%s': %s",
                    chat_id,
                    evidence_id,
                    exc,
                )
            metadata = self._load_metadata()
            if meta_key in metadata:
                metadata[meta_key] = [
                    r for r in metadata[meta_key] if r.get("evidence_id") != evidence_id
                ]
                self._save_metadata(metadata)

    def ask_question(
        self,
        chat_id: str,
        question: str,
        active_evidence_ids: Optional[List[str]] = None,
        user_id: Optional[str] = None,
    ) -> AskResponse:
        """Retrieve balanced case chunks + global KB chunks, enforce strict grounding in one LLM call."""
        retrieved_case = self._query_chunks_balanced(
            chat_id=chat_id,
            query_text=question,
            active_evidence_ids=active_evidence_ids,
            per_file_k=3,
            max_total=12,
            user_id=user_id,
        )
        retrieved_ids = [
            f"{item.get('chunk_id', item['citation'])}(dist={item['distance']:.3f})"
            for item in retrieved_case
        ]

        # Layer 1 distance gate for case evidence (strictly isolated to chat_id)
        threshold = self._get_threshold()
        case_chunks: List[Dict] = []
        best_distance: Optional[float] = None
        if retrieved_case:
            best_distance = min(item["distance"] for item in retrieved_case)
            # Direct filename or exact evidence_id mention (e.g. "photo_evidence_...jpg" or "e2")
            q_lower = question.lower()
            explicitly_referenced = [
                item
                for item in retrieved_case
                if (
                    (item["metadata"].get("file_name") or "").lower() in q_lower
                    and bool(item["metadata"].get("file_name"))
                )
                or (
                    bool(item["metadata"].get("evidence_id"))
                    and bool(
                        re.search(
                            rf"\b{re.escape(item['metadata']['evidence_id'].lower())}\b",
                            q_lower,
                        )
                    )
                )
            ]
            if best_distance <= threshold:
                case_chunks = retrieved_case
            elif explicitly_referenced:
                logger.info(
                    "Bypassing Layer 1 distance cutoff for explicitly referenced evidence in chat '%s' "
                    "(best_distance=%.4f > threshold=%.4f, matched=%s)",
                    chat_id,
                    best_distance,
                    threshold,
                    [item["citation"] for item in explicitly_referenced],
                )
                case_chunks = explicitly_referenced
            else:
                image_chunks = [
                    item
                    for item in retrieved_case
                    if (item["metadata"].get("file_type") or "").lower() == "image"
                ]
                image_ceiling = max(threshold, IMAGE_VISUAL_DISTANCE_CEILING)
                if (
                    image_chunks
                    and VISUAL_QUESTION_RE.search(question)
                    and min(item["distance"] for item in image_chunks) <= image_ceiling
                ):
                    logger.info(
                        "Passing image chunks past Layer 1 for visual question in chat '%s' "
                        "(best_image_distance=%.4f <= ceiling=%.4f, count=%d)",
                        chat_id,
                        min(item["distance"] for item in image_chunks),
                        image_ceiling,
                        len(image_chunks),
                    )
                    case_chunks = image_chunks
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
                logger.info(
                    "ASK chat_id=%s active_evidence_ids=%s retrieved=%s best_distance=%s "
                    "threshold=%.4f abstained=True answer_type=abstained",
                    chat_id,
                    active_evidence_ids,
                    retrieved_ids,
                    f"{best_distance:.4f}" if best_distance is not None else "None",
                    threshold,
                )
                return AskResponse(
                    answer=ABSTENTION_MESSAGE,
                    abstained=True,
                    citations=[],
                    excerpts=case_excerpts,
                    answer_type="abstained",
                )

            if answer_type == "general_forensic":
                logger.info(
                    "ASK chat_id=%s active_evidence_ids=%s retrieved=%s best_distance=%s "
                    "threshold=%.4f abstained=False answer_type=general_forensic",
                    chat_id,
                    active_evidence_ids,
                    retrieved_ids,
                    f"{best_distance:.4f}" if best_distance is not None else "None",
                    threshold,
                )
                # Keep citations empty for general KB answers so frontend citation chips
                # never attempt to open forensic_reference.md in the case-evidence drawer
                return AskResponse(
                    answer=llm_result.answer,
                    abstained=False,
                    citations=[],
                    excerpts=[],
                    answer_type="general_forensic",
                )

            logger.info(
                "ASK chat_id=%s active_evidence_ids=%s retrieved_count=%d retrieved=%s best_distance=%s "
                "threshold=%.4f abstained=False answer_type=case_evidence answer_len=%d citations=%s",
                chat_id,
                active_evidence_ids,
                len(case_chunks),
                retrieved_ids,
                f"{best_distance:.4f}" if best_distance is not None else "None",
                threshold,
                len(llm_result.answer or ""),
                llm_result.citations,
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
            logger.error(
                "ASK FAILED chat_id=%s active_evidence_ids=%s retrieved=%s error=%s",
                chat_id,
                active_evidence_ids,
                retrieved_ids,
                exc,
            )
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
