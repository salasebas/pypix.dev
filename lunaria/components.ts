import { BaseStyles, CustomStyles } from './styles.ts'
import type { I18nStatus } from '../shared/types/i18n-status.ts'

export function html(
  strings: TemplateStringsArray,
  ...values: ((string | number) | (string | number)[])[]
) {
  const treatedValues = values.map(value => (Array.isArray(value) ? value.join('') : value))

  return String.raw({ raw: strings }, ...treatedValues)
}

export const Page = (status: I18nStatus): string => {
  return html`
    <!doctype html>
    <html dir="ltr" lang="en">
      <head>
        ${Meta} ${BaseStyles} ${CustomStyles}
      </head>
      <body>
        ${Body(status)}
      </body>
    </html>
  `
}

const Meta = html`
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1" />
  <title>npmx - Translation Status</title>
  <meta
    name="description"
    content="Translation progress tracker for the npmx site. See how much has been translated in your language and get involved!"
  />
  <meta property="last-build" content="${new Date(Date.now()).toString()}" />
  <link rel="canonical" href="https://i18n.npmx.dev/" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&family=Geist:wght@100..900&display=swap"
    rel="stylesheet"
  />
  <meta property="og:title" content="npmx - Translation Status" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://i18n.npmx.dev/" />
  <meta
    property="og:description"
    content="Translation progress tracker for the npmx site. See how much has been translated in your language and get involved!"
  />
  <link rel="icon" href="https://npmx.dev/favicon.ico" type="image/x-icon" />
  <link rel="icon" href="https://npmx.dev/favicon.svg" type="image/svg+xml" />
`

const Body = (status: I18nStatus): string => {
  return html`
    <main>
      <div class="limit-to-viewport">
        <h1>npmx Translation Status</h1>
        ${TitleParagraph} ${StatusByLocale(status)}
      </div>
    </main>
  `
}

const StatusByLocale = (status: I18nStatus): string => {
  return html`
    <h2 id="by-locale">
      <a href="#by-locale">Translation progress by locale</a>
    </h2>
    ${status.locales.map(LocaleDetails)}
  `
}

const LocaleDetails = (localeStatus: I18nStatus['locales'][number]): string => {
  const {
    lang,
    label,
    missingKeys,
    percentComplete,
    totalKeys,
    completedKeys,
    githubEditUrl,
    githubHistoryUrl,
  } = localeStatus

  return html`
    <details class="progress-details">
      <summary>
        <strong>${label} <span class="lang-code">${lang}</span></strong>
        <hr />
        <div class="progress-summary">
          <span>
            ${missingKeys.length ? `${missingKeys.length.toString()} missing keys` : '✔'}
          </span>
          <span>${completedKeys} / ${totalKeys}</span>
        </div>
        ${ProgressBar(percentComplete)}
      </summary>
      <br />
      ${ContentDetailsLinks(
        { text: `i18n/locales/${lang}.json`, url: githubEditUrl },
        githubHistoryUrl,
      )}
      <br />
      <br />
      ${
        missingKeys.length > 0
          ? html`${MissingKeysList(missingKeys)}`
          : html` <p>This translation is complete, amazing job! 🎉</p> `
      }
    </details>
  `
}

const MissingKeysList = (missingKeys: string[]): string => {
  return html`<details>
    <summary>Show missing keys</summary>
    <ul>
      ${missingKeys.map(key => html`<li>${key}</li>`)}
    </ul>
  </details>`
}

const ContentDetailsLinks = (
  githubEditLink: { text: string; url: string },
  githubHistoryUrl: string,
): string => {
  return html`
    ${Link(githubEditLink.url, githubEditLink.text)} |
    ${Link(githubHistoryUrl, 'source change history')}
  `
}

const ProgressBar = (percentComplete: number): string => {
  let barClass = 'completed'

  if (percentComplete > 99) {
    barClass = 'completed' // dark-green
  } else if (percentComplete > 90) {
    barClass = 'very-good' // green
  } else if (percentComplete > 75) {
    barClass = 'good' // orange
  } else if (percentComplete > 50) {
    barClass = 'help-needed' // red
  } else {
    barClass = 'basic' // dark-red
  }

  return html`
    <div class="progress-bar-wrapper" aria-hidden="true">
      <div class="progress-bar ${barClass}" style="width:${percentComplete}%;"></div>
    </div>
  `
}

const Link = (href: string, text: string): string => {
  return html`<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`
}

const TitleParagraph = html`
  <p>
    If you're interested in helping us translate
    <a href="https://npmx.dev/">npmx.dev</a> into one of the languages listed below, you've come to
    the right place! This auto-updating page always lists all the content that could use your help
    right now.
  </p>
  <p>
    Before starting, please read our
    <a href="https://github.com/npmx-dev/npmx.dev/blob/main/CONTRIBUTING.md#localization-i18n"
      >localization (i18n) guide</a
    >
    to learn about our translation process and how you can get involved.
  </p>
`
