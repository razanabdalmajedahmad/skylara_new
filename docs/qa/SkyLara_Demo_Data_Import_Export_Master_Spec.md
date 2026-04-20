# SkyLara Demo Data, Import/Export, and Reset Module Master Spec

## Purpose

This file defines the production-grade data management module for SkyLara. It covers demo scenario loading, tenant data import/export, data reset, and operation history with full audit trailing.

The module is designed to support:
- Dropzone onboarding with realistic pre-built demo data
- Bulk import of CSV or JSON data with conflict resolution
- Full tenant data export for backup, migration, or analytics
- Safe tenant reset with multi-level preservation modes
- Complete operation history and rollback capability

All operations are restricted to admin roles and logged to the audit trail. Destructive operations require explicit confirmation.

---

## Module Architecture

### Backend

| Component | Path |
|---|---|
| Routes | `apps/api/src/routes/dataManagement.ts` |
| Service | `apps/api/src/services/demoDataService.ts` |
| Scenario packs | `prisma/scenarios/*.ts` |
| Scenario types | `prisma/scenarios/types.ts` |
| Schema model | `DataOperation` in `prisma/schema.prisma` |

### Frontend (Next.js Dashboard)

| Page | Path |
|---|---|
| Hub / overview | `apps/web/src/app/dashboard/admin/data-management/page.tsx` |
| Scenarios | `apps/web/src/app/dashboard/admin/data-management/scenarios/page.tsx` |
| Import | `apps/web/src/app/dashboard/admin/data-management/import/page.tsx` |
| Export | `apps/web/src/app/dashboard/admin/data-management/export/page.tsx` |
| Reset | `apps/web/src/app/dashboard/admin/data-management/reset/page.tsx` |
| History | `apps/web/src/app/dashboard/admin/data-management/history/page.tsx` |

---

## Permissions

All endpoints require authentication via JWT. Role restrictions are enforced per endpoint:

| Endpoint group | Allowed roles |
|---|---|
| List scenarios, preview, parse CSV, validate import, export, operation history | `PLATFORM_ADMIN`, `DZ_OWNER`, `DZ_MANAGER` |
| Load scenario, bulk load, clear demo data, import commit, reset, rollback | `PLATFORM_ADMIN`, `DZ_OWNER` |

---

## DataOperation Schema

All operations create a `DataOperation` record for audit and rollback tracking.

```prisma
model DataOperation {
  id                Int       @id @default(autoincrement())
  uuid              String    @unique @default(uuid())
  operationType     String    // IMPORT, EXPORT, DEMO_LOAD, DEMO_CLEAR, TENANT_RESET
  status            String    @default("PENDING") // PENDING, PREVIEW, RUNNING, COMPLETED, FAILED, ROLLED_BACK
  userId            Int
  dropzoneId        Int?
  organizationId    Int?
  scenarioKey       String?   // e.g. "turbine-dz"
  batchId           String?   // UUID for rollback grouping
  recordsAffected   Int       @default(0)
  modulesAffected   Json?     // ["users","aircraft","loads",...]
  previewData       Json?     // dry-run summary
  errorLog          Json?     // error details
  conflictStrategy  String?   // SKIP, REPLACE, MERGE
  exportFormat      String?   // JSON, CSV
  exportUrl         String?   // S3 or local path
  startedAt         DateTime?
  completedAt       DateTime?
  rolledBackAt      DateTime?
  createdAt         DateTime  @default(now())

  user              User      @relation(...)
  dropzone          Dropzone? @relation(...)
  organization      Organization? @relation(...)
}
```

Indexed on: `userId`, `dropzoneId`, `operationType`, `status`, `batchId`, `createdAt`.

---

## API Endpoints

### Scenarios

#### `GET /data-management/scenarios`

List all available demo scenario packs.

**Response:**
```json
{
  "scenarios": [
    {
      "key": "turbine-dz",
      "name": "High-Volume Turbine DZ",
      "description": "Busy Perris-style DZ with 2 aircraft, 80+ athletes...",
      "tags": ["turbine", "high-volume", "tandem", "aff", "sport", "full-demo"],
      "estimatedRecords": 400
    }
  ]
}
```

