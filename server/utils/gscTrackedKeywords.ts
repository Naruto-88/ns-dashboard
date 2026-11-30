import { withGoogleRetry } from './googleRetry';

function escapeRe2(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Queries Google Search Console specifically for a client's tracked keywords
 * using chunked `includingRegex` filters so that even low-click keywords ranked
 * beyond the top 500/5000 queries are returned with 100% exact GSC position & metrics.
 */
export async function fetchExactTrackedKeywordRows(
  searchconsole: any,
  siteUrl: string,
  startDate: string,
  endDate: string,
  trackedQueries: string[]
): Promise<any[]> {
  const uniqueQueries = Array.from(
    new Set(
      (trackedQueries || [])
        .map((q) => String(q || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );

  if (uniqueQueries.length === 0) return [];

  // Build regex batches keeping each expression well under GSC's 4096-char RE2 limit
  const batches: string[][] = [];
  let currentBatch: string[] = [];
  let currentLen = 10;

  for (const q of uniqueQueries) {
    const escaped = escapeRe2(q);
    if (currentBatch.length >= 40 || currentLen + escaped.length + 1 > 3000) {
      if (currentBatch.length > 0) batches.push(currentBatch);
      currentBatch = [escaped];
      currentLen = 10 + escaped.length;
    } else {
      currentBatch.push(escaped);
      currentLen += escaped.length + 1;
    }
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  const results = await Promise.all(
    batches.map(async (batch, idx) => {
      const pattern = `(?i)^(?:${batch.join('|')})$`;
      try {
        const res = await withGoogleRetry(
          () =>
            searchconsole.searchanalytics.query({
              siteUrl,
              requestBody: {
                startDate,
                endDate,
                dimensions: ['query'],
                rowLimit: 500,
                dimensionFilterGroups: [
                  {
                    filters: [
                      {
                        dimension: 'query',
                        operator: 'includingRegex',
                        expression: pattern,
                      },
                    ],
                  },
                ],
                dataState: 'all',
              },
            }),
          { label: `GSC Tracked Keywords batch ${idx + 1}` }
        );
        return (res as any)?.data?.rows || [];
      } catch (err: any) {
        console.warn(`[GSC TRACKED KW] Batch ${idx + 1} failed:`, err?.message || err);
        return [];
      }
    })
  );

  return results.flat();
}

/**
 * Merges targeted tracked-keyword rows into base top-query rows without duplicates.
 */
export function mergeGscQueryRows(baseRows: any[], trackedRows: any[]): any[] {
  const seen = new Set<string>();
  const merged: any[] = [];

  for (const row of baseRows || []) {
    const key = String(row?.keys?.[0] || row?.query || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }

  for (const row of trackedRows || []) {
    const key = String(row?.keys?.[0] || row?.query || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
  }

  return merged;
}
