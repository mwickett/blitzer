// Jest as Stryker runs it: only the unit tests, in Stryker's own copy of the
// node environment. See "Mutation testing" in docs/testing.md.
const { createRequire } = require('module')
const createConfig = require('./jest.config.js')

module.exports = async () => {
  const { projects } = await createConfig()
  const unit = projects.find((project) => project.displayName.name === 'unit' || project.displayName === 'unit')
  return {
    ...unit,
    // Stryker comes from npx, so look for its environment next to the running worker.
    testEnvironment: createRequire(process.argv[1]).resolve('@stryker-mutator/jest-runner/jest-env/node'),
    // This one needs a real DOM.
    testPathIgnorePatterns: [...unit.testPathIgnorePatterns, 'PostHogProvider.sdk.test.ts'],
  }
}
