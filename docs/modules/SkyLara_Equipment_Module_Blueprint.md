# SkyLara Equipment Module Blueprint

## What this package includes
- **SkyLara_Equipment_Module_Kit.xlsx** — starter catalog + import/export workbook
- Dynamic catalog structure for **Rigs**, **Main Canopies**, **Reserve Canopies**, and **AADs**
- Manager-editable dashboard flow for catalog, approvals, and maintenance rules
- Import/export templates for user equipment and full gear setups

## Recommended schema
Use these tables:
1. `equipment_brands`
2. `equipment_models`
3. `equipment_model_specs`
4. `equipment_maintenance_rules`
5. `user_equipment`
6. `user_rig_details`
7. `user_canopy_details`
8. `user_aad_details`
9. `user_gear_setups`
10. `equipment_approval_requests`
11. `equipment_approval_logs`

## Best dashboard pages
- Equipment Catalog > Brands
- Equipment Catalog > Models
- Equipment Catalog > Maintenance Rules
- User Equipment Admin
- Equipment Approval Queue
- Gear Setups

## Dynamic dropdown logic
In the app:
- Choose **Category**
- Brand dropdown filters by `category`
- Model dropdown filters by `brand + category`

In the workbook:
- `User_Equipment_Import` includes dependent dropdowns for Category → Brand → Model using hidden catalog lists.

## Required user fields by type
### Main canopy
- Brand
- Model
- Serial Number
- DOM
- Status
- Canopy Size (sqft)

### Reserve canopy
- Brand
- Model
- Serial Number
- DOM
- Status
- Canopy Size (sqft)

### AAD
- Brand
- Model
- Serial Number
- DOM
- Date of Purchase
- Optional Last Service Date

### Rig
- Brand
- Model
- Serial Number
- DOM
- Status

## AAD maintenance logic
Store manufacturer rules in `equipment_maintenance_rules`.

Examples included in workbook:
- Airtec / CYPRES maintenance examples
- Vigil no-scheduled-maintenance + life expectancy example
- Placeholder rows for MarS and Aviacom pending exact manufacturer confirmation

App logic should:
- read DOM
- read last service date if present
- read rules for brand/model
- calculate next service due
- calculate warning window
- calculate end of life
- set maintenance/warning status automatically

## Approval workflow
Users/staff can register gear.
Managers / owners / chief riggers can:
- approve
- reject
- request update
- audit changes

Suggested statuses:
- `PENDING`
- `APPROVED`
- `REJECTED`
- `NEEDS_UPDATE`
- `EXPIRED`

## Import / export
The workbook includes templates for:
- user equipment import
- user equipment export sample
- gear setup import
- approval queue template

## Important note
This workbook is a **strong starter master-data kit**, not a guaranteed exhaustive worldwide catalog of every model ever produced.
It is designed for SkyLara to:
- ship quickly
- stay dynamic
- let DZ managers edit the catalog from the dashboard
- support later manifest validation

## Seed/reference notes
The workbook uses:
- your provided screenshots for many brand/model seeds
- selected official manufacturer references for:
  - Performance Designs mains
  - UPT rig families
  - Sun Path Javelin Odyssey
  - Mirage G4 series
  - Aerodyne Icon / Icon V
  - CYPRES maintenance patterns
  - Vigil lifecycle / no-scheduled-maintenance positioning
