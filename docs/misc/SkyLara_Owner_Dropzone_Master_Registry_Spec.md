# SkyLara Owner + Dropzone Master Registry Spec

## Purpose
Define the SkyLara owner-level control system for:
- the global dropzone registry
- dropzone create/edit/freeze/hide/archive controls
- XLS import and update
- centralized dropzone master data
- dashboard/mobile/API consistency
- signup affiliation and multi-dropzone membership
- owner reporting and module visibility control

This spec is the source of truth for the owner-facing dropzone registry and related admin workflows.

## Product goals
SkyLara owner must be able to:
- import all dropzones from XLS
- create a new dropzone manually
- edit any dropzone field
- freeze or hide a dropzone
- archive a dropzone
- delete only with strict safeguards
- control which tabs/modules are visible for that dropzone
- control pricing visibility and commercial settings
- generate reports on dropzone operations and health
- manage dropzone owner accounts and permissions
- review all user signups centrally before or alongside DZ-level affiliation

## Source workbook reviewed
Workbook: `Skytribe Pilot Project (1).xlsx`

Relevant source sheets observed:
- `Pilot Project`
- `Dropzone_DB`
- `Aircraft_DB`
- `Location Data`
- `Data_Lists`
- `Assumptions`
- `Data Quality Audit`

Primary source columns observed in the main sheet:
- Region
- Country
- City
- DropZone
- DZ Size
- Seasonal (Months)
- Maps Location
- Number/Instructor
- Number/Instructor
- Avr. # of Jumps/Year
- Total # of Jumps/Year
- Price/Jump
- Total Value of Jumps
- Our Transactional Fee
- Total Revenue
- Payment Gateway
- DZ Transactional Fee
- Aircraft Type
- Facility
- Typical Capacity
- Standard Altitude
- Key Features
- Marcos Note
- Omar Notes

## Important source-data issue
The workbook currently contains two columns with the same header:
- `Number/Instructor`
- `Number/Instructor`

This must not be carried into production as-is.

### Required import rule
At import time, the system must force column mapping for these two fields into canonical names, for example:
- `numberOfInstructors`
- `sourceMetricB` until confirmed

The system should not silently guess field meaning for ambiguous headers.

## Canonical dropzone data model

### 1. Dropzone master identity
- dropzoneId
- dropzoneCode
- dropzoneName
- region
- country
- city
- timezone
- mapsLocationText
- latitude
- longitude
- googlePlaceId nullable
- website nullable
- contactEmail nullable
- contactPhone nullable

### 2. Operational profile
- dzSize
- seasonalMonths
- standardAltitudeFt
- typicalCapacityLabel
- aircraftSummary
- facilitySummary
- keyFeatures
- numberOfInstructors nullable
- sourceMetricB nullable until semantic mapping is confirmed
- supportedDisciplines nullable
- weatherEnabled
- manifestEnabled
- publicProfileEnabled
- eventsEnabled
- marketplaceEnabled

### 3. Commercial profile
- pricePerJump
- defaultCurrency
- totalJumpsPerYear
- avgJumpsPerYear
- totalJumpValue
- ourTransactionalFee
- expectedSkyLaraRevenue
- paymentGateway
- dzTransactionalFee
- commercialNotes nullable

### 4. Governance state
- isActive
- isHidden
- isFrozen
- isArchived
- isVerified
- visibilityState
- internalOwnerNotes
- createdAt
- updatedAt
- updatedByUserId

### 5. Module visibility controls
Per dropzone, SkyLara owner should be able to enable/disable or hide:
- public profile tab
- weather tab
- manifest tab
- marketplace tab
- boogies/events tab
- accommodation tab
- reports tab
- careers tab
- learning tab
- F&B tab
- AI assistant tab if needed

## Dropzone owner management
SkyLara owner should be able to create and manage dropzone-level owner/admin accounts:
- dropzone owner
- dz manager
- safety lead
- manifest lead
- finance lead
- editor-only roles
- read-only roles

These are not the same as SkyLara global owner roles.

## User signup and affiliation rules

### Central signup rule
When any user signs up from the application:
- the account is created centrally in SkyLara
- the central user is visible to SkyLara owner
- the user is not owned by one dropzone only

This applies to:
- skydivers
- coaches
- instructors
- organizers
- videographers
- fun jumpers
- beginners / non-skydivers

