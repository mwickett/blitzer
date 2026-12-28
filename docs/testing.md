# Testing

A useful test fails when the app does something wrong, and only then. We aim for tests that check behaviour, don't affect each other, give the same answer every time, and run fast. The approach follows Fin's [Should you rewrite your whole test suite?](https://fin.ai/blog/should-you-rewrite-your-whole-test-suite), scaled down to this repository.

## Pick the lowest level that can show the behaviour

| File | Runs in | Use it for |
| --- | --- | --- |
| `src/**/*.test.ts` | Node, no DOM | Rules, statistics, server actions with a stubbed database |
| `src/**/*.test.tsx` | jsdom | What a player sees and does on a screen |
| `tests/integration/*.test.ts` | A disposable PostgreSQL | SQL, locks, constraints and transactions |

The file name picks the environment. A file that needs the other one starts with an `@jest-environment` comment.

## Rules

- **Name the behaviour.** "Reopens a finished game when nobody has enough points any more", not "handles edit".
- **Check the outcome.** Read the returned value, the saved game or the screen. `src/server/__tests__/writeRound.test.ts` keeps a game in memory for this, so its tests don't depend on which database calls were made.
- **Don't copy the code into the test.** Write the expected answer out by hand.
- **The clock is pinned.** Every test starts at noon in Toronto on 15 June 2026. `Date` and `Intl.DateTimeFormat` are faked; timers are real until a test calls `jest.useFakeTimers()`. Pass `{ now }` for another moment.

ESLint enforces the rest, and each message says what to do instead:

- No sleeping with `setTimeout`, and no raised time limits.
- No `waitFor`. Use `findBy*` for something that appears, or `await act(async () => ...)` when nothing visible changes. Five older files are still exempt in `eslint.config.mjs`.
- No `data-testid` in app components. Tests may still put one on a stand-in for a mocked child.
- No `.only`, `fit` or `fdescribe`.

## Mutation testing

Coverage says a line ran. Mutation testing says whether a test would notice if the line were wrong: it makes one small change at a time and reruns the tests that reach it.

```sh
npm run test:mutation -- --mutate src/lib/scoring/badges.ts
```

It prints each change that no test noticed and writes `reports/mutation.html`. Allow a few minutes for a large file. Without `--mutate` it checks the winner, rules and round-saving code. It isn't part of CI.

Read the survivors rather than chasing 100%. Many are harmless: a fallback that can't be reached, or a sort that was already in order. Add a test when a survivor is a rule someone at the table would notice. It skips constants evaluated on import, and it runs only `*.test.ts` files, so check the component tests and `tests/integration` before you call something in `src/server` untested.

## Dates

`npm run test:dates` runs the unit and component tests at New Year, on leap day and as the clocks change, each in a different timezone. Run it after changing date code.
