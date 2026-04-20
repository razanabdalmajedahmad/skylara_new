import { RegionalDraftShell } from '@/components/legal/RegionalDraftShell';

export default function UsLegalPage() {
  return (
    <RegionalDraftShell
      region="United States"
      summary="SkyLara's supplement for users whose personal data is processed in the United States. State-level privacy regimes (CCPA / CPRA, VCDPA, CPA, and others) impose overlapping obligations; this page is a template — real text belongs to counsel."
      sections={[
        {
          heading: 'California (CCPA / CPRA)',
          body:
            'PLACEHOLDER — right to know, right to delete, right to correct, right to opt out of sale/sharing, right to limit use of sensitive personal information. Must be written by counsel.',
        },
        {
          heading: 'Virginia, Colorado, Connecticut, Utah, and other state laws',
          body:
            'PLACEHOLDER — enumerate state-specific requirements. The list of applicable states grows; counsel should keep this section up to date.',
        },
        {
          heading: 'Children\u2019s data (COPPA)',
          body:
            'PLACEHOLDER — SkyLara is not directed at children under 13 and does not knowingly collect their data. Confirm wording with counsel.',
        },
        {
          heading: 'Notice of rights and requests',
          body:
            'PLACEHOLDER — describe how users submit requests, how SkyLara verifies identity, and the response timeline.',
        },
      ]}
    />
  );
}
