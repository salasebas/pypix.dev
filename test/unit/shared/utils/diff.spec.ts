import { expect, it } from 'vitest'
import { countDiffStats, createDiff } from '#shared/utils/diff'

it('keeps the lines after a removed reStructuredText underline', () => {
  const before = 'Title\n-----\n\nold text\n'
  const after = 'Title\n=====\n\nnew paragraph here\n'
  const hunks = createDiff(before, after, { mergeModifiedLines: false })

  expect(
    hunks.flatMap(hunk =>
      hunk.lines.map(line => [line.type, line.content.map(segment => segment.value).join('')]),
    ),
  ).toEqual([
    ['normal', 'Title'],
    ['delete', '-----'],
    ['insert', '====='],
    ['normal', ''],
    ['delete', 'old text'],
    ['insert', 'new paragraph here'],
  ])
  expect(countDiffStats(hunks)).toEqual({ additions: 2, deletions: 2 })
})
