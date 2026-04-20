import Link from 'next/link';

/**
 * Shared layout for regional legal supplement pages. Every page using this
 * component MUST be reviewed by counsel before the DRAFT banner is removed.
 * The sections below are placeholders — fill in real text before ship.
 */

export interface RegionalSection {
  heading: string;
  body: string;
}

interface Props {
  region: string;
  summary: string;
  sections: RegionalSection[];
}

export function RegionalDraftShell({ region, summary, sections }: Props) {
  return (
    <div className="mx-auto max-w-3xl p-6 sm:p-10">
      <div className="mb-6 text-xs text-gray-500 dark:text-gray-400">
        <Link href="/legal" className="hover:underline">
          Legal &amp; regional
        </Link>{' '}
        / {region}
      </div>
      <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-900/20">
        <div className="font-semibold text-amber-900 dark:text-amber-200">DRAFT — requires legal counsel</div>
        <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
          This page is a scaffold. Every section below is a placeholder for jurisdiction-specific
          text that must be reviewed and written by licensed counsel familiar with the region&apos;s
          privacy and liability regimes. Do not rely on it as legal advice.
        </p>
      </div>
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{region}</h1>
      <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">{summary}</p>

      <div className="mt-8 space-y-8">
        {sections.map((s) => (
          <section key={s.heading}>
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">{s.heading}</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-gray-700 dark:text-gray-300">
              {s.body}
            </p>
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-gray-200 pt-4 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
        Each dropzone is responsible for its own operational policies. This page covers only
        SkyLara platform obligations for the {region} region.
      </div>
    </div>
  );
}
