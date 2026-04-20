# SkyTribe Weather Operational Control Spec

## Goal
Add a true operational weather control layer for DZ staff.

## Core distinction
The system must always distinguish between:
- recommended operational state
- active DZ-selected operational state

## Capabilities
- active landing direction
- pattern note
- manual override
- manual alert issue
- alert resolution
- audit trail
- role-based controls
- optional mobile control for authorized roles

## Roles
Likely roles:
- DZ_MANAGER
- DZ_OWNER
- SAFETY_OFFICER or similar
- OPERATIONS lead
- limited MANIFEST role if configured

## Core workflow
1. system calculates recommendation
2. dashboard shows recommendation
3. authorized role may override
4. override reason is required
5. active state becomes visible to all
6. optional alert may be issued automatically or manually
7. audit record is stored

## Key objects
- activeLandingDirection
- landingDirectionOverride
- weatherAlert
- operationalWeatherState
