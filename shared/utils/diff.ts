import { structuredPatch, type StructuredPatchHunk } from 'diff'
import type { DiffLine, DiffLineSegment, DiffHunk, DiffSkipBlock } from '#shared/types/compare'

export interface DiffOptions {
  maxDiffDistance: number
  maxChangeRatio: number
  mergeModifiedLines: boolean
  inlineMaxCharEdits: number
}

const defaultOptions: DiffOptions = {
  maxDiffDistance: 30,
  maxChangeRatio: 0.45,
  mergeModifiedLines: true,
  inlineMaxCharEdits: 2,
}

interface RawChange {
  type: 'insert' | 'delete' | 'normal'
  content: string
  lineNumber?: number
  oldLineNumber?: number
  newLineNumber?: number
}

function calculateChangeRatio(a: string, b: string): number {
  const totalChars = a.length + b.length
  if (totalChars === 0) return 1
  let changedChars = 0
  const maxLen = Math.max(a.length, b.length)
  for (let i = 0; i < maxLen; i++) {
    if (a[i] !== b[i]) changedChars++
  }
  changedChars += Math.abs(a.length - b.length)
  return changedChars / totalChars
}

function isSimilarEnough(a: string, b: string, maxChangeRatio: number): boolean {
  if (maxChangeRatio <= 0) return a === b
  if (maxChangeRatio >= 1) return true
  return calculateChangeRatio(a, b) <= maxChangeRatio
}

function buildInlineDiffSegments(
  oldContent: string,
  newContent: string,
  _options: DiffOptions,
): DiffLineSegment[] {
  const oldWords = oldContent.split(/(\s+)/)
  const newWords = newContent.split(/(\s+)/)

  const segments: DiffLineSegment[] = []
  let oi = 0
  let ni = 0

  while (oi < oldWords.length || ni < newWords.length) {
    if (oi >= oldWords.length) {
      segments.push({ value: newWords.slice(ni).join(''), type: 'insert' })
      break
    }
    if (ni >= newWords.length) {
      segments.push({ value: oldWords.slice(oi).join(''), type: 'delete' })
      break
    }

    if (oldWords[oi] === newWords[ni]) {
      const last = segments[segments.length - 1]
      if (last?.type === 'normal') {
        last.value += oldWords[oi]!
      } else {
        segments.push({ value: oldWords[oi]!, type: 'normal' })
      }
      oi++
      ni++
    } else {
      let foundSync = false

      for (let look = 1; look <= 3 && ni + look < newWords.length; look++) {
        if (newWords[ni + look] === oldWords[oi]) {
          segments.push({ value: newWords.slice(ni, ni + look).join(''), type: 'insert' })
          ni += look
          foundSync = true
          break
        }
      }

      if (!foundSync) {
        for (let look = 1; look <= 3 && oi + look < oldWords.length; look++) {
          if (oldWords[oi + look] === newWords[ni]) {
            segments.push({ value: oldWords.slice(oi, oi + look).join(''), type: 'delete' })
            oi += look
            foundSync = true
            break
          }
        }
      }

      if (!foundSync) {
        segments.push({ value: oldWords[oi]!, type: 'delete' })
        segments.push({ value: newWords[ni]!, type: 'insert' })
        oi++
        ni++
      }
    }
  }

  const merged: DiffLineSegment[] = []
  for (const seg of segments) {
    const last = merged[merged.length - 1]
    if (last?.type === seg.type) {
      last.value += seg.value
    } else {
      merged.push({ ...seg })
    }
  }

  return merged
}

function changeToLine(change: RawChange): DiffLine {
  return {
    type: change.type,
    oldLineNumber: change.oldLineNumber,
    newLineNumber: change.newLineNumber,
    lineNumber: change.lineNumber,
    content: [{ value: change.content, type: 'normal' }],
  }
}

function mergeAdjacentLines(changes: RawChange[], options: DiffOptions): DiffLine[] {
  const out: DiffLine[] = []

  for (let i = 0; i < changes.length; i++) {
    const current = changes[i]!
    const next = changes[i + 1]

    if (
      next &&
      current.type === 'delete' &&
      next.type === 'insert' &&
      isSimilarEnough(current.content, next.content, options.maxChangeRatio)
    ) {
      out.push({
        type: 'normal',
        oldLineNumber: current.lineNumber,
        newLineNumber: next.lineNumber,
        content: buildInlineDiffSegments(current.content, next.content, options),
      })
      i++
    } else {
      out.push(changeToLine(current))
    }
  }

  return out
}

function toChanges({ lines, oldStart, newStart }: StructuredPatchHunk): RawChange[] {
  let oldLine = oldStart
  let newLine = newStart
  return lines.flatMap((line): RawChange[] => {
    const content = line.slice(1)
    switch (line[0]) {
      case '+':
        return [{ type: 'insert', content, lineNumber: newLine, newLineNumber: newLine++ }]
      case '-':
        return [{ type: 'delete', content, lineNumber: oldLine, oldLineNumber: oldLine++ }]
      case ' ':
        return [{ type: 'normal', content, oldLineNumber: oldLine++, newLineNumber: newLine++ }]
      default:
        return []
    }
  })
}

export function insertSkipBlocks(hunks: DiffHunk[]): (DiffHunk | DiffSkipBlock)[] {
  const result: (DiffHunk | DiffSkipBlock)[] = []
  let lastHunkLine = 1

  for (const hunk of hunks) {
    const distanceToLastHunk = hunk.oldStart - lastHunkLine

    if (distanceToLastHunk > 0) {
      result.push({
        type: 'skip',
        count: distanceToLastHunk,
        content: `${distanceToLastHunk} lines hidden`,
      })
    }

    lastHunkLine = Math.max(hunk.oldStart + hunk.oldLines, lastHunkLine)
    result.push(hunk)
  }

  return result
}

export function createDiff(
  oldContent: string,
  newContent: string,
  options: Partial<DiffOptions> = {},
): DiffHunk[] {
  const diffOptions = { ...defaultOptions, ...options }
  return structuredPatch('', '', oldContent, newContent, '', '', { context: 3 }).hunks.map(hunk => {
    const { oldStart, oldLines, newStart, newLines } = hunk
    const changes = toChanges(hunk)
    return {
      type: 'hunk',
      oldStart,
      oldLines,
      newStart,
      newLines,
      lines: diffOptions.mergeModifiedLines
        ? mergeAdjacentLines(changes, diffOptions)
        : changes.map(changeToLine),
    }
  })
}

export function countDiffStats(hunks: (DiffHunk | DiffSkipBlock)[]): {
  additions: number
  deletions: number
} {
  let additions = 0
  let deletions = 0

  for (const hunk of hunks) {
    if (hunk.type === 'hunk') {
      for (const line of hunk.lines) {
        if (line.type === 'insert') additions++
        else if (line.type === 'delete') deletions++
        else if (line.type === 'normal') {
          // Merged modified lines have type 'normal' but contain inline
          // insert/delete segments. Count them as both an addition and deletion.
          const hasInlineChanges = line.content.some(
            seg => seg.type === 'insert' || seg.type === 'delete',
          )
          if (hasInlineChanges) {
            additions++
            deletions++
          }
        }
      }
    }
  }

  return { additions, deletions }
}