#### `GET /data-management/scenarios/:key/preview`

Dry-run preview of what a scenario will create. Does not modify data.

**Response:**
```json
{
  "operationType": "DEMO_LOAD",
  "scenarioKey": "turbine-dz",
  "recordCounts": { "total": 400 },
  "warnings": [
    "This will create demo users, loads, aircraft, gear, and other data in your dropzone.",
    "All demo records are tagged with a batch ID for easy removal.",
    "Existing data will NOT be modified or deleted."
  ],
  "estimatedDuration": "10-30 seconds"
}
```

**Error:** `404` if scenario key is unknown.

#### `POST /data-management/scenarios/:key/load`

Load a demo scenario into the database. All created records are tagged with a shared `batchId` for rollback.

**Response:**
```json
{
  "operationId": 42,
  "status": "COMPLETED",
  "recordsAffected": 387,
  "modulesAffected": ["organizations", "dropzones", "staff", "athletes", "aircraft", "loads", "slots", "gear", "rigs", "waiverTemplates", "bookingPackages", "incidents", "boogies", "jobPosts", "courses", "campaigns"],
  "errors": [],
  "durationMs": 12340
}
```

#### `POST /data-management/scenarios/bulk-load`

Load multiple scenarios in sequence.

**Request:**
```json
{
  "scenarioKeys": ["turbine-dz", "tandem-dz", "training-camp"]
}
```

Maximum 7 keys per request.

**Response:**
```json
{
  "results": [ /* OperationResult per key */ ],
  "totalRecords": 610,
  "totalDurationMs": 35000
}
```

#### `POST /data-management/scenarios/clear`

Clear all demo data created by a specific batch.

**Request:**
```json
{
  "batchId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
}
```

Deletes all `User` records where `importBatchId` matches the given `batchId`. Uses `SET FOREIGN_KEY_CHECKS = 0` for cascaded cleanup. Audit logs are never deleted.

**Response:**
```json
{
  "operationId": 43,
  "status": "COMPLETED",
  "recordsAffected": 85,
  "modulesAffected": ["users", "roles", "profiles", "wallets", "athletes", "slots"],
  "errors": [],
  "durationMs": 8200
}
```

---

### Import

#### `POST /data-management/import/parse-csv`

Parse raw CSV text into structured JSON data. Auto-detects the module from column headers.

**Request:**
```json
{
  "csvText": "email,firstName,lastName\njohn@example.com,John,Doe",
  "moduleHint": "users"
}
```

**Response:**
```json
{
  "module": "users",
  "rows": [{ "email": "john@example.com", "firstName": "John", "lastName": "Doe" }],
  "headers": ["email", "firstName", "lastName"],
  "errors": []
}
```

Auto-detection rules by column presence:

| Headers detected | Module assigned |
|---|---|
| `registration` + `maxcapacity` | `aircraft` |
| `totaljumps` or `homedropzoneid` | `athletes` |
| `geartype` or `serialnumber` + `manufacturer` | `gear` |
| `email` + `firstname`/`lastname` | `users` |
| `loadnumber` + `status` | `loads` |
| `rigtype` | `rigs` |
| `severity` + `reportedbyid` | `incidents` |

#### `POST /data-management/import/validate`

Dry-run validation of import data. Checks for conflicts against existing records.

**Request:**
```json
{
  "data": {
    "users": [{ "email": "existing@dz.com", "firstName": "Jane", "lastName": "Doe" }],
    "aircraft": [{ "registration": "N123AB", "type": "Cessna 208B", "maxCapacity": 15 }]
  },
  "dropzoneId": 1
}
```

**Response:**
```json
{
  "valid": true,
  "modules": [
    { "module": "users", "newRecords": 0, "conflicts": 1, "errors": [] },
    { "module": "aircraft", "newRecords": 1, "conflicts": 0, "errors": [] }
  ],
  "totalNew": 1,
  "totalConflicts": 1
}
```

