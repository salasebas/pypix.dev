import { CLICKPY_API } from '#shared/utils/constants'

const LISTED_VERSIONS = 20
const UNRANKED = 1_000_000

const VERSION_DOWNLOADS_QUERY = `
WITH daily AS (
  SELECT date, version, sum(count) AS downloads
  FROM pypi.pypi_downloads_per_day_by_version_by_installer_by_type
  WHERE project = {project:String}
    AND date >= today() - 180 AND date < today()
    AND installer NOT IN ('', 'bandersnatch', 'z3c.pypimirror', 'Artifactory', 'devpi')
  GROUP BY date, version
), listed AS (
  SELECT version FROM daily GROUP BY version
  ORDER BY least(
    if(sumIf(downloads, date >= today() - 7) = 0, ${UNRANKED}, row_number() OVER (ORDER BY sumIf(downloads, date >= today() - 7) DESC, version)),
    if(sumIf(downloads, date >= today() - 30) = 0, ${UNRANKED}, row_number() OVER (ORDER BY sumIf(downloads, date >= today() - 30) DESC, version)),
    if(sumIf(downloads, date >= today() - 90) = 0, ${UNRANKED}, row_number() OVER (ORDER BY sumIf(downloads, date >= today() - 90) DESC, version)),
    row_number() OVER (ORDER BY sum(downloads) DESC, version)
  ), version
  LIMIT ${LISTED_VERSIONS}
)
SELECT
  date,
  if(version IN (SELECT version FROM listed), version, 'other') AS category,
  sum(downloads) AS downloads
FROM daily
GROUP BY date, category
ORDER BY date, category
FORMAT JSON`

export function requestVersionDownloads(project: string, init: RequestInit) {
  const params = new URLSearchParams({
    user: 'demo',
    param_project: project,
    read_overflow_mode: 'throw',
    wait_end_of_query: '1',
    output_format_json_quote_64bit_integers: '0',
  })
  return fetch(`${CLICKPY_API}/?${params}`, {
    ...init,
    method: 'POST',
    body: VERSION_DOWNLOADS_QUERY,
  })
}
