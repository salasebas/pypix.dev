# BigQuery evaluation for PyPI downloads

**Decision: no-go for BigQuery. Use ClickPy for downloads by release.** BigQuery does not fit PyPix at zero recurring cost. Ranking every project for December 2026 would scan an estimated 3.27 TiB. The free tier covers 1 TiB per month.

Keep [PyPI Stats](https://pypistats.org/api/) for project totals, Python versions, and operating systems. The **Versions** tab reads [ClickPy](https://github.com/ClickHouse/clickpy), a free public copy of the same data. If [project discovery](https://github.com/salasebas/pypix.dev/issues/8) needs a ranking, start with the monthly [Top PyPI Packages](https://github.com/hugovk/top-pypi-packages) file.

These figures were collected on 2 January 2027. No BigQuery query or dry run was executed because no Google Cloud credentials were available. Scan sizes are estimates.

## Estimated usage

| Query                                        | Estimated scan | Share of 1 TiB per month     |
| -------------------------------------------- | -------------: | ---------------------------- |
| httpx by release, December 2026              |     ≥ 21.7 GiB | At least 2%                  |
| boto3 by release, December 2026              |     ≥ 55.6 GiB | At least 5%                  |
| httpx monthly totals since 2019              |      ≥ 173 GiB | At least 17%                 |
| boto3 monthly totals since 2016              |     ≥ 1.10 TiB | Over the limit               |
| All projects, 15 December 2026               |        127 GiB | 12%                          |
| All projects, five Tuesdays in December 2026 |        614 GiB | 60%                          |
| All projects, December 2026                  |       3.27 TiB | Over, about $14 beyond free  |
| All projects, all of 2026                    |       33.8 TiB | Over, about $205 beyond free |

Costs use the [on-demand price](https://cloud.google.com/bigquery/pricing) of $6.25 per TiB after the first free TiB. December volume rose from 1.82 TiB in 2025 to 3.27 TiB in 2026. A ranking based on a few sampled days fits today, with less margin each year.

The free quota cannot cover arbitrary packages. A scheduled job would have to choose which projects to include. Page requests must not run queries, because each uncached visit would spend quota.

Storage is not the limit. One row per project per day for December takes about 0.82 GiB (28,142,361 rows with a date, a name, and a count). The [free tier](https://cloud.google.com/bigquery/pricing) stores 10 GiB per month. The [sandbox](https://cloud.google.com/bigquery/docs/sandbox) has a lifetime limit of 10 GiB, deletes tables after 60 days, and does not support DML.

Transfer is small. The top 100 projects take about 5 KB as compact JSON, or 51 MB for 10,000 uncached views.

### How the estimates work

BigQuery charges for the [logical size](https://cloud.google.com/bigquery/docs/reference/standard-sql/data-types#data_type_sizes) of each column read. A timestamp takes 8 bytes. A string takes 2 bytes plus its UTF-8 length. The estimate multiplies those sizes by the download counts in the public [ClickPy](https://github.com/ClickHouse/clickpy) copy of the dataset.

Two checks support the estimate:

- Top PyPI Packages [recorded a BigQuery dry run](https://github.com/hugovk/top-pypi-packages/commit/11c4291ff72ee18ab68609f6c129b5adc3dae7e1) of 1.132 TB for 29 days in early 2025. The same method gives 1.127 TB for 29 average days in March 2025.
- ClickPy has 1,013,508,268 httpx downloads for December 2026. PyPI Stats reports 1,020,468,637 with mirrors, which is 0.7% more.

Single-project figures are minimums. They assume that BigQuery reads only the matching rows. Filter on the top-level `project` column, as [PyPI's own query](https://blog.pypi.org/posts/2026-08-31-download-counts/) does, because [clustering](https://cloud.google.com/bigquery/docs/clustered-tables) does not apply to nested fields. We did not verify how much clustering saves. A dry run reports an upper bound, so `maximum_bytes_billed` can reject a query that would fit.

## What the data can answer

| Question                | PyPI Stats             | BigQuery                             |
| ----------------------- | ---------------------- | ------------------------------------ |
| History                 | 180 days               | Years. ClickPy's copy starts in 2016 |
| Downloads by release    | No                     | Yes, `file.version`                  |
| Python version and OS   | Yes, project-wide only | Yes, and by release                  |
| Ranking across projects | No                     | Yes                                  |

These limits affect any comparison:

- Counts before 26 July 2018 are [too low by about a factor of ten](https://packaging.python.org/en/latest/guides/analyzing-pypi-package-downloads/#caveats). Do not join them to later counts.
- PyPI [stopped counting metadata requests](https://blog.pypi.org/posts/2026-08-31-download-counts/) on 24 August 2026. Earlier counts are higher. In PyPI's urllib3 example, about 39% of the earlier records were not distribution files. The download charts show a note when the selected period includes earlier days.
- Downloads include automation and do not measure users. Cached installs are not counted.
- PyPI Stats excludes four mirror clients by name. Its [SQL filter](https://github.com/crflynn/pypistats.org/blob/main/pypistats/tasks/pypi.py) also drops downloads with no installer name. Apply the same filter before comparing sources.
- Some downloads have no Python version or OS. Show them as unknown.
- Group days in UTC.

PyPI publishes the data under [CC BY 4.0](https://docs.pypi.org/api/bigquery/). Credit PyPI and link the license wherever derived figures appear. Say that PyPix filtered or aggregated the data.

## Alternatives

| Option                                                                             | Decision                     | Reason                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [PyPI Stats](https://github.com/crflynn/pypistats.org)                             | Keep                         | It already runs the daily BigQuery job and serves the package charts.                                                                                                                                                           |
| [Top PyPI Packages](https://github.com/hugovk/top-pypi-packages)                   | Use if #8 needs rankings     | It publishes the 15,000 most downloaded projects each month in a 788 KB file. It [left BigQuery](https://github.com/hugovk/top-pypi-packages/pull/51) in June 2025 after repeatedly shortening its window to stay within quota. |
| [ClickPy's public database](https://github.com/ClickHouse/clickpy#public-instance) | Use for downloads by release | It has release counts at no charge. We found no availability commitment, so the package page must work without it.                                                                                                              |
| Scheduled BigQuery export                                                          | Reject                       | It would add credentials and a job to maintain for a sampled version of a file that already exists.                                                                                                                             |

The partial results come from a limit of 1 billion rows read. Three identical queries for December returned 96.7, 99.4, and 104.1 billion downloads. The full count is 178.3 billion. Set `read_overflow_mode = 'throw'` to get an error instead.

### How PyPix uses ClickPy

The server queries ClickPy when a visitor first opens the **Versions** tab. It shares the 24-hour cache, seven-day fallback, and retry rules used for PyPI Stats. Each provider has its own pause after throttling.

The query covers 180 days and lists 20 releases. It picks them from the most downloaded over 7, 30, 90, and 180 days, and groups the rest as **Other versions**. It applies the PyPI Stats installer filter. For httpx, the daily totals matched PyPI Stats exactly from 28 December 2026 to 1 January 2027. Over 180 days they were 0.3% lower.

Confirm the terms of the public instance before you rely on it in production.

### If the ranking is needed

Implement it under #8:

1. Download the Top PyPI Packages file once a month in a scheduled job.
2. Store the top 100 projects, the month, and the source on the server. This file needs no credentials and contains no raw logs.
3. If a download fails or is empty, keep the previous file and show its month.
4. Label the list "Most downloaded in December 2026", with the month of the data. State that downloads include automation.

Confirm the terms for reusing the file first. GitHub detects no license in its repository.

## When to revisit

Reconsider BigQuery if PyPix gets a budget for queries, or if PyPI publishes daily aggregates. History beyond 180 days remains unsupported until then.

## Reproduce the estimates

Run these BigQuery queries as dry runs in a project without billing. Replace the dates as needed.

```sh
bq query --dry_run --use_legacy_sql=false < query.sql
```

Downloads by release for one project:

```sql
SELECT file.version, COUNT(*) AS downloads
FROM `bigquery-public-data.pypi.file_downloads`
WHERE timestamp >= TIMESTAMP '2026-12-01'
  AND timestamp < TIMESTAMP '2027-01-01'
  AND project = 'httpx'
GROUP BY file.version
ORDER BY downloads DESC;
```

Monthly history for one project:

```sql
SELECT TIMESTAMP_TRUNC(timestamp, MONTH) AS month, COUNT(*) AS downloads
FROM `bigquery-public-data.pypi.file_downloads`
WHERE timestamp >= TIMESTAMP '2019-01-01'
  AND timestamp < TIMESTAMP '2027-01-01'
  AND project = 'httpx'
GROUP BY month
ORDER BY month;
```

Ranking across projects:

```sql
SELECT project, COUNT(*) AS downloads
FROM `bigquery-public-data.pypi.file_downloads`
WHERE timestamp >= TIMESTAMP '2026-12-01'
  AND timestamp < TIMESTAMP '2027-01-01'
GROUP BY project
ORDER BY downloads DESC
LIMIT 100;
```

The scan estimates need no account. This command returns downloads and estimated TiB per month for the ranking:

```sh
curl -sS 'https://sql-clickhouse.clickhouse.com/?user=demo' --data-binary "
SELECT month, sum(count) AS downloads,
  sum(count * (8 + 2 + length(project))) / pow(1024, 4) AS tib
FROM pypi.pypi_downloads_per_month
WHERE month >= '2025-01-01' AND month < '2027-01-01'
GROUP BY month ORDER BY month
SETTINGS read_overflow_mode = 'throw'
FORMAT PrettyCompact"
```

For a single day, use the daily table. For the five Tuesdays, replace the filter with `toDayOfWeek(date) = 2 AND date BETWEEN '2026-12-01' AND '2026-12-31'`. This table exceeds the default row limit, so the command removes it:

```sh
curl -sS 'https://sql-clickhouse.clickhouse.com/?user=demo' --data-binary "
SELECT sum(count) AS downloads,
  sum(count * (8 + 2 + length(project))) / pow(1024, 3) AS gib
FROM pypi.pypi_downloads_per_day
WHERE date = '2026-12-15'
SETTINGS max_rows_to_read = 0, read_overflow_mode = 'throw'
FORMAT PrettyCompact"
```

For a project's history, use this command. Start at `2016-01-01` for boto3:

```sh
curl -sS 'https://sql-clickhouse.clickhouse.com/?user=demo' --data-binary "
SELECT sum(count) AS downloads,
  sum(count * (8 + 2 + length(project))) / pow(1024, 3) AS gib
FROM pypi.pypi_downloads_per_month
WHERE project = 'httpx' AND month >= '2019-01-01' AND month < '2027-01-01'
SETTINGS read_overflow_mode = 'throw'
FORMAT PrettyCompact"
```

For a project's downloads by release, run:

```sh
curl -sS 'https://sql-clickhouse.clickhouse.com/?user=demo' --data-binary "
SELECT sum(count) AS downloads,
  sum(count * (8 + 2 + length(project) + 2 + length(version))) / pow(1024, 3) AS gib
FROM pypi.pypi_downloads_per_day_by_version
WHERE project = 'httpx' AND date BETWEEN '2026-12-01' AND '2026-12-31'
SETTINGS read_overflow_mode = 'throw'
FORMAT PrettyCompact"
```