Supported import modules: `users`, `athletes`, `aircraft`, `gear`.

#### `POST /data-management/import/commit`

Execute the import with conflict resolution.

**Request:**
```json
{
  "data": {
    "users": [{ "email": "new@dz.com", "firstName": "New", "lastName": "User" }]
  },
  "conflictStrategy": "SKIP",
  "format": "JSON"
}
```

**Conflict strategies:**

| Strategy | Behavior |
|---|---|
| `SKIP` | Skip rows where a matching record exists (default) |
| `REPLACE` | Overwrite existing record fields with imported values |
| `MERGE` | Only fill in fields that are currently empty on the existing record |

All imported users are tagged with `importBatchId` for later rollback. Default password for created users is `demo2026` (scrypt hashed).

**Response:**
```json
{
  "operationId": 44,
  "status": "COMPLETED",
  "recordsAffected": 5,
  "modulesAffected": ["users"],
  "errors": [],
  "durationMs": 2100
}
```

---

### Export

#### `POST /data-management/export`

Export tenant data by dropzone. Supports module filtering and JSON/CSV format.

**Request:**
```json
{
  "dropzoneId": 1,
  "modules": ["users", "aircraft", "loads"],
  "format": "JSON"
}
```

Default modules when `modules` is omitted: `users`, `athletes`, `aircraft`, `loads`, `gear`, `rigs`, `incidents`, `boogies`.

**Response (JSON format):**
```json
{
  "operationId": 45,
  "recordCount": 120,
  "modules": ["users", "aircraft", "loads"],
  "format": "JSON",
  "data": {
    "users": [{ "id": 1, "email": "...", "firstName": "...", ... }],
    "aircraft": [...],
    "loads": [{ "id": 1, "slots": [...], ... }]
  }
}
```

**Response (CSV format):**
```json
{
  "operationId": 45,
  "recordCount": 120,
  "modules": ["users", "aircraft", "loads"],
  "format": "CSV",
  "data": {
    "users": "\"id\",\"email\",\"firstName\",...\n1,\"user@dz.com\",\"John\",...",
    "aircraft": "...",
    "loads": "..."
  }
}
```

CSV export flattens nested objects using dot notation (e.g., `slots.0.jumpType`) and arrays are JSON-stringified.

#### `GET /data-management/export/:id/download`

Retrieve a previous export by operation ID. Currently returns a redirect to use the POST endpoint for fresh export generation.

---

### Reset

#### `POST /data-management/reset/preview`

Dry-run preview of a tenant reset. Returns record counts that would be deleted.

**Request:**
```json
{
  "dropzoneId": 1,
  "preserveMode": "USERS_AND_SETTINGS"
}
```

**Preserve modes:**

| Mode | Deletes | Preserves |
|---|---|---|
| `SETTINGS_ONLY` | Loads, slots, gear, incidents, notifications, boogies, aircraft | Users, roles, settings, branches |
| `USERS_AND_SETTINGS` | Loads, slots, gear, incidents, notifications, boogies | Users, roles, aircraft, settings, branches |
| `FULL_DESTRUCTIVE` | Loads, slots, gear, incidents, notifications, boogies, aircraft, user roles | Users (accounts), settings, branches |

Audit logs are **never** deleted in any mode.

**Response:**
```json
{
  "operationType": "TENANT_RESET",
  "recordCounts": {
    "loads": 45,
    "slots": 180,
    "aircraft": 2,
    "gearItems": 30,
    "incidents": 5,
    "notifications": 200,
    "boogies": 3
  },
  "warnings": [
    "Preserve mode: USERS_AND_SETTINGS",
    "Audit logs are NEVER deleted."
  ],
  "estimatedDuration": "10-60 seconds"
}
```

#### `POST /data-management/reset/confirm`

Execute the tenant reset. Requires exact dropzone name match as confirmation.

**Request:**
```json
{
  "dropzoneId": 1,
  "confirmDropzoneName": "SkyReach Aviation Perris",
  "preserveMode": "USERS_AND_SETTINGS"
}
```

