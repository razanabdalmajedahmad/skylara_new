# SkyLara Demo Data Scenarios

**Version**: 1.0
**Date**: 2026-04-14

---

## Overview

SkyLara ships with 7 pre-built demo scenarios covering the full range of real-world dropzone operations. Each scenario creates a complete, realistic environment with users, aircraft, loads, gear, bookings, waivers, and operational data.

All scenarios use password: `skylara2026`
All scenarios use email domain: `@skylara.dev`

**Verified demo accounts (2026-04-14):** admin, manifest, safety, rigger, pilot1, tandem1, athlete1, coach1, front — all `@skylara.dev`

---

## Scenario Inventory

### 1. Turbine DZ — `turbine-dz.ts`
**"Busy Saturday at a high-volume turbine dropzone"**

| Dimension | Value |
|-----------|-------|
| DZ Name | SkyReach Aviation |
| Location | Mid-size US dropzone |
| Staff | 15 (DZ manager, manifest, 4 TIs, 3 pilots, rigger, safety officer, coaches) |
| Athletes | 80 (mix of D/C/B/A licenses + AFF students) |
| Aircraft | 2 (Grand Caravan 208B + Twin Otter DHC-6) |
| Loads | 12 (all statuses: FILLING through LANDED) |
| Rigs | 30 |
| Best for demoing | Full manifest flow, multi-aircraft scheduling, high-throughput ops |

### 2. Tandem DZ — `tandem-dz.ts`
**"Single-aircraft tandem factory optimized for tourist volume"**

| Dimension | Value |
|-----------|-------|
| DZ Name | SkyVenture Florida |
| Location | Florida tourist area |
| Staff | 8 (lean team, multi-role) |
| Athletes | 25 (20 tandem students + 5 fun jumpers) |
| Aircraft | 1 (Grand Caravan) |
| Loads | 8 (tandem-heavy, 6-8 per load) |
| Rigs | 10 |
| Best for demoing | Tandem booking flow, student waivers, high-turnover manifest |

### 3. Training Camp — `training-camp.ts`
**"AFF progression camp with small aircraft"**

| Dimension | Value |
|-----------|-------|
| DZ Name | SkySchool Academy |
| Location | Training-focused facility |
| Staff | 8 (instructors, ground school, safety) |
| Athletes | 20 (12 AFF students, 5 A-license, 3 B-license) |
| Aircraft | 1 (Cessna 182, 4-seat capacity) |
| Loads | Small rotations (3-4 per load) |
| Rigs | 12 |
| Best for demoing | Student progression, conservative safety limits, learning module |

### 4. Boogie Week — `boogie-week.ts`
**"International competition event at a European venue"**

| Dimension | Value |
|-----------|-------|
| DZ Name | SkyCosta Events |
| Location | Empuriabrava, Spain |
| Staff | 12 (multilingual, event-specific roles) |
| Athletes | 60 (25 D-license competitors, 15 C, 10 B, 5 A, 5 walk-ins) |
| Aircraft | 2 (CASA C-212 + Pilatus PC-6) |
| Loads | High-volume event loads |
| Rigs | 20 |
| Best for demoing | Event management, international registrations, multi-discipline competition |

### 5. Multi-Branch — `multi-branch.ts`
**"Enterprise organization with two dropzones"**

| Dimension | Value |
|-----------|-------|
| DZ Name | AeroJump International (East: DeLand FL, West: Eloy AZ) |
| Location | Two US locations |
| Staff | 14 (split across branches) |
| Athletes | 51 (separate per location) |
| Aircraft | 2 (1 Caravan per DZ) |
| Loads | 10 (6 East + 4 West) |
| Rigs | 20 (12 East + 8 West) |
| Best for demoing | Multi-tenant isolation, cross-DZ reporting, org-level admin |

### 6. Mixed DZ — `mixed-dz.ts`
**"Balanced sport + student operation"**

| Dimension | Value |
|-----------|-------|
| DZ Name | Desert Skydivers Inc |
| Location | Eloy, Arizona style |
| Staff | 10 (dual-rated instructors) |
| Athletes | 40 (8 each D/C/B/A + 5 AFF + 3 tandem) |
| Aircraft | 1 (PAC 750XL) |
| Loads | Mixed sport/training |
| Rigs | 15 |
| Best for demoing | Typical mid-size DZ, mixed discipline, balanced ops |

### 7. Low Connectivity — `low-connectivity.ts`
**"Rural Australian DZ with offline-first requirements"**

| Dimension | Value |
|-----------|-------|
| DZ Name | Outback Air Sports |
| Location | Toogoolawah, Queensland, Australia |
| Staff | 5 (minimal, dual roles) |
| Athletes | 15 (3 each D/C/B/A + 2 tandem students) |
| Aircraft | 1 (Cessna 182, VH- registration) |
| Loads | Small (3-4 per load) |
| Rigs | 8 |
| Best for demoing | Offline-first sync, AUD currency, Australian regs, small-team ops |

---

## How to Load a Scenario

### Default Seed (includes Turbine DZ data)
```bash
npx prisma db seed
```

### Load Specific Scenario
The scenarios are TypeScript modules in `prisma/scenarios/`. The main `seed.ts` orchestrates them.

To switch scenarios, edit the scenario import in `prisma/seed.ts` or use the scenario loader:
```bash
# Reset and seed with specific scenario
npx prisma migrate reset --force
npx prisma db seed
```

---

## Demo Walkthrough Guides

### Walkthrough A: DZ Manager Day (Turbine DZ)
1. Login as `admin@skylara.dev`
2. Dashboard home: see today's loads, weather, active staff, alerts
3. Manifest board: see 12 loads in various statuses
4. Create a new load: select aircraft, set jump type
5. Add slots: assign jumpers, see compliance gate checks
6. Transition load: FILLING > LOCKED > BOARDING > IN_FLIGHT > LANDED
7. Review safety: check incidents, risk assessments
8. Reports: revenue, ops metrics, compliance status
9. Submit an idea: "Add weather SMS alerts for staff"

### Walkthrough B: Fun Jumper Day (any scenario)
1. Login as `athlete1@skylara.dev`
2. Home: see wallet balance, upcoming loads, weather
3. Book a jump: select type, pay from wallet
4. Check gear: view rig status, last inspection
5. Logbook: review jump history
6. Chat: message other jumpers
7. Profile: update emergency contact, licenses

### Walkthrough C: Safety Officer Review
1. Login as `safety@skylara.dev`
2. Dashboard: safety alerts, incident queue
3. Review incident reports
4. Block a flyer (risk assessment)
5. Review gear grounding status
6. Run safety compliance report

### Walkthrough D: Multi-Branch Admin (Multi-Branch scenario)
1. Login as org admin
2. Switch between East and West DZ
3. Compare ops metrics across locations
4. Review cross-DZ staff assignments
5. Run consolidated org report

---

## Shared Data Patterns

All scenarios include:
- **Waivers**: Signed by all athletes, audit trail preserved
- **Gear checks**: Recent inspections for all rigs
- **Wallet balances**: Pre-funded for demo purchases
- **Licenses**: Realistic levels matching jump counts
- **Emergency profiles**: Complete for all athletes
- **Notifications**: Campaign templates and automation rules
- **Onboarding**: Templates with multi-step flows

## Data Realism Notes

- Aircraft types match real-world models with correct passenger capacities and weights
- Canopy brands are real (PD, Icarus, Performance Designs, Aerodyne)
- License levels follow USPA progression (A: 25 jumps, B: 50, C: 200, D: 500+)
- Wind limits follow real operational standards
- Currency conversion uses realistic AED base rates
