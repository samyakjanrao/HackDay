"""End-to-end API verification script for FOR06 ForensicQuery.

Run the server first:
    uvicorn main:app --reload --port 8000

Then execute in a second terminal:
    python test_api.py
"""

import io
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests
from fastapi.testclient import TestClient
from PIL import Image

import main as backend_main
from schemas import SummaryOutput

BASE_URL = "http://127.0.0.1:8000"
SAMPLE_DIR = Path(__file__).parent / "sample_case"


def print_header(title: str) -> None:
    print(f"\n{'=' * 70}")
    print(f"TEST: {title}")
    print("=" * 70)


def test_non_colliding_evidence_ids_when_metadata_out_of_sync() -> None:
    """Verify _next_evidence_index checks ChromaDB chunks so IDs never restart at e1."""
    chat_id = "pytest_desync_ids_case"
    client = TestClient(backend_main.app)
    client.delete(f"/chats/{chat_id}")
    try:
        backend_main.rag_engine._collection.upsert(
            ids=[f"{chat_id}::e3::c1"],
            documents=["Existing chunk for e3"],
            metadatas=[{
                "chat_id": chat_id,
                "evidence_id": "e3",
                "file_name": "existing.txt",
                "file_type": "text",
                "citation": "existing.txt#c1",
            }],
        )
        # Even if metadata.json only lists e1 (or nothing), next ID must be e4
        assert backend_main.rag_engine._next_evidence_index(chat_id, []) == 4
        assert backend_main.rag_engine._next_evidence_index(chat_id, [{"evidence_id": "e1"}]) == 4
    finally:
        client.delete(f"/chats/{chat_id}")


def test_vision_rate_limit_returns_clear_http_error() -> None:
    """Exhausting 429/503 retries during Vision OCR must return a clear 429/503 JSON error."""
    import llm_client

    class Fake429(Exception):
        code = 429
        status = "RESOURCE_EXHAUSTED"

    buf = io.BytesIO()
    Image.new("RGB", (320, 240), color=(200, 200, 200)).save(buf, format="JPEG")
    client = TestClient(backend_main.app)

    with patch("llm_client._generate_with_fallback", side_effect=Fake429("429 quota exceeded")):
        resp = client.post(
            "/chats/pytest_429_case/upload",
            files=[("files", ("photo_429.jpg", buf.getvalue(), "image/jpeg"))],
        )
    assert resp.status_code == 429, (resp.status_code, resp.text)
    assert "temporarily unavailable" in resp.json()["detail"].lower()


def test_single_image_visual_question_grounded() -> None:
    """Generic visual questions about an uploaded PNG must reach Layer 2 and return a cited answer."""
    chat_id = "pytest_single_png_visual"
    photo_name = "security_desk_snapshot.png"
    buf = io.BytesIO()
    Image.new("RGB", (640, 480), color=(235, 232, 225)).save(buf, format="PNG")
    client = TestClient(backend_main.app)
    client.delete(f"/chats/{chat_id}")

    ocr_text = (
        "VERBATIM VISIBLE TEXT (OCR):\n"
        "VISITOR PASS #77\n"
        "LOBBY CHECKPOINT\n\n"
        "FACTUAL VISUAL DESCRIPTION:\n"
        "A person in a dark blue jacket standing behind a wooden lobby desk "
        "near a glass entrance door."
    )
    fake_summary = SummaryOutput(
        key_points=[f"Visitor pass #77 photographed at lobby desk [{photo_name}#c1]"],
        citations=[f"{photo_name}#c1"],
    )

    try:
        with patch("file_parser.extract_image_facts", return_value=ocr_text), \
             patch("rag_engine.generate_guided_summary", return_value=fake_summary):
            up = client.post(
                f"/chats/{chat_id}/upload",
                files=[("files", (photo_name, buf.getvalue(), "image/png"))],
            )
        assert up.status_code == 200, up.text
        up_file = up.json()["files_indexed"][0]
        assert up_file["evidence_id"] == "e1"
        assert up_file["type"] == "image"
        assert up_file["filename"] == photo_name
        assert up_file["chunks_indexed"] > 0

        # Ask a generic visual question (in real embeddings these often exceed L2 distance 1.25)
        captured_chunks = []

        def fake_grounded(question, chunks, kb_chunks=None):
            captured_chunks.extend(chunks)
            from schemas import LLMQAResponse
            return LLMQAResponse(
                answer=f"The picture shows a person in a dark blue jacket at a wooden lobby desk [{photo_name}#c1].",
                abstained=False,
                citations=[f"{photo_name}#c1"],
                answer_type="case_evidence",
            )

        with patch("rag_engine.answer_question_grounded", side_effect=fake_grounded):
            ask_resp = client.post(
                f"/chats/{chat_id}/ask",
                json={"question": "Who is in the picture?", "active_evidence_ids": ["e1"]},
            )
        assert ask_resp.status_code == 200, ask_resp.text
        ask_data = ask_resp.json()
        assert ask_data["abstained"] is False, ask_data
        assert len(ask_data["answer"]) > 0
        assert f"{photo_name}#c1" in ask_data["citations"]
        assert len(captured_chunks) >= 1, "Image chunk must reach Layer 2 LLM grounding check"

        # Unrelated trap question must still abstain cleanly
        from schemas import LLMQAResponse
        with patch("rag_engine.answer_question_grounded", return_value=LLMQAResponse(
            answer="Insufficient evidence in the uploaded case files to answer this question.",
            abstained=True,
            citations=[],
            answer_type="abstained",
        )):
            trap_resp = client.post(
                f"/chats/{chat_id}/ask",
                json={
                    "question": "What is the buyer's offshore bank account number?",
                    "active_evidence_ids": ["e1"],
                },
            )
        assert trap_resp.status_code == 200
        assert trap_resp.json()["abstained"] is True
    finally:
        client.delete(f"/chats/{chat_id}")


