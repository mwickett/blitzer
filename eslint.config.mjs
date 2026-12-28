import nextConfig from "eslint-config-next/core-web-vitals";

const testFiles = ["src/**/*.test.{ts,tsx}", "tests/**/*.test.ts"];

// Each message says what to do instead. See docs/testing.md.
const testRules = [
  {
    selector:
      "CallExpression[callee.name='setTimeout'], CallExpression[callee.object.name=/^(global|globalThis|window)$/][callee.property.name='setTimeout']",
    message:
      "Don't sleep in a test. Await the visible result with findBy*, or fake the timer and advance it.",
  },
  {
    selector:
      [
        "CallExpression[callee.name=/^(it|test)$/][arguments.length>2]",
        "CallExpression[callee.callee.property.name='each'][arguments.length>2]",
        "CallExpression[callee.name=/^(before|after)(Each|All)$/][arguments.length>1]",
        "CallExpression[callee.object.name='jest'][callee.property.name='setTimeout']",
      ].join(", "),
    message:
      "Don't raise a test's time limit. Find what it is waiting for and control that instead.",
  },
  {
    selector:
      "MemberExpression[object.name=/^(it|test|describe)$/][property.name='only'], CallExpression[callee.name=/^(fit|fdescribe)$/]",
    message: "Remove this focus so the rest of the file still runs.",
  },
];

const eslintConfig = [
  { ignores: ["coverage/", "src/generated/", ".claude/", ".worktrees/", ".stryker-tmp/", "reports/"] },
  ...nextConfig,
  {
    files: testFiles,
    rules: {
      "no-restricted-syntax": ["error", ...testRules],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@testing-library/react",
              importNames: ["waitFor"],
              message:
                "Await what the player sees with findBy*. When nothing visible changes, wrap the action in `await act(async () => ...)`.",
            },
          ],
        },
      ],
    },
  },
  {
    // Written before the waitFor rule. Take a file off this list when you rework it.
    files: [
      "src/app/__tests__/pickupLobbyFlow.test.tsx",
      "src/app/games/new/__tests__/CircleGameSetup.test.tsx",
      "src/components/__tests__/scoring/GameOverView.test.tsx",
      "src/components/__tests__/scoring/RoundEditing.test.tsx",
      "src/components/__tests__/scoring/SharedScoring.test.tsx",
    ],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: testFiles,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='data-testid']",
          message:
            "Give the element a role, label or text instead, so players using a screen reader can find it too.",
        },
      ],
    },
  },
];

export default eslintConfig;
