# QA Checklist Per Screen

## Global Rules for Every Skylara Mobile Screen

### Visual QA
- Layout matches the exported design intent
- Spacing and alignment are consistent
- Typography hierarchy is correct
- Shared buttons, inputs, cards, chips, and sheets are used
- Safe area padding is correct
- No clipped text, overlap, or broken responsive behavior
- Skeleton or loading placeholders do not shift layout badly

### Functional QA
- All primary and secondary CTAs work
- Back navigation works
- Deep-link or entry-state behavior is valid
- Disabled state logic is correct
- Loading state is visible during async actions
- Success state is visible where relevant
- Error state is visible where relevant
- Validation messages are clear
- Returning to the screen preserves expected state

### Data QA
- Screen fields map to typed models
- Enum values come from central constants
- No production-critical values are hardcoded inside screen files
- Existing API contracts are respected or adapted safely
- Analytics fires on screen view and primary CTA

### Migration QA
- Legacy page/route still exists
- New page does not break old flow
- Feature flag or safe route migration exists where needed
- Rollback is possible
- Cleanup is not merged before parity is validated

---

## Section QA

# Signup & Login

## Common
- Session continuity works correctly
- Keyboard handling is safe on mobile
- Password inputs behave correctly
- Validation errors are inline and readable
- Network failures are handled cleanly

## Entry / Landing
- Brand area loads correctly
- Create account and sign-in routes work
- Any hero images or trust blocks render without layout jump

## Sign In
- Email validation works
- Password validation works
- Forgot password action works
- Social sign-in buttons work or degrade safely
- Wrong-credentials response is clear

## Sign Up
- Required field validation works
- Password strength/match logic works
- Duplicate email case is handled
- Successful sign-up routes to onboarding correctly

## Reset / Recovery
- Recovery request submits once
- Confirmation state is visible
- Unknown-email behavior is defined safely
- Return-to-sign-in flow works

---

# Onboarding

## Common
- Progress state is preserved across steps
- Back action preserves prior entries
- Continue action routes to correct next step
- Role-based branching is correct
- Skipped steps are tracked correctly if allowed
- Final onboarding completion state is persisted

## Identity Steps
- Profile fields prefill when data already exists
- Required identity data validates correctly
- Privacy or consent messaging is visible if needed

## Role Selection
- Only allowed role count can be selected
- Selected role state is visually clear
- Next step matches chosen role

## Preferences / Interests
- Chips/cards select and deselect correctly
- Dropdowns and selectors persist values
- Continue button logic reflects validity

## Verification / Finalization
- Required uploads or links are enforced
- Completion summary is accurate
- Final success state is explicit

---

# Home Screen

## Common
- Quick actions route correctly
- Summary cards render with partial or empty data
- Lists and carousels scroll correctly
- Pull-to-refresh or refresh actions work if present
- Empty states are meaningful
- Notification badges and entry points are accurate

## Feed / Dashboard blocks
- Cards open correct destinations
- Ordering logic matches expected priority
- Loading state does not cause major layout shift

---

# Drop Zone

## List / Discovery
- Search works
- Filters work
- Map/list mode works if present
- Card tap opens correct detail screen
- Empty results state is handled

## Detail
- Metadata renders correctly
- Pricing, availability, capacity, and rules display correctly
- Primary booking/register CTA works
- Back navigation returns to source context

## Booking / Forms
- Multi-step forms preserve state
- Validation works across steps
- Date/time selection is accurate
- Confirmation screen reflects selected options

---

# Events

## Discovery
- Event cards render correct organizer, date, location, type, and status
- Search and filters work together
- Empty states and expired-event states are handled

## Details
- Registration state is accurate
- Capacity and waitlist handling is correct
- Event metadata and schedule are consistent
- CTA behavior matches event state

## Event Creation / Editing
- Step-based flow preserves state
- Required fields are enforced
- Draft/save behavior works if supported
- Final review reflects entered data
- Success state appears after creation/update

---

# Experts

## Discovery
- Expert cards render availability, specialty, and pricing correctly
- Search/filter logic is correct
- Empty results state exists

## Detail / Booking
- Profile data renders safely
- Slot selection works
- Booking CTA preserves selected expert and slot
- Confirmation and failure states are clear

---

# Jobs

## List
- Job cards show correct title, employer, location, and status
- Filters and search work together
- Saved/applied state is visible if supported

## Detail
- Detail content scrolls correctly
- Apply CTA works
- Back returns to correct context

## Apply Flow
- Required fields validate correctly
- Resume/document upload works if present
- Success and failure states are distinct
- Duplicate application behavior is defined

---

# Log Jump

## Log Entry
- Form fields accept expected values
- Date, aircraft, dropzone, and jump metadata map correctly
- Validation covers required fields
- Save action persists correctly

## History / Records
- Existing logged jumps render correctly
- Detail view opens correctly
- Edits do not corrupt previous data
- Sync between log and profile/history surfaces is correct

---

# My Gear

## Inventory
- Gear items list correctly
- Add/edit gear flow works
- Serial/model/expiry or service fields validate properly
- Empty inventory state is meaningful

## Detail / Edit
- Existing values load correctly
- Save updates correct record
- Maintenance-related states are visible if supported

---

# Shop

## Discovery
- Product list renders correctly
- Search/filter/sort works
- Product cards open correct detail screens

## Product Detail
- Variant or quantity selection works
- Price updates correctly
- Add-to-cart or buy action works

## Cart / Checkout
- Totals update correctly
- Quantity edits work
- Remove item action works
- Checkout failure and success states are handled

---

# User Profile

## Overview
- Profile summary renders safely even with partial data
- Stats and verification badges are accurate
- Edit actions route correctly

## Edit Profile
- Field validation works
- Save preserves existing data safely
- Cancel/back does not accidentally discard confirmed data unless intended

## Verification / Documents
- Upload flows work
- Document status is visible
- Expired/pending/approved states are distinguishable

## Preferences / Settings
- Toggles persist
- Sensitive actions have confirmation where needed
- State syncs correctly with backend or local storage

---

# Weather

## Weather Overview
- Current conditions render correctly
- Forecast blocks render correctly
- Timestamps and units are clear
- Fallback or stale-data state is visible
- Refresh or reload works
- Warnings/alerts are visually distinct