def test_sequential_camera_images_same_case() -> None:
    """Regression test: uploading a 2nd camera photo into the same chat must not collide or fail /ask."""
    chat_id = "pytest_seq_cam_case"
    photo_1 = "photo_evidence_20261219_220001.jpg"
    photo_2 = "photo_evidence_20261219_220002.jpg"
    photo_3 = "photo_evidence_20261219_220003.jpg"

    def make_jpeg_bytes(color: tuple[int, int, int]) -> bytes:
        buf = io.BytesIO()
        Image.new("RGB", (640, 480), color=color).save(buf, format="JPEG", quality=85)
        return buf.getvalue()

    def mock_gemini_json(payload: dict) -> MagicMock:
        m = MagicMock()
        m.text = json.dumps(payload)
        return m

    ocr_1 = (
        "VERBATIM VISIBLE TEXT (OCR):\n"
        "BADGE B-402\n"
        "ROOM B2\n\n"
        "FACTUAL VISUAL DESCRIPTION:\n"
        "A white access badge photographed on a dark desk."
    )
    ocr_2 = (
        "VERBATIM VISIBLE TEXT (OCR):\n"
        "SERIAL USB-9981-XK\n"
        "CONFISCATED DRIVE\n\n"
        "FACTUAL VISUAL DESCRIPTION:\n"
        "A silver USB flash drive with a handwritten yellow evidence tag."
    )

    client = TestClient(backend_main.app)
    client.delete(f"/chats/{chat_id}")

    try:
        # 1. Upload Image 1 -> e1
        summary_1 = SummaryOutput(
            key_points=[f"White access badge B-402 photographed [{photo_1}#c1]"],
            citations=[f"{photo_1}#c1"],
        )
        with patch("file_parser.extract_image_facts", return_value=ocr_1), \
             patch("rag_engine.generate_guided_summary", return_value=summary_1):
            r_up1 = client.post(
                f"/chats/{chat_id}/upload",
                files=[("files", (photo_1, make_jpeg_bytes((240, 240, 245)), "image/jpeg"))],
            )
        assert r_up1.status_code == 200, r_up1.text
        d_up1 = r_up1.json()
        assert d_up1["files_indexed"][0]["evidence_id"] == "e1", d_up1
        assert d_up1["files_indexed"][0]["type"] == "image", d_up1

        # 2. Ask about Image 1 with active_evidence_ids=["e1"]
        with patch("llm_client._generate_with_fallback", return_value=mock_gemini_json({
            "answer": f"Image 1 shows access badge B-402 [{photo_1}#c1].",
            "abstained": False,
            "citations": [f"{photo_1}#c1"],
            "answer_type": "case_evidence",
        })):
            r_ask1 = client.post(
                f"/chats/{chat_id}/ask",
                json={"question": "What badge is in the photo?", "active_evidence_ids": ["e1"]},
            )
        assert r_ask1.status_code == 200, r_ask1.text
        assert r_ask1.json()["abstained"] is False
        assert f"{photo_1}#c1" in r_ask1.json()["citations"]

        # 3. Upload Image 2 into the SAME chat_id -> e2 (must NOT overwrite e1)
        summary_2 = SummaryOutput(
            key_points=[
                f"White access badge B-402 photographed [{photo_1}#c1]",
                f"Silver USB flash drive USB-9981-XK photographed [{photo_2}#c1]",
            ],
            citations=[f"{photo_1}#c1", f"{photo_2}#c1"],
        )
        with patch("file_parser.extract_image_facts", return_value=ocr_2), \
             patch("rag_engine.generate_guided_summary", return_value=summary_2):
            r_up2 = client.post(
                f"/chats/{chat_id}/upload",
                files=[("files", (photo_2, make_jpeg_bytes((220, 230, 210)), "image/jpeg"))],
            )
        assert r_up2.status_code == 200, r_up2.text
        d_up2 = r_up2.json()
        assert d_up2["files_indexed"][0]["evidence_id"] == "e2", d_up2
        assert d_up2["chunk_count"] >= 2, d_up2

        # 4. Verify GET /evidence returns both distinct evidence IDs (e1 and e2)
        ev_resp = client.get(f"/chats/{chat_id}/evidence")
        assert ev_resp.status_code == 200, ev_resp.text
        ev_ids = [item["evidence_id"] for item in ev_resp.json()["files"]]
        assert ev_ids == ["e1", "e2"], f"Expected ['e1', 'e2'], got {ev_ids}"

        # Confirm ChromaDB has distinct non-overwriting chunk IDs for both images
        stored = backend_main.rag_engine._collection.get(where={"chat_id": chat_id}, include=[])
        stored_ids = set(stored.get("ids") or [])
        assert f"{chat_id}::e1::c1" in stored_ids, stored_ids
        assert f"{chat_id}::e2::c1" in stored_ids, stored_ids

        # 5a. Ask about Image 1 AGAIN with BOTH active IDs (e1 and e2)
        captured_img1_chunks = []

        def capture_ask_img1(question, chunks, kb_chunks=None):
            captured_img1_chunks.extend(chunks)
            from schemas import LLMQAResponse
            return LLMQAResponse(
                answer=f"Image 1 shows access badge B-402 [{photo_1}#c1].",
                abstained=False,
                citations=[f"{photo_1}#c1"],
                answer_type="case_evidence",
            )

        with patch("rag_engine.answer_question_grounded", side_effect=capture_ask_img1):
            r_ask1_again = client.post(
                f"/chats/{chat_id}/ask",
                json={
                    "question": f"What does {photo_1} show?",
                    "active_evidence_ids": ["e1", "e2"],
                },
            )
        assert r_ask1_again.status_code == 200, r_ask1_again.text
        d_ask1_again = r_ask1_again.json()
        assert d_ask1_again["abstained"] is False, d_ask1_again
        assert f"{photo_1}#c1" in d_ask1_again["citations"], d_ask1_again
        retrieved_eids_1 = {c["metadata"]["evidence_id"] for c in captured_img1_chunks}
        assert "e1" in retrieved_eids_1, f"Image 1 (e1) missing from retrieved chunks: {retrieved_eids_1}"

        # 5b. Ask specifically about Image 2 with BOTH active IDs and confirm e2 is retrieved
        captured_chunks = []

        def capture_ask(question, chunks, kb_chunks=None):
            captured_chunks.extend(chunks)
            from schemas import LLMQAResponse
            return LLMQAResponse(
                answer=f"The second photo shows a silver USB flash drive labeled USB-9981-XK [{photo_2}#c1].",
                abstained=False,
                citations=[f"{photo_2}#c1"],
                answer_type="case_evidence",
            )

        with patch("rag_engine.answer_question_grounded", side_effect=capture_ask):
            r_ask2 = client.post(
                f"/chats/{chat_id}/ask",
                json={
                    "question": f"What does {photo_2} show?",
                    "active_evidence_ids": ["e1", "e2"],
                },
            )
        assert r_ask2.status_code == 200, r_ask2.text
        d_ask2 = r_ask2.json()
        assert d_ask2["abstained"] is False, d_ask2
        assert f"{photo_2}#c1" in d_ask2["citations"], d_ask2
        retrieved_eids = {c["metadata"]["evidence_id"] for c in captured_chunks}
        assert "e2" in retrieved_eids, f"Image 2 (e2) missing from retrieved chunks: {retrieved_eids}"

        # 6. Upload Image 3 with empty OCR output -> must NOT be silently dropped
        with patch("file_parser.extract_image_facts", return_value=""), \
             patch("rag_engine.generate_guided_summary", return_value=summary_2):
            r_up3 = client.post(
                f"/chats/{chat_id}/upload",
                files=[("files", (photo_3, make_jpeg_bytes((15, 15, 15)), "image/jpeg"))],
            )
        assert r_up3.status_code == 200, r_up3.text
        assert r_up3.json()["files_indexed"][0]["evidence_id"] == "e3"
        assert r_up3.json()["files_indexed"][0]["chunk_count"] >= 1
    finally:
        client.delete(f"/chats/{chat_id}")


