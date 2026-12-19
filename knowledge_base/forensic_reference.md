# Forensic Science & Digital Forensics Reference Guide

## 1. Chain of Custody & Evidence Handling
Chain of custody is the continuous, chronological documentation of the seizure, custody, control, transfer, analysis, and disposition of physical or digital evidence. Every handoff must record the item identifier, description, date and time (preferring UTC), name and signature of the person releasing the item, name and signature of the person receiving it, and the purpose of the transfer. Proper packaging (anti-static or Faraday bags for mobile devices, tamper-evident seals for drives) and unbroken documentation prove in court that evidence was not altered, substituted, or contaminated after collection.

## 2. Cryptographic Hashing (SHA-256 / MD5) & Integrity Verification
A cryptographic hash function converts arbitrary file or disk bytes into a fixed-length digital fingerprint. SHA-256 (256-bit digest) is the modern forensic standard because it is collision-resistant; MD5 (128-bit) and SHA-1 (160-bit) are considered weak against deliberate collisions and should only be kept for legacy compatibility alongside SHA-256. Investigators hash raw unmodified evidence immediately at intake and again before analysis or reporting. If two SHA-256 digests match, the bytes are bit-for-bit identical; changing even a single bit completely alters the digest.

## 3. Write Blockers, Read-Only Mounts & Forensic Disk Imaging
Original digital evidence should never be examined directly in read/write mode because an operating system automatically updates access timestamps, metadata, or journals. Hardware or software write blockers sit between the source storage medium and the acquisition workstation to intercept and block all write commands. Investigators create a bit-stream forensic image (raw/dd, E01, or AFF4) capturing allocated files, unallocated space, and slack space, compute its SHA-256 hash during acquisition, and mount the verified working copy read-only for analysis.

## 4. Order of Volatility (RFC 3227)
Volatile data disappears when power is lost or overwritten, so forensic collection must proceed from most volatile to least volatile:
1. CPU registers and cache
2. Routing tables, ARP cache, process table, kernel statistics, and RAM (live memory)
3. Temporary file systems and swap space
4. Hard disks and solid-state storage (local files, event logs, databases)
5. Remote logging servers, network captures, and monitoring data
6. Physical configuration, network topology, and archival backups

## 5. Log Analysis & UTC Timestamp Correlation
Forensic log analysis correlates events across independent sources such as SSH and OS authentication logs (`sshd`, `sudo`, Windows Security Event IDs 4624/4625/4672), physical badge/access control CSV logs, firewall/proxy traffic, and USB or removable-media audit logs. Investigators must normalize all timestamps to UTC and check for clock skew between systems before merging timelines. Cross-referencing physical entry logs with digital login records helps detect cloned badges, shared credentials, impossible travel, and attempted log truncation or tampering.

## 6. Timeline Reconstruction & Detecting Anomalies
A forensic timeline orders events from filesystem MACB timestamps (Modified, Accessed, Changed, Born/Created), logs, emails, chat exports, and witness statements into a single sequence. Investigators look for anomalies and contradictions: activity occurring after a user exited the building, failed privilege escalations preceding successful commands, large outbound transfers (e.g., SCP/SFTP archives), deleted temporary staging files, gaps in sequential log numbering, and discrepancies between witness descriptions and account owners.

## 7. Incident Response Lifecycle
Standard incident response follows six structured phases (NIST SP 800-61 / SANS framework):
1. **Preparation:** Policies, logging, backups, forensic tooling, and trained response teams.
2. **Identification:** Detecting SIEM alerts, triaging anomalies, and scoping affected hosts and accounts.
3. **Containment:** Isolating compromised hosts, revoking credentials/badges, and preserving volatile state and disk images before destructive actions.
4. **Eradication:** Removing malware, unauthorized accounts, and root causes.
5. **Recovery:** Restoring systems from verified clean backups and monitoring closely for recurrence.
6. **Lessons Learned:** Conducting a post-incident review to document findings, timeline, and defensive improvements.

## 8. Locard's Exchange Principle & Trace Evidence
Locard's Exchange Principle states that every contact leaves a trace: when a perpetrator interacts with a physical or digital scene, they both bring something to it and carry something away. Physical trace evidence includes fibers, latent fingerprints, DNA, tool marks, and shoeprints. Digital equivalents include IP addresses, MAC addresses, SSH keys, browser cookies, registry keys, file metadata, residual fragments in unallocated space, and badge swipe records.

## 9. Evidence Admissibility, Documentation & Forensic Reporting
Forensic findings must be objective, reproducible, and clearly separate observed facts from analytical conclusions. Reports should identify the case ID, UTC generation timestamp, every examined item with its intake SHA-256 hash and size, the tools and methods used, source citations pointing directly to supporting excerpts, and explicit statements of uncertainty or insufficient evidence where facts cannot be proven. Speculation destroys credibility and undermines admissibility under legal standards such as Daubert or Frye.

## 10. Common Digital Artifacts
Frequently examined artifacts include:
- **File Metadata:** EXIF camera/GPS data, PDF author/creation fields, and filesystem timestamps.
- **Browser & Chat Exports:** History, downloads, cached pages, Slack/Teams JSON or text exports showing intent, handoffs, or shared secrets.
- **Removable Media Serials:** USB vendor ID, product ID, serial numbers, and first/last connection times in system logs or Windows registry keys.
- **Visual Evidence OCR:** Strict factual transcription of visible text, timestamps, badge IDs, labels, and screen contents from photographs or screenshots without speculating on unreadable details.
