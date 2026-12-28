// Breaks the code on purpose, one small change at a time, and reports the
// changes no test noticed. Run it on the files you are working on:
//   npm run test:mutation -- --mutate src/lib/gameLogic.ts
const config = {
  testRunner: "jest",
  coverageAnalysis: "perTest",
  jest: { configFile: "jest.mutation.config.js" },
  // Constants evaluated on import re-run every test file, which takes most of
  // the time. Pass --ignoreStatic=false to include them.
  ignoreStatic: true,
  mutate: [
    "src/lib/gameLogic.ts",
    "src/lib/scoring/tiebreak.ts",
    "src/lib/validation/gameRules.ts",
    "src/server/scoring/writeRound.ts",
    "src/server/scoring/access.ts",
  ],
  reporters: ["clear-text", "html"],
  clearTextReporter: { logTests: false, reportTests: false },
  htmlReporter: { fileName: "reports/mutation.html" },
};

export default config;