def live_check_health() -> None:
    print_header("Health Check")
    resp = requests.get(f"{BASE_URL}/health", timeout=10)
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"
    data = resp.json()
    assert data == {"status": "ok"}, f"Unexpected health payload: {data}"
    print("PASS:", data)


def live_test_upload_sample_case() -> dict:
    print_header("1. Upload sample_case/ to case_1 with summary_focus")
    sample_files = sorted(SAMPLE_DIR.iterdir())
    assert sample_files, f"No files found in {SAMPLE_DIR}"

    opened_handles = []
    multipart_files = []
    try:
        for file_path in sample_files:
            if file_path.is_file():
                handle = file_path.open("rb")
                opened_handles.append(handle)
                multipart_files.append(("files", (file_path.name, handle)))

        resp = requests.post(
            f"{BASE_URL}/chats/case_1/upload",
            files=multipart_files,
            data={
                "summary_focus": (
                    "Identify who had access to spare badge B-402 and "
                    "Server Room B2 after midnight"
                )
            },
            timeout=120,
        )
    finally:
        for handle in opened_handles:
            handle.close()

    assert resp.status_code == 200, f"Upload failed ({resp.status_code}): {resp.text}"
    data = resp.json()
    print(json.dumps(data, indent=2))

    assert data["chat_id"] == "case_1"
    assert len(data["files_indexed"]) == len(multipart_files)
    assert data["chunk_count"] > 0
    assert len(data["summary"]["key_points"]) > 0
    assert len(data["summary"]["citations"]) > 0, "Expected at least one citation in summary"

    # Also verify GET /chats/case_1/evidence
    ev_resp = requests.get(f"{BASE_URL}/chats/case_1/evidence", timeout=10)
    assert ev_resp.status_code == 200
    ev_data = ev_resp.json()
    assert len(ev_data["files"]) >= len(multipart_files)
    print(f"PASS: Indexed {len(data['files_indexed'])} files ({data['chunk_count']} total chunks).")
    return data


