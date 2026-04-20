import { RegionalDraftShell } from '@/components/legal/RegionalDraftShell';

export default function InternationalLegalPage() {
  return (
    <RegionalDraftShell
      region="Other international"
      summary="Fallback supplement for regions without a dedicated page. As SkyLara onboards dropzones in new jurisdictions, add region-specific pages and remove this catch-all."
      sections={[
        {
          heading: 'Scope',
          body:
            'PLACEHOLDER — describe how SkyLara handles users in jurisdictions without a dedicated supplement. Typically: rely on the platform Terms and Privacy Policy, honour data subject requests at a baseline equivalent to the EU GDPR, and defer to the dropzone\u2019s local compliance.',
        },
        {
          heading: 'How to request a dedicated supplement',
          body:
            'PLACEHOLDER — contact route for dropzones or regulators who need a region-specific page. Must be written by counsel.',
        },
      ]}
    />
  );
}
