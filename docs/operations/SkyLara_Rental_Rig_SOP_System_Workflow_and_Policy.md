# SkyLara Rental Rig SOP, System Workflow, and Policy

## Document purpose
This document defines how SkyLara should handle rental rig issue, canopy assignment, packing, repack control, rig status updates, and cutaway handling.

## 1. What gets written where
This section answers what should be written under the jumper name, what should be written under the canopy or progression side, and what should be written under the rig itself.

| Item or event | Write it under | Status or result | Example notes |
|---|---|---|---|
| Identity check | Jumper profile and live transaction | Verified | ID or passport held, time checked, staff name |
| Last jumped canopy | Jumper profile | Approved canopy size | Last used canopy, jump count on current size, sign off references |
| Downsizing request | Jumper profile | Pending or approved | Wing loading reviewed, instructor sign off, Chief Instructor clearance if needed |
| Rig issued today | Live transaction linked to jumper and rig | Issued | Rig number, main canopy size, issue time, staff issuer |
| Packing after return | Rig profile | Available or In Packing | Main packed, waiting for packer, ready for next issue |
| Loft or repack action | Rig profile | In Loft, Repack Due, Grounded, Cleared for Use | Repack note, loft note, safety note, return to service note |
| Cutaway event | Rig profile and daily sheet | In Loft or Grounded | Direct to loft, loft informed, note added, follow up pending |
| Operational handover note | Daily sheet | Daily update | Short summary for shift handover and follow up |

**Best practice:** do not store a cutaway or loft event only under the jumper name. A jumper profile is for progression and approvals. A rig profile is for the condition and status of the physical rig.

## 2. SOP flow

### 2.1 Purpose
The purpose of this SOP is to keep rental rig operations easy for staff while making every rig traceable by rig number, jumper, and status.

### 2.2 Rental issue process
1. Confirm the jumper identity and hold the ID or passport according to dropzone practice.
2. Open the jumper record or create a live rental transaction in SkyLara.
3. Review the logbook and confirm the last jumped canopy size.
4. Check jump count on the current canopy size and any instructor or Chief Instructor sign off already recorded.
5. Check whether wing loading is suitable for the requested canopy size.
6. Assign the correct canopy size and then assign the rig by rig number.
7. Record jumper name, rig number, canopy size, issue time, and issuing staff member.
8. Update the rig status to Issued.

### 2.3 Canopy assignment rules
1. The jumper should normally continue on the last canopy size properly recorded in the logbook.
2. For canopy sizes from 300 to 200, the jumper must complete at least 15 jumps on each canopy size before moving to the next smaller canopy.
3. For canopy sizes 190 and lower, the jumper must complete at least 25 jumps on each canopy size before moving to the next smaller canopy.
4. Any downsizing must also pass wing loading review.
5. If wing loading does not support the smaller canopy, the jumper must remain on the higher canopy until properly cleared.
6. Where required, downsizing must be signed off by an instructor.
7. Where required, final clearance for a lower canopy must be given by the Chief Instructor after proper review and safe landing performance.

### 2.4 Packing and repack control
1. If the rig comes from the loft with the canopy open and the task concerns only the main canopy, the main canopy may be packed by normal packers according to local procedure.
2. Reserve related work remains with the loft or qualified rigger only.
3. Any repack or reserve control must be confirmed through the rigging loft before the rig is returned to service.
4. The rig status must show the true live condition of the rig at all times.

### 2.5 Return and closeout
1. Verify the returned rig number and check the rig condition.
2. Close the live transaction with the return time and return staff member.
3. Set the next rig status as Available, In Packing, In Loft, Repack Due, Grounded, or Cleared for Use.
4. Return the ID or passport only after the transaction is fully closed.

### 2.6 Cutaway handling
1. If a cutaway happens, the rig goes directly to the loft.
2. The loft informs the responsible staff member when they receive the rig and when further action or clearance is available.
3. The staff member updates the rig profile with a cutaway note and changes the rig status to In Loft or Grounded.
4. The staff member also records the operational follow up note in the daily sheet.
5. The rig must not return to Available until the loft confirms it is safe to use.

## 3. System workflow for SkyLara
SkyLara should turn a simple manual process into a controlled digital flow without slowing the staff down.