def live_test_answerable_question() -> None:
    print_header("2. Answerable Question with Citations & Excerpts")
    payload = {
        "question": (
            "Who's badge was used to enter Server Room B2 after midnight, "
            "and what file was transferred externally?"
        ),
        "active_evidence_ids": [],
    }
    resp = requests.post(f"{BASE_URL}/chats/case_1/ask", json=payload, timeout=60)
    assert resp.status_code == 200, f"Ask failed ({resp.status_code}): {resp.text}"
    data = resp.json()
    print(json.dumps(data, indent=2))

    assert data["abstained"] is False, "Expected abstained=False for answerable question"
    assert len(data["citations"]) > 0, "Expected inline citations"
    assert len(data["excerpts"]) > 0, "Expected raw excerpts"
    assert "[" in data["answer"] and "#c" in data["answer"], (
        "Expected inline [filename#cN] citation inside answer"
    )
    print("PASS: Answer grounded with citations and excerpts.")


def live_test_unanswerable_trap_question() -> None:
    print_header("3. Unanswerable Trap Question (Abstention Check)")
    payload = {
        "question": (
            "What is the real name and bank account number of the person who "
            "paid a ransom from IP 198.51.100.44?"
        ),
    }
    resp = requests.post(f"{BASE_URL}/chats/case_1/ask", json=payload, timeout=60)
    assert resp.status_code == 200, f"Ask failed ({resp.status_code}): {resp.text}"
    data = resp.json()
    print(json.dumps(data, indent=2))

    assert data["abstained"] is True, (
        "Expected abstained=True for unanswerable trap question"
    )
    assert data["citations"] == [], "Expected no citations when abstaining"
    print("PASS: Properly abstained on unsupported trap question.")