**Error:** `400` if `confirmDropzoneName` does not match the dropzone's actual name.

The reset logs an audit event **before** execution (intent log) and creates a `DataOperation` record.

**Response:**
```json
{
  "operationId": 46,
  "status": "COMPLETED",
  "recordsAffected": 463,
  "modulesAffected": ["loads", "slots", "gear", "incidents", "notifications", "boogies"],
  "errors": [],
  "durationMs": 14500
}
```

---

### Operation History

#### `GET /data-management/operations`

Paginated list of all data operations.

**Query parameters:**

| Param | Type | Default | Description |
|---|---|---|---|
| `dropzoneId` | number | - | Filter by dropzone |
| `operationType` | string | - | Filter by type (IMPORT, EXPORT, DEMO_LOAD, DEMO_CLEAR, TENANT_RESET) |
| `limit` | number | 50 | Page size |
| `offset` | number | 0 | Pagination offset |

**Response:**
```json
{
  "items": [
    {
      "id": 46,
      "operationType": "TENANT_RESET",
      "status": "COMPLETED",
      "scenarioKey": null,
      "batchId": null,
      "recordsAffected": 463,
      "modulesAffected": ["loads", "slots", "gear"],
      "createdAt": "2026-04-11T14:30:00.000Z",
      "user": { "firstName": "Admin", "lastName": "User", "email": "admin@dz.com" }
    }
  ],
  "total": 46
}
```

#### `POST /data-management/operations/:id/rollback`

Rollback a previous operation that has a `batchId`. Deletes all users tagged with that batch.

**Preconditions:**
- Operation must exist
- Operation must have a `batchId` (only DEMO_LOAD and IMPORT operations have one)
- Operation must not already be `ROLLED_BACK`

**Response:**
```json
{
  "operationId": 47,
  "status": "COMPLETED",
  "recordsAffected": 85,
  "modulesAffected": ["users", "roles", "profiles", "wallets", "athletes", "slots"],
  "errors": [],
  "durationMs": 9200,
  "rolledBackOperationId": 42
}
```

The original operation's status is updated to `ROLLED_BACK` with a `rolledBackAt` timestamp.

---

## Available Scenario Packs (7)

Each scenario is a self-contained data generator in `prisma/scenarios/`. All use shared types and realistic data pools from `prisma/scenarios/types.ts`.

| Key | Name | Description | Est. Records |
|---|---|---|---|
| `turbine-dz` | High-Volume Turbine DZ | Perris-style DZ with 2 aircraft (Caravan + Twin Otter), 80+ athletes, 15 staff, full tandem/AFF/sport operations, gear fleet, rigs, events, courses, campaigns. Most comprehensive scenario. | ~400 |
| `tandem-dz` | Premium Tandem-Focused DZ | DeLand-style tandem factory. 1 Caravan, 4 TIs, 20 tandem students, 90% tandem revenue. Tests high-revenue tourist operations. | ~120 |
| `mixed-dz` | Mixed Sport + Student DZ | Eloy AZ balanced DZ. PAC 750XL, 40 athletes, full AFF student pipeline alongside sport jumping. | ~200 |
| `boogie-week` | Event / Boogie Week | Empuriabrava international boogie. CASA + Porter, 60 international athletes, 3 events, wingsuit competition. Tests multi-event high-volume ops. | ~300 |
| `training-camp` | Training Camp Week | DeLand AFF training camp. Cessna 182, 12 students, 8 staff, progressive AFF curriculum. Tests learning and small-aircraft manifest. | ~80 |
| `low-connectivity` | Low-Connectivity Regional DZ | Toogoolawah QLD Australia. Cessna 182, 15 athletes, sparse ops. Tests offline-first workflows, AUD currency, Australian timezone. | ~50 |
| `multi-branch` | Multi-Branch Organization | AeroJump International with 2 DZs (DeLand + Eloy). Tests multi-tenant isolation, shared org, separate operations. | ~250 |

### Data Created Per Scenario

Each scenario creates a complete data hierarchy:

