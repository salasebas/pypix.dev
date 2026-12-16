import { render } from 'svelte/server'
import Readme from './Readme.svelte'

export function renderPage(html: string, payload: string) {
  return render(Readme, { props: { html, payload } }).body
}
