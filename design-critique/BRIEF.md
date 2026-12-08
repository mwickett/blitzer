# Design critique brief: Blitzer

Blitzer is a free web app for keeping score in Dutch Blitz, a fast card game played by 2 to 8 people,
usually family and friends around a kitchen table. It is also a stats companion: win rates, rivalries,
badges, named moments (comebacks, close finishes), game stories and a "Year in Blitz" recap.

How it is used: one person at the table holds a phone and enters every player's score after each round
(Blitz pile cards left, cards played to the middle; score = cards played minus 2 x Blitz left). Rounds
take a few minutes; a game is first to 75 points. So the critical moments are: starting a game fast,
entering a round quickly and accurately with others watching, seeing who is winning between rounds, and
enjoying the result at the end. Stats pages are browsed later, at leisure. The owner uses it mostly on a
phone at the table.

The app just had a whole-app redesign (direction "Deck cards"): cream paper background, deep maroon ink,
Fraunces serif for headings and numerals, Inter for text, each player shown as a small tilted coloured
playing card with their initial (8 seat colours), white cards with hairline rows, a custom number pad
for score entry, bottom tabs (Home, Games, New game, Circle, More). Earlier the team removed a coloured
left-edge stripe on rows because it read as an "AI design slop tell".

Open question we especially want your view on: does the cream + maroon + serif look read as generic
"tasteful AI-generated app" rather than something with its own identity? If so, what would give it a
distinct, joyful identity that fits a fast, loud, slightly chaotic family card game, without hurting
speed and legibility at the table?

## Screenshots (shots/, iPhone-size 390x844 at 2x, local test data; "-full" = whole scrolling page)

01 Home (signed in, game in progress) · 02-04 Round entry: empty, typing, all filled · 05 Between rounds
after saving a round · 06 Charts tab between rounds · 07 Fixing a saved round · 08 Game over (whole page)
· 09 Scoreboard between rounds (whole page) · 10 New game · 11 Games list · 12 Circle (group) standings ·
13 Insights · 14 Badges · 15 Year in Blitz · 16 Head to head · 17 Pickup game lobby · 18 More menu ·
19 Marketing home page (whole page; the bottom tabs show because the test browser looked signed in).

Test data uses usernames like "mike", "sarah" and guests "Nana", "Cousin Sam".

## What we want back (markdown)

1. Overall verdict in a few sentences, including a direct answer on the "generic tasteful AI" question.
2. Screen-by-screen critique: what works, what does not, with specific references to what you see.
3. Cross-cutting issues: hierarchy, typography, colour, density, touch targets, consistency, motion
   opportunities, accessibility (contrast, colour-only meaning), the at-the-table use case.
4. A prioritized list of concrete proposals (10-15). For each: title, what to change, why, which
   screens, effort (S/M/L), and impact (high/medium/low). Separate quick wins from bigger identity moves.
5. If you recommend a new visual direction, describe 2-3 alternatives concretely (palette with hex,
   type pairing, one signature element) so they could be mocked up.

The source code is in this repository (Next.js, Tailwind 4; tokens in src/app/globals.css, scoring UI in
src/components/scoring/). You may read it to be specific, but do not modify any files.