1. **Organization** with owner user
2. **Dropzone(s)** with location, ICAO code, timezone, currency
3. **Branches** (default + optional secondary)
4. **Staff** with role assignments (DZ_MANAGER, INSTRUCTOR, PILOT, RIGGER, MANIFEST)
5. **Athletes** with profiles, licenses, wallets, jump counts
6. **Aircraft** with real types, registrations, weight/capacity specs
7. **Loads** with status progression and scheduled times
8. **Slots** linking athletes to loads with jump types and weights
9. **Gear items** (containers, canopies, AADs) with real manufacturer data
10. **Rigs** with full component hierarchy (container, main canopy, reserve, AAD)
11. **Waiver templates** (liability, tandem, minor, media release)
12. **Booking packages** (tandem tiers, AFF courses, fun jump tickets, coach jumps)
13. **Incidents** (equipment, student, operational events with severity levels)
14. **Boogies/Events** with dates, max participants, and status
15. **Job posts** (TI, AFFI, Chief Instructor, Pilot, Rigger, Manifest roles)
16. **Learning courses** with modules and lessons (AFF, canopy, freefly, safety)
17. **Notification campaigns** (welcome series, weather updates, re-engagement)

### Realistic Data Pools

All scenario data uses production-realistic values sourced from `prisma/scenarios/types.ts`:

- **Names:** 80+ international first names, 80+ last names, collision-free generation
- **Container brands:** UPT (Vector 3, Sigma), Sunpath (Javelin), Mirage, Wings, Aerodyne (Icon), Parachute Labs (Racer)
- **Main canopies:** Performance Designs (Sabre 3, Stiletto, Katana, Spectre, Storm, Navigator), NZ Aerosports (Crossfire 3, Safire 3, JFX 2), Icarus, Fluid Wings, Aerodyne
- **Reserve canopies:** PD Reserve, Optimum, Nano, Smart, Raven
- **AADs:** Cypres 2, Vigil 2/Cuatro, Mars M2 with correct service intervals and lifespans
- **Aircraft:** Cessna 208B Grand Caravan, DHC-6 Twin Otter, PAC 750XL, Cessna 182, Pilatus Porter, King Air C90, Skyvan, CASA C-212
- **Locations:** 8 real DZ locations worldwide with ICAO codes, coordinates, timezones, and currencies
- **Tail numbers:** FAA N-number format generator
- **Serial numbers:** Prefixed format generator (CTR-, MC-, RSV-, AAD-)

---

## Import Flow

The import pipeline follows a three-step process:

### Step 1: Parse (CSV only)

```
POST /data-management/import/parse-csv
```

- Accepts raw CSV text with optional `moduleHint`
- Parses header row (handles quoted fields, escaped quotes)
- Auto-types values: integers, floats, booleans, nulls
- Auto-detects module from column headers if no hint provided
- Returns structured `{ module, rows, headers, errors }`

### Step 2: Validate (dry-run)

```
POST /data-management/import/validate
```

- Accepts structured `{ data: { [module]: rows[] } }`
- Checks each row against existing records for conflicts
- Conflict detection by module:
  - `users` -- email uniqueness
  - `athletes` -- user email + existing athlete record
  - `aircraft` -- registration uniqueness per dropzone
  - `gear` -- serial number uniqueness per dropzone
- Returns per-module counts of new records vs conflicts

### Step 3: Commit

```
POST /data-management/import/commit
```

- Executes the import with chosen conflict strategy (SKIP / REPLACE / MERGE)
- Creates a `DataOperation` record with `batchId` for rollback
- Tags all new users with `importBatchId`
- Audit-logged on completion

---

## Export Flow

```
POST /data-management/export
```

1. Creates a `DataOperation` record with `status: RUNNING`
2. Queries each requested module scoped to the dropzone
3. For JSON format: returns raw query results with nested relations
4. For CSV format: flattens nested objects using dot notation, stringifies arrays, wraps strings in quotes
5. Updates operation record with `status: COMPLETED` and record counts
6. Audit-logged

Export includes nested relations where applicable:
- `loads` include `slots` with jump type, weight, and user ID
- `athletes` include user name and email
- `rigs` include container, main canopy, reserve, and AAD components

