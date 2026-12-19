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

import requests
from PIL import Image

BASE_URL = "http://127.0.0.1:8000"
SAMPLE_DIR = Path(__file__).parent / "sample_case"


def print_header(title: str) -> None:
    print(f"\n{'=' * 70}")
    print(f"TEST: {title}")
    print("=" * 70)


def check_health() -> None:
    print_header("Health Check")
    resp = requests.get(f"{BASE_URL}/health", timeout=10)
    assert resp.status_code == 200, f"Expected 200, got {resp.status_code}: {resp.text}"
    data = resp.json()
    assert data == {"status": "ok"}, f"Unexpected health payload: {data}"
    print("PASS:", data)


def test_upload_sample_case() -> dict:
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


def test_answerable_question() -> None:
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


def test_unanswerable_trap_question() -> None:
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


def test_cross_chat_isolation() -> None:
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


def test_camera_photo_upload_and_delete() -> None:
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
        check_health()
        test_upload_sample_case()
        test_answerable_question()
        test_unanswerable_trap_question()
        test_cross_chat_isolation()
        test_camera_photo_upload_and_delete()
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
