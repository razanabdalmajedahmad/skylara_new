/**
 * Fix-it-now link map — maps every manifest-eligibility reason code to the
 * exact route and label that resolves it. Used by EligibilityChip, the banner,
 * and the readiness page so every warning has one click to the right place.
 *
 * Keep this list in sync with the `EligibilityReason.code` literal union in
 * apps/api/src/services/manifestEligibilityService.ts.
 */

import type { EligibilityReason } from '@/lib/api/equipment';

export interface FixAction {
  href: string;
  label: string;
  /** Short, 3-5 word description of what the fix does. */
  description: string;
}

export function fixActionForReason(reason: EligibilityReason): FixAction {
  switch (reason.code) {
    case 'no_primary_setup':
      return {
        href: '/dashboard/my-gear/setups/new',
        label: 'Build a setup',
        description: 'Create your primary rig setup',
      };
    case 'setup_incomplete':
      return {
        href: '/dashboard/my-gear/setups',
        label: 'Fill the slot',
        description: 'Add the missing rig / main / reserve / AAD',
      };
    case 'setup_not_approved':
      return {
        href: '/dashboard/my-gear',
        label: 'Submit for approval',
        description: 'Some gear is still pending — submit or resubmit',
      };
    case 'gear_grounded':
      return reason.gearItemId
        ? {
            href: `/dashboard/my-gear/${reason.gearItemId}`,
            label: 'Open gear',
            description: 'Resolve the grounding cause',
          }
        : {
            href: '/dashboard/my-gear',
            label: 'Review gear',
            description: 'Find the grounded item in your list',
          };
    case 'gear_retired':
      return {
        href: '/dashboard/my-gear/setups',
        label: 'Replace in setup',
        description: 'Swap the retired item for an active one',
      };
    case 'gear_end_of_life':
      return reason.gearItemId
        ? {
            href: `/dashboard/my-gear/${reason.gearItemId}`,
            label: 'Replace unit',
            description: 'This item has passed end-of-life',
          }
        : {
            href: '/dashboard/my-gear',
            label: 'Find item',
            description: 'Locate the end-of-life item',
          };
    case 'gear_missing':
      return reason.slot
        ? {
            href: '/dashboard/my-gear/setups',
            label: `Assign ${reason.slot}`,
            description: 'Pick equipment for this slot',
          }
        : {
            href: '/dashboard/my-gear',
            label: 'Add equipment',
            description: 'Register the missing gear',
          };
    default:
      return {
        href: '/dashboard/my-gear',
        label: 'Open gear',
        description: 'Review your equipment',
      };
  }
}
