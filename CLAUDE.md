# Growth: notes for Claude

A TTRPG and its app (Vue 3, TypeScript, Vite), without a server: lobbies run browser to browser. The README says how it's put together, `Documentation/Rules` has the rules, and `Documentation/App TODO.md` says what's next.

## Decisions
- **Versions**: a new minor version is a milestone, and its builds work towards the next. 0.1.X is prototyping, for as many builds as it takes, and **0.2.0 is the first playtest**. Nothing is set in stone before 1.0.
- **0.1.X: we don't care about existing characters.** No migrations, no reading of older character saves, no "characters who had this" worries. In 0.2.X we might.
- **What the game is about**: growing as characters, with systems and socials first. Combat is an occasional thing. Nothing should push players into killing everything.
- **The rules aren't strict.** Leave the GM room to bend one for the story or the moment, and pick simple mechanics over realistic ones.
- **Armor and weapons don't get damaged.** Don't keep track of their condition.

## Working on it
- Checks: `npx vue-tsc --noEmit`, `npx vitest run` and `npx vite build`.
- Tests are in `tests/`, in the same folders as what they test in `src/`. New logic comes with tests.
- Raise `PROTOCOL` in `src/logic/lobby/protocol.ts` when the messages between a player and the GM change.
- A change to the rules goes in the app, in the notes in `Documentation/Rules` and in `CHANGELOG.md`. What isn't decided yet goes in the TODO.
- Pushing to `main` publishes the app.
