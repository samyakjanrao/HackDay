## Summary
On 14 March 2025 at approximately 02:15 the on-call SOC analyst (P. Nair) received an alert for anomalous outbound traffic from srv-core-02. Initial review indicates unauthorized access to the HR file share (/srv/hr) using the service account svc_backup.

## Contractor Access
Contractor M. Hale's engagement ended on 2025-03-07. A revocation ticket (IT-5521) was opened on 2025-03-10 but badge B-4471 was not deactivated before the incident. Facilities confirmed B-4471 had not been returned.

## Containment
svc_backup was disabled at 02:41. Firewall rule FW-117 now blocks 203.0.113.58. Password rotation for all service accounts completed 2025-03-14 09:30.