### 3.1 Core workflow stages
| Stage | Action | Who updates | Main data or output |
|---|---|---|---|
| 1 | Jumper intake | Rental desk | Identity verified, ID held, logbook reviewed |
| 2 | Eligibility review | Rental desk and instructor if needed | Approved canopy size, wing loading check, warnings if blocked |
| 3 | Rig matching | System and rental desk | Available rigs filtered by canopy size and status |
| 4 | Issue confirmation | Rental desk | Jumper linked to rig number, issue time, issuer, status Issued |
| 5 | Return processing | Rental desk | Return time, condition, next status |
| 6 | Packing or loft follow up | Packers, loft, or rigger | In Packing, In Loft, Repack Due, Cleared for Use |
| 7 | Daily handover | Responsible staff member | Daily note for pending follow up, cutaway, or loft coordination |

### 3.2 Rig status list
| Status | Meaning | When used |
|---|---|---|
| Available | Rig can be issued | Ready, packed, safe, and not blocked |
| Issued | Rig is with a jumper | Live rental transaction is open |
| In Packing | Main canopy packing in progress | Returned and waiting on packer or pack complete confirmation |
| In Loft | Rig is with the loft | Repack, cutaway follow up, reserve control, maintenance, or inspection |
| Repack Due | Rig cannot be issued until repack action is handled | Repack date reached or reserve control needed |
| Grounded | Rig not safe or not cleared for use | Pending loft decision, safety concern, incident, or damage |
| Cleared for Use | Rig has been released by loft or authorized staff | Ready to move back to Available after final confirmation |

### 3.3 Minimum data fields
1. Jumper profile should store identity reference, license information, total jumps, last jumped canopy size, approved canopy sizes, jump count by canopy size, wing loading notes, and sign offs.
2. Rig profile should store rig number, main canopy size, reserve details if needed, current status, repack due date, loft notes, cutaway notes, maintenance notes, and return to service notes.
3. Live transaction should store jumper name, rig number, issue time, return time, issuer, return staff member, canopy size issued, and any approval references.
4. Daily sheet should store short follow up notes for operational handover, including cutaway follow up, loft pending action, or waiting on clearance.

## 4. Policy wording
### Rental rig assignment policy
A rental rig shall only be assigned to a jumper whose logbook history, canopy progression, and approved wing loading support safe use of the assigned canopy. Every issue shall be linked to a unique rig number and recorded in SkyLara.

### Jumper profile policy
Jumper records shall store progression related information such as last jumped canopy size, jump count by canopy size, approved canopy sizes, wing loading review notes, and instructor or Chief Instructor sign off.

### Rig profile policy
Rig records shall store the physical condition and operational status of the rig, including packing status, loft status, repack status, cutaway notes, maintenance notes, and return to service confirmation.

### Cutaway policy
If a cutaway occurs, the rig shall go directly to the loft. The responsible staff member shall update the rig profile, change the rig status, and record the operational update in the daily sheet. The rig shall not return to Available until the loft confirms it is safe to use.

### Packing and repack policy
Normal packers may pack the main canopy where permitted by local procedure. Reserve related work and repack control shall remain with the loft or qualified rigger. A rig may only return to service after appropriate confirmation.

### Status control policy
Every rental rig shall carry a live status in SkyLara. At minimum the system shall support Available, Issued, In Packing, In Loft, Repack Due, Grounded, and Cleared for Use. A rig shall not be issued while in any restricted status.

### Daily sheet policy
The daily sheet shall be used for operational handover and follow up only. It does not replace the rig profile. Where a cutaway, loft action, or maintenance event occurs, the main operational record shall remain in the rig profile, with a short summary copied to the daily sheet for visibility.

## 5. Recommended note templates
### Example note under jumper profile
Last jumped canopy 240. Jump count on 240 confirmed. Eligible to continue on 240. Downsizing to 220 requires instructor sign off and wing loading review.

### Example note under rig profile
Rig 18 returned at 16:20. Main canopy packed. Status set to Available. No loft action required.

### Example cutaway note under rig profile
Rig 12 cutaway reported on load 5. Sent directly to loft at 14:05. Loft informed. Status set to In Loft. Follow up pending loft inspection and clearance.

### Example daily sheet note
Rig 12 sent to loft after cutaway. Waiting on loft feedback. Do not issue until status is changed from In Loft or Grounded to Cleared for Use.

## 6. Final operating rule
Keep progression under the jumper profile, keep the physical condition under the rig profile, and keep short handover follow up in the daily sheet. This keeps the operation simple, traceable, and safe.