def live_test_cross_chat_isolation() -> None:
    print_header("4. Cross-Chat Isolation (case_2 vs case_1)")
    ev_resp = requests.get(f"{BASE_URL}/chats/case_2/evidence", timeout=10)
    assert ev_resp.status_code == 200
    ev_data = ev_resp.json()
    assert ev_data["files"] == [], f"Expected empty evidence for case_2, got: {ev_data}"

    ask_resp = requests.post(
        f"{BASE_URL}/chats/case_2/ask",
        json={"question": "Who entered Server Room B2 after midnight?"},
        timeout=30,
    )
    assert ask_resp.status_code == 200
    ask_data = ask_resp.json()
    print(json.dumps(ask_data, indent=2))

    assert ask_data["abstained"] is True, "case_2 must abstain when it has no evidence"
    assert ask_data["excerpts"] == [], "case_2 must not receive excerpts from case_1"
    assert ask_data["citations"] == [], "case_2 must not receive citations from case_1"
    print("PASS: case_2 is strictly isolated from case_1.")


def live_test_camera_photo_upload_and_delete() -> None:
    print_header("5. Camera JPEG Upload, Active-Evidence Filter & Delete")
    chat_id = "camera_test_case"
    fresh_chat = "fresh_empty_case_check"
    photo_name = "photo_evidence_20261219_213000.jpg"

    # Fresh chat must return {"files": []} with HTTP 200
    fresh_ev = requests.get(f"{BASE_URL}/chats/{fresh_chat}/evidence", timeout=10)
    assert fresh_ev.status_code == 200, f"Expected 200, got {fresh_ev.status_code}"
    assert fresh_ev.json() == {"files": []}, f"Unexpected fresh evidence: {fresh_ev.json()}"

    # Create a small in-memory JPEG photo with Pillow
    buf = io.BytesIO()
    img = Image.new("RGB", (640, 480), color=(240, 240, 245))
    img.save(buf, format="JPEG", quality=85)
    buf.seek(0)

    up_resp = requests.post(
        f"{BASE_URL}/chats/{chat_id}/upload",
        files=[("files", (photo_name, buf, "image/jpeg"))],
        data={"summary_focus": "Inspect photographed evidence"},
        timeout=120,
    )
    assert up_resp.status_code == 200, f"Photo upload failed ({up_resp.status_code}): {up_resp.text}"
    up_data = up_resp.json()
    assert up_data["files_indexed"][0]["type"] == "image", up_data
    assert up_data["files_indexed"][0]["name"] == photo_name, up_data
    photo_eid = up_data["files_indexed"][0]["evidence_id"]

    # Confirm GET /evidence returns type="image"
    ev_resp = requests.get(f"{BASE_URL}/chats/{chat_id}/evidence", timeout=10)
    assert ev_resp.status_code == 200
    assert ev_resp.json()["files"][0]["type"] == "image"

    # Confirm excluding the photo from active_evidence_ids forces abstention
    ask_excluded = requests.post(
        f"{BASE_URL}/chats/{chat_id}/ask",
        json={"question": "What does the photo show?", "active_evidence_ids": ["nonexistent_e99"]},
        timeout=60,
    )
    assert ask_excluded.status_code == 200
    assert ask_excluded.json()["abstained"] is True, ask_excluded.json()

    # Delete the test chat cleanly and verify {"deleted": true, "chat_id": chat_id}
    del_resp = requests.delete(f"{BASE_URL}/chats/{chat_id}", timeout=10)
    assert del_resp.status_code == 200, del_resp.text
    del_data = del_resp.json()
    assert del_data.get("deleted") is True and del_data.get("chat_id") == chat_id, del_data
    print(f"PASS: Uploaded {photo_name} ({photo_eid}), verified isolation/filter, deleted cleanly.")


def main() -> None:
    try:
        live_check_health()
        live_test_upload_sample_case()
        live_test_answerable_question()
        live_test_unanswerable_trap_question()
        live_test_cross_chat_isolation()
        live_test_camera_photo_upload_and_delete()
        print("\nALL TESTS PASSED SUCCESSFULLY.")
    except AssertionError as exc:
        print(f"\nTEST FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
    except requests.ConnectionError:
        print(
            f"\nCould not connect to {BASE_URL}. "
            "Start the server first with: uvicorn main:app --reload --port 8000",
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
