const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// The MCP route tests run the real Clerk and MCP SDK code, which ships as ESM only.
const esmPackages = ['@clerk/mcp-tools', 'mcp-handler', '@modelcontextprotocol', 'jose']

// Every test starts at this moment, so no result depends on the day it runs.
// `npm run test:dates` moves it to awkward dates and timezones.
const now = Date.parse(process.env.TEST_NOW ?? '2026-06-15T16:00:00Z')

// The file name picks the level: *.test.ts runs without a DOM, *.test.tsx gets jsdom.
// A file that needs the other environment says so with an @jest-environment docblock.
const levels = [
  { displayName: 'unit', testEnvironment: 'node', testMatch: ['**/*.test.ts'] },
  { displayName: 'component', testEnvironment: 'jest-environment-jsdom', testMatch: ['**/*.test.tsx'] },
]

async function createProject(level) {
  const config = await createJestConfig({
    ...level,
    roots: ['<rootDir>/src'],
    setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
    fakeTimers: { now },
    moduleNameMapper: {
      '^@/(.*)$': '<rootDir>/src/$1',
    },
  })()
  config.transformIgnorePatterns = config.transformIgnorePatterns.map((pattern) =>
    pattern.replace('/node_modules/(?!.pnpm)(?!(', `/node_modules/(?!.pnpm)(?!(${esmPackages.join('|')}|`)
  )
  return config
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = async () => ({
  projects: await Promise.all(levels.map(createProject)),
  // Only `npm run test:coverage` collects coverage.
  collectCoverageFrom: [
    'src/**/*.{js,jsx,ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.test.{ts,tsx}',
    '!src/**/_*.{js,jsx,ts,tsx}',
    '!src/**/*.stories.{js,jsx,ts,tsx}',
    '!src/generated/prisma/**',
  ],
})
