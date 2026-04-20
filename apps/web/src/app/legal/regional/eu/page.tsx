import { RegionalDraftShell } from '@/components/legal/RegionalDraftShell';

export default function EuLegalPage() {
  return (
    <RegionalDraftShell
      region="European Union"
      summary="SkyLara's supplement for users whose personal data is processed in the European Economic Area. Addresses GDPR obligations including lawful basis, data subject rights, and international transfers."
      sections={[
        {
          heading: 'Lawful basis for processing',
          body:
            'PLACEHOLDER — describe the specific lawful bases SkyLara relies on for each processing activity (contract, legitimate interests, consent, legal obligation). Must be written by counsel.',
        },
        {
          heading: 'Data subject rights',
          body:
            'PLACEHOLDER — access, rectification, erasure, restriction, portability, objection. Reference the data-export endpoint and the admin GDPR-erase flow. Include contact details for data subject requests.',
        },
        {
          heading: 'International transfers',
          body:
            'PLACEHOLDER — describe any transfers outside the EEA and the safeguards in place (standard contractual clauses, adequacy decisions). Must be written by counsel.',
        },
        {
          heading: 'Data Protection Officer',
          body:
            'PLACEHOLDER — if a DPO is appointed, list contact details. Otherwise, document why a DPO is not required.',
        },
        {
          heading: 'Supervisory authority',
          body:
            'PLACEHOLDER — tell users they may lodge a complaint with their national supervisory authority and link to the EDPB contacts page.',
        },
      ]}
    />
  );
}