---

## Reset Flow

### Step 1: Preview

```
POST /data-management/reset/preview
```

- Counts records per module that would be deleted
- Shows warnings based on preserve mode
- No data modification

### Step 2: Confirm

```
POST /data-management/reset/confirm
```

- Validates `confirmDropzoneName` matches actual dropzone name exactly
- Logs audit event **before** execution (intent record)
- Disables FK checks, deletes in dependency order (slots first via load IDs, then parallel deletion of loads/gear/incidents/notifications/boogies)
- Re-enables FK checks
- Updates operation record

**Safety measures:**
- Audit logs are never deleted
- Dropzone name confirmation prevents accidental resets
- Intent audit log captures the action even if execution fails
- FK checks are restored in both success and error paths

---

## Rollback by batchId

Operations that create data (DEMO_LOAD, IMPORT) tag all created `User` records with `importBatchId = batchId`. Rollback works by:

1. Looking up the `DataOperation` record
2. Verifying it has a `batchId` and is not already `ROLLED_BACK`
3. Calling `clearDemoData(batchId)` which deletes all users with that `importBatchId`
4. Setting `SET FOREIGN_KEY_CHECKS = 0` for cascaded cleanup
5. Marking the original operation as `ROLLED_BACK` with timestamp

---

## Audit Trail

All operations are double-logged:

1. **DataOperation table** -- Full operation metadata, timing, record counts, error logs, batch IDs
2. **AuditLog table** -- Via `AuditService.log()` with `entityType: "DataOperation"`, before/after state

Audit events by operation type:

| Operation | Audit action | State captured |
|---|---|---|
| DEMO_LOAD | `DEMO_LOAD` | scenarioKey, batchId, recordsAffected |
| DEMO_CLEAR | `DEMO_CLEAR` | batchId, usersDeleted |
| EXPORT | `DATA_EXPORT` | modules, recordsAffected, format |
| IMPORT | `DATA_IMPORT` | batchId, recordsAffected, conflictStrategy |
| TENANT_RESET | `TENANT_RESET` | preserveMode, dropzoneName (before state) |

---

## UI Pages

### Hub (`/dashboard/admin/data-management`)

Overview dashboard with five quick-action cards linking to sub-pages: Scenarios, Import, Export, Reset/Clear, and Operation History. Displays the 5 most recent operations in a table with status badges (COMPLETED, FAILED, RUNNING, ROLLED_BACK, PENDING).

### Scenarios (`/dashboard/admin/data-management/scenarios`)

Lists all 7 scenario packs with name, description, tags, and estimated record count. Supports preview (dry-run) before loading. Supports single-scenario load and bulk-load of multiple scenarios.

### Import (`/dashboard/admin/data-management/import`)

Three-step flow: upload CSV or paste JSON, validate (dry-run with conflict report), then commit with conflict strategy selection.

### Export (`/dashboard/admin/data-management/export`)

Module selector checkboxes, format toggle (JSON/CSV), dropzone selector. Generates export inline in the response.

### Reset (`/dashboard/admin/data-management/reset`)

Two-phase flow: preview (shows record counts per module), then confirm with dropzone name typed as confirmation. Preserve mode selector with clear explanations of what each mode deletes vs preserves.

### History (`/dashboard/admin/data-management/history`)

Paginated table of all operations with filters by type and dropzone. Shows operation type, scenario key, record count, status badge, user, and timestamp. Rollback button available for operations with batch IDs.

---

## Security Considerations

- All endpoints require JWT authentication
- Role-based access enforced at route level via `authorize()` middleware
- Destructive operations (load, clear, import commit, reset, rollback) restricted to `PLATFORM_ADMIN` and `DZ_OWNER`
- Reset requires exact dropzone name match as confirmation gate
- FK checks are disabled only during batch deletion and always restored in finally/catch blocks
- Default password for demo/imported users (`demo2026`) is scrypt-hashed, never stored in plaintext
- Audit logs are immutable and never deleted by any operation
