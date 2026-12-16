import type { NextConfig } from 'next'

const fast = process.env.NEXT_FAST === '1'

export default {
  agentRules: false,
  distDir: fast ? '.next-fast' : '.next',
  turbopack: { root: process.cwd() },
  reactCompiler: fast,
  experimental: {
    agentUpgrade: false,
    serverComponentsHmrCache: false,
    turbopackRustReactCompiler: fast,
  },
} satisfies NextConfig
