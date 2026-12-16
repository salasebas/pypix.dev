import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Page } from './components.ts'
import { countryLocaleVariants, currentLocales } from '../config/i18n.ts'
import type { I18nStatus } from '../shared/types/i18n-status.ts'

function dictionaryKeys(file: string) {
  const keys = new Set<string>()
  function collect(value: unknown, path: string) {
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) collect(child, path + '.' + key)
    } else {
      keys.add(path)
    }
  }
  const messages = JSON.parse(readFileSync('i18n/locales/' + file, 'utf8'))
  for (const [key, value] of Object.entries(messages)) {
    if (key !== '$schema' && key !== 'vacations') collect(value, key)
  }
  return keys
}

const source = [...dictionaryKeys('en.json')]
const totalKeys = source.length
const repo = 'https://github.com/salasebas/pypix.dev'
const status: I18nStatus = {
  generatedAt: new Date().toISOString(),
  sourceLocale: { lang: 'en', label: 'English', totalKeys },
  locales: currentLocales.map(locale => {
    const files = (locale.files ?? [locale.file]).map(file => {
      if (typeof file !== 'string')
        throw new Error('Expected a dictionary filename for ' + locale.code)
      return file
    })
    const dictionaries = files.map(dictionaryKeys)
    const missingKeys = source.filter(key => !dictionaries.some(keys => keys.has(key)))
    const completedKeys = totalKeys - missingKeys.length
    const base = Object.entries(countryLocaleVariants).find(([, variants]) =>
      variants.some(v => v.code === locale.code && v.country),
    )
    const file = base ? base[0] + '.json' : files.at(-1)
    return {
      lang: locale.code,
      label: locale.name ?? locale.code,
      dir: locale.dir ?? 'ltr',
      totalKeys,
      completedKeys,
      missingKeys,
      percentComplete: Math.round((completedKeys / totalKeys) * 100),
      githubEditUrl: repo + '/blob/main/i18n/locales/' + file,
      githubHistoryUrl: repo + '/commits/main/i18n/locales/' + file,
    }
  }),
}

mkdirSync('dist/lunaria', { recursive: true })
writeFileSync('dist/lunaria/index.html', Page(status))
writeFileSync('dist/lunaria/status.json', JSON.stringify(status, null, 2))
