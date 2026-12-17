import fixture from '../../test/fixtures/pypi/projects/requests.json' with { type: 'json' }

export const text = JSON.stringify(fixture)
fixture.info.description += [
  '',
  '',
  '## Example',
  '',
  '```python',
  'import requests',
  'response = requests.get("https://example.org")',
  'if response.status_code >= 200:',
  '    print(f"{response.status_code}: {response.text}")',
  '```',
  '',
  '<script>alert(1)</script>',
].join('\n')
export const body = JSON.stringify(fixture)
