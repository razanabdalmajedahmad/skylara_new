import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-800 rounded-lg shadow-lg p-8">
        <div className="mb-5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-900/20">
          <div className="font-semibold text-amber-900 dark:text-amber-200">
            DRAFT — requires legal counsel review
          </div>
          <p className="mt-1 text-amber-800 dark:text-amber-300">
            This page is a placeholder. The final Privacy Policy must be drafted and reviewed by
            licensed counsel, and must reflect the actual data-processing activities and
            subprocessors in use at the time of publication.
          </p>
        </div>

        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">Privacy Policy</h1>

        <p className="text-gray-600 dark:text-gray-400 mb-4">
          SkyLara processes personal data to operate the platform — account identity, logbook
          entries, gear records, bookings, manifest activity, device information, and
          communications — so that users and dropzones can keep records and run workflows.
        </p>

        <p className="text-gray-600 dark:text-gray-400 mb-4">
          Each dropzone is responsible for the personal data it authors and manages through the
          platform. SkyLara acts as a processor for that data. Region-specific rights and
          processes (including GDPR / UK DPA / US state laws) are described in the supplements
          at{' '}
          <Link href="/legal" className="text-blue-600 dark:text-blue-400 hover:underline">
            /legal
          </Link>
          .
        </p>

        <p className="text-gray-600 dark:text-gray-400 mb-6">
          A self-service export of your own platform data is available from your account
          settings. The export endpoint and regional supplements remain scaffolded until counsel
          confirms the final copy and scope.
        </p>

        <Link href="/register" className="text-blue-600 dark:text-blue-400 hover:underline font-semibold">
          &larr; Back to Registration
        </Link>
      </div>
    </div>
  );
}