### Multi-dropzone affiliation rule
A user may be affiliated with multiple dropzones.

Relationship examples:
- home DZ
- frequent DZ
- instructor at
- coach at
- organizer at
- member
- visitor

### Single active manifesting rule
A user can have multiple affiliated dropzones, but can only have one active manifesting context at a time in real-time.

This prevents multi-DZ manifest conflicts.

## Owner admin workflows

### Create dropzone
1. open owner dashboard
2. click create dropzone
3. enter identity and operations data
4. optionally assign owner/admin
5. set module visibility
6. save
7. create audit entry

### Edit dropzone
1. open dropzone record
2. edit any owner-controlled fields
3. save
4. write audit entry
5. invalidate/recompute downstream summaries if needed

### Hide dropzone
Hidden means:
- not shown publicly
- not shown in user-facing discovery unless allowed
- still preserved in the database

### Freeze dropzone
Frozen means:
- no operational edits by DZ users
- no manifesting or active commercial actions if policy requires
- owner-only changes allowed

### Archive dropzone
Archived means:
- historical record kept
- hidden from active operational flows
- reportable historically

### Delete dropzone
Deletion should be heavily restricted and likely soft-delete only.

## Import / export requirements

### Import sources
Support:
- XLSX
- CSV later if needed

### Import workflow
1. upload file
2. choose sheet
3. map columns
4. validate required fields
5. detect duplicates
6. preview create/update outcome
7. import
8. show import report
9. write audit trail

### Duplicate matching strategy
Prefer matching by:
1. dropzoneName + country + city
2. exact lat/long proximity if available
3. imported source code if later present

### Update modes
- create only
- update only
- create or update
- update selected fields only

### Export workflow
Every major owner/admin page should support export where appropriate:
- CSV export
- XLSX export
- filtered export
- current view export

## Import/export option requirement
The product requirement is:
> import/export option in each page and window need it

Recommended interpretation:
- every major management page should support export
- only owner/admin import pages should support import where it is safe
- destructive bulk imports should be permissioned and auditable

## Owner reports
SkyLara owner should be able to generate:
- dropzones by region/country
- active vs hidden vs frozen vs archived
- jump volume ranking
- revenue estimate ranking
- payment gateway coverage
- missing data report
- aircraft/facility richness report
- seasonal operations report
- module enablement report
- signup affiliation report
- dropzone operational health report

## Required APIs

### Owner dropzone registry
- GET /owner/dropzones
- POST /owner/dropzones
- GET /owner/dropzones/:id
- PATCH /owner/dropzones/:id
- POST /owner/dropzones/:id/freeze
- POST /owner/dropzones/:id/unfreeze
- POST /owner/dropzones/:id/hide
- POST /owner/dropzones/:id/unhide
- POST /owner/dropzones/:id/archive
- DELETE /owner/dropzones/:id (soft-delete guarded)

### Import/export
- POST /owner/dropzones/import
- GET /owner/dropzones/import/:jobId
- GET /owner/dropzones/export

### Module visibility
- GET /owner/dropzones/:id/modules
- PATCH /owner/dropzones/:id/modules

### Dropzone owners/admins
- GET /owner/dropzones/:id/admins
- POST /owner/dropzones/:id/admins
- PATCH /owner/dropzones/:id/admins/:adminId
- DELETE /owner/dropzones/:id/admins/:adminId

### User affiliation
- GET /owner/users
- GET /owner/users/:id
- GET /owner/users/:id/dropzone-affiliations
- PATCH /owner/users/:id/dropzone-affiliations
- GET /dropzones/:id/affiliated-users

## Dashboard surfaces
SkyLara owner dashboard should include:
- global dropzone registry table
- map view
- hidden/frozen/archive controls
- module visibility controls
- pricing and commercial card
- import/export entry points
- full report center
- signup monitoring
- dropzone owner/admin assignment

## Mobile and dashboard unification rule
Login, profile, affiliation, and selected-dropzone context must resolve to one shared backend truth.
Do not create separate mobile-only or dashboard-only dropzone identity data.

## Recommended future enhancements
- geospatial nearest DZ ranking
- owner quality score
- completeness score
- public profile preview
- auto-geocoding at import
- import diff approval workflow
