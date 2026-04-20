import { RegionalDraftShell } from '@/components/legal/RegionalDraftShell';

export default function UkLegalPage() {
  return (
    <RegionalDraftShell
      region="United Kingdom"
      summary="SkyLara's supplement for users whose personal data is processed in the United Kingdom under the UK Data Protection Act 2018 and UK GDPR."
      sections={[
        {
          heading: 'Legal basis & scope',
          body:
            'PLACEHOLDER — describe the lawful bases under UK GDPR and any differences from the EU GDPR. Must be written by counsel.',
        },
        {
          heading: 'Data subject rights',
          body:
            'PLACEHOLDER — access, rectification, erasure, restriction, portability, objection, automated decision-making safeguards.',
        },
        {
          heading: 'International transfers',
          body:
            'PLACEHOLDER — describe IDTA / UK addendum to SCCs where applicable. Must be written by counsel.',
        },
        {
          heading: 'Complaints',
          body:
            'PLACEHOLDER — tell users they may lodge a complaint with the Information Commissioner\u2019s Office (ICO).',
        },
      ]}
    />
  );
}
