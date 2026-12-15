// File extension to language mapping
const EXTENSION_MAP: Record<string, string> = {
  // JavaScript/TypeScript
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  jsx: 'jsx',
  tsx: 'tsx',

  // Web
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  sass: 'scss',
  less: 'less',
  vue: 'vue',
  svelte: 'svelte',
  astro: 'astro',
  gjs: 'glimmer-js',
  gts: 'glimmer-ts',

  // Data formats
  json: 'json',
  jsonc: 'jsonc',
  json5: 'jsonc',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  svg: 'xml',

  // Shell
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  fish: 'bash',

  // Docs
  md: 'markdown',
  mdx: 'markdown',
  markdown: 'markdown',

  // Other languages
  py: 'python',
  rs: 'rust',
  go: 'go',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  diff: 'diff',
  patch: 'diff',
}

// Special filenames that have specific languages
const FILENAME_MAP: Record<string, string> = {
  '.gitignore': 'bash',
  '.npmignore': 'bash',
  '.editorconfig': 'toml',
  '.prettierrc': 'json',
  '.eslintrc': 'json',
  'tsconfig.json': 'jsonc',
  'jsconfig.json': 'jsonc',
  'package.json': 'json',
  'package-lock.json': 'json',
  'pnpm-lock.yaml': 'yaml',
  'yarn.lock': 'yaml',
  'Makefile': 'bash',
  'Dockerfile': 'bash',
  'LICENSE': 'text',
  'CHANGELOG': 'markdown',
  'CHANGELOG.md': 'markdown',
  'README': 'markdown',
  'README.md': 'markdown',
  'README.markdown': 'markdown',
}

/**
 * Determine the language for syntax highlighting based on file path
 */
export function getLanguageFromPath(filePath: string): string {
  const filename = filePath.split('/').pop() || ''

  // Check for exact filename match first
  if (FILENAME_MAP[filename]) {
    return FILENAME_MAP[filename]
  }

  // Then check extension
  const ext = filename.split('.').pop()?.toLowerCase() || ''
  return EXTENSION_MAP[ext] || 'text'
}
