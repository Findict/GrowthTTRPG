# Changelog

What changed in Growth, newest first: the app, and the rules notes it follows.

Versions are `major.minor.build`. For a new version, add a section at the top with its number and date, sorted into Added, Changed, Fixed and Removed, and set the same number as `version` in `package.json`. The layout follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.1.13 - 2026-12-22

### Changed
- Rules that stood under a downtime action or on the Play tab (training, tutoring, healing, wounds, the killing blow, letting go of a spell) are in that box's "?" now.
- Short labels say what a line of text did before: how long the time units take, the +2 Unarmed for no weapon, "none ticked: all" for a creature's personalities, and what each campaign file is for.
- What a trait's flags mean, and why a character needs the GM's yes, show when you hover them.

### Removed
- Lines of explanation all over the app that said no more than the title or button next to them. Warnings, mistakes, results and live numbers are still there.

## 0.1.12 - 2026-12-18

### Added
- **Epic traits**: a fifth rarity, between Rare and Legendary. The rules note *Traits* says what each rarity means, for traits and for curses.
- **Trait flags**: Draft (can come up at character creation), Obtainable (the GM can give it in play) and Curse (wholly negative, and can be lifted). A trait can have any of them. In `traits.json`, leaving `flags` out means Draft. The homebrew trait form has them as checkboxes.
- **Six draft modes**, a campaign setting: Random draft (draw 10 and pick 3, the usual), Pick from all, Rarity separated draft, Random draw, Random rarity draw and Total random. Each has its own numbers, and the random ones use a chance per rarity: 5%, 2%, 0.8%, 0.3% and 0.1% to start. The settings show about how many traits of each rarity a player gets, and warn when there aren't enough Draft traits of a rarity.
- **Rerolls**: a player making a character in a campaign's lobby draws once, but can ask the GM for a reroll. The GM sees what they drew, and allows it or says no.
- **The GM gives traits in play**: in the lobby, give the character a player brought an Obtainable trait or a curse, take back a trait you gave, or lift a curse. The player's app makes the change and tells them. Traits the GM gave don't count towards the ones picked at character creation.
- **Rulesets**: what decides how a character is made: the starting levels, the draft mode and its numbers, and the homebrew you can get at character creation. Each has a hash of its contents, the same for the same rules. Characters are tagged with the ruleset they were made with.
- **The Standard ruleset**, built in: the game's own data, draw 10 and pick 3, 2 starting levels.
- **Three files** from a campaign's Overview: the ruleset (for players), the homebrew (all of it, GM-only parts too, no lore) and the campaign (everything). Players load a ruleset under Rulesets, and make characters for the campaign at home. A GM loads the rules into a campaign from any of the three, or goes back to the Standard rules, and loads a campaign file in the campaigns list, keeping its id.
- **In play**: a character made in a campaign's lobby, or a copy brought there, is tagged with that campaign, and the player's list says so.
- **GM approval**: a player can ask to bring a character made with other rules, or in play in another campaign. The GM sees it and what it would lose, and allows it or says no. Allowed, the player gets a copy in play in the campaign, without the traits, weapons, spells and backgrounds it doesn't have. The one they had stays as it was.
- **Drafts**: a character made outside a campaign is a draft, a template that isn't in play. Drafts have their own section below the characters in play, can be edited freely (keeping their ruleset's starting levels), and have no Play tab. In the lobby of a campaign with the same rules, bring a copy of a draft, or start a new character from it. A character made in a lobby is kept as a draft too. Characters saved before are drafts, with the Standard ruleset.
- **Rename** for a character in play.
- **Held back at the start**: `"start": false` on a weapon or spell ("Can be picked at character creation" in the homebrew form) means it's only had in play. All of the game's own can still be picked.

### Changed
- A curse is no longer a rarity of its own: it's a trait with the Curse flag, and a rarity like any other. Slowed is a Common curse. Older homebrew files still read: their curses become Common curses, and `gained` becomes flags.
- Rarer traits come up less often by the campaign's chances (5% for Common down to 0.1% for Legendary), instead of the old weights (3, 2, 1 and ½), so Common traits come up more than before. Every trait of the same rarity is as likely as the others.
- The draft mode replaces the campaign's draft-mode checkbox. Older campaigns become a random draft with their numbers.
- Outside a campaign, a character is made with a ruleset: the Standard one, or one you loaded. That replaces picking your own levels and picking traits from all of them. You can still draw again as often as you like.
- Characters saved before rulesets are tagged with the Standard ruleset.
- A character in play can no longer be edited, only renamed: playing and the GM change the rest. Its levels stay as they are, until it's decided how characters gain them.
- A player keeps a campaign's earlier ruleset while drafts made with it are there, and can't forget a ruleset drafts use.
- The lobby's messages changed: players and the GM need this version of the app to play together.
- The code is in folders by area: `src/components/` and `src/logic/` have the same subfolders (character, rulesets, campaign, homebrew, lobby, downtime, encounters, rules, shared), and `style.css` is split by area into `src/styles/`. Imports from another folder start with `@/`, which is `src/`. The app looks and works the same.

### Fixed
- Three rows of the trait tables in the rules (Good Student, Gifted Talent and Quick Draw) showed broken, in Obsidian and in the app: the `|` in their links is now written `\|`, as a table needs.

## 0.1.11 - 2026-12-17

### Added
- **Downtime in the app.** The GM prepares it on the campaign's new Downtime tab, starts it from the lobby, and follows it there. Each player spends their character's time units on a Downtime screen, one unit per action, with their dice rolled there:
  - **Explore** a place: the energy roll plus the best of the place's skills you have is progress for the whole party. Items show up as the progress reaches them. Progress is kept in the campaign, so the party can come back to the same place in a later downtime.
  - **Study** an item or weapon: its own check. Passing shows what it teaches, gives its experience, and lets you learn the spells in it. Studying a weapon unlocks its hidden actions for you.
  - **Train** a proficiency: the energy roll, and a check on one of the proficiency's stats, which you pick. Passing gives the roll three times over in experience, failing once.
  - **Be tutored** by a party member who's 3 levels better (2 with Good Student, 1 with Gifted Talent): they accept on their screen, and it costs you each a unit. Their roll always counts three times.
  - **Heal** with Medicine or by resting, and **treat severe wounds**, for yourself or someone else. It changes the health and wounds of the Play tab.
  - **Learn a spell** from something you studied, or from a party member who knows it, one unit at a time. Progress is kept, also from another source.
  - **Change your prepared spells**: the whole set, for one unit.
- Places to explore and planned downtimes, each with its own editor. A place can be tied to one of the campaign's locations. The Downtime tab also lists what can be studied, and who studied it.
- **Items are data**: `items.json`, with a name, a weight in kg, a description, and optionally a study: the check to pass, how much easier, and what passing gives (a text, experience, spells to learn), with a secret for the GM. A first draft of seven items, and the rules note *Items*.
- **Weapons to study**: a weapon card can have a study, and actions that are hidden until a character studies it. Until then players see "It looks like there is more to learn…" on the card. None of the game's weapons has one yet.
- An item to find in a place can be an item or weapon from the data: once the party finds one that can be studied, they can study it, in that downtime and the ones after.
- Homebrew has **Items**, and the item and weapon forms have the study fields.
- The GM can give or take time units while a downtime goes on, and sees what everyone did.
- **Experience raises proficiencies**: at (level + 1) × 10 experience (a placeholder), a proficiency goes up by 1 and the rest carries over.
- **Known and prepared spells**: characters can know more spells than they have prepared. The sheet's Magic tab lists the known ones that aren't prepared, and the spells being learned.
- Spells have a **learning time** (`learnTime` in `spells.json`, and a column in the rules' spell list): a first draft, about 1.75 × the cost and at least 2. The homebrew spell form has it too.
- Each proficiency lists the stats it's **trained with** (a first draft): a column in the rules' proficiency tables.

### Changed
- Spell slots are for **prepared** spells (they said "hold" before). The rules notes say so too, and that a learned spell is known, not yet prepared.
- The rules note *Down Time*: each action takes one time unit, how the app helps, and a section on preparing spells. What's not decided yet is now a first draft to go over.
- Build tools updated: TypeScript 6.0.3 (from 5.9), Vite 8.4.4 and vue-tsc 3.4.3. Not TypeScript 7 yet: vue-tsc, which checks the code, doesn't work with it.
- Homebrew: whether a dataset's entries go **on top of the game's or replace them** is set for each kind now, not for the whole dataset (a dataset that left all the game's out still does). Importing a file asks which.
- The lobby's messages changed: the GM and the players must all reload to this version.

## 0.1.10 - 2026-12-16

The first numbered version.

### Added
- **Enemy personalities**: a title and a description that tell the GM how to play one enemy, like *Cowardly*. They're a guide, not a rule. 12 first drafts, in `src/data/json/personalities.json` and in the new rules note *World Systems/Encounters/Enemy Personalities*.
- **Creatures** are game data, in `src/data/json/creatures.json`, starting with the Goblin from the rules. Each creature lists the personalities it can draw at random. Without a list, it draws from all of them.
- **Encounters**: each enemy is a creature, with its own personality and its own changes to its numbers (e.g. +2 Health). Pick its personality, or draw one from its creature's list. "Draw for all" draws for every enemy of one creature at once, and two enemies can draw the same one. Add several enemies of a creature at once.
- The campaign's Encounters tab lists its creatures, with their numbers and weapon cards, and its personalities. A button opens the campaign's homebrew to make your own, and makes a dataset for it if it has none.
- **Homebrew**: datasets can hold creatures and enemy personalities, each kind in its own tab with a form. A creature that names a weapon or personality that isn't there shows under Mistakes.
- The Goblin's rules note lists the personalities it can draw.
- The rules page shows example callouts (`> [!example]`).
- This changelog.

### Changed
- A campaign no longer has its own Enemies list: its creatures are the game's, with its homebrew on top. Enemies made in a campaign before move into its homebrew dataset as creatures (a new "*campaign* creatures" dataset if it had none), and its encounters keep them.
- Players in a lobby get the campaign's homebrew without its creatures and personalities.

## Before version numbers

The work before 0.1.10, by commit.

### 2026-12-16: Homebrew, the GM menu and the rules in the app ([7f50fb9](https://github.com/Findict/GrowthTTRPG/commit/7f50fb9))

#### Added
- **Homebrew**: datasets of your own weapons and shields, spells, traits and backgrounds. Edit entries in a form or as JSON, with the same checks as the game's files, or copy one of the game's to change it. Import and export datasets, and download the game's files with a dataset on top. An entry with the same name as one of the game's takes its place, or a dataset can leave the game's own out.
- A GM menu: Campaigns, Host a lobby, and Homebrew.
- Campaign settings: what new characters start at (levels), draft mode (draw some traits, pick some of them, both numbers set by the GM), and the campaign's homebrew dataset. Players get the dataset with the campaign, and characters made for it use it.
- The rules notes are in the app, under Rules at the top of every page, with search and links between them. A `#rules/…` link opens one note.
- Play tab: sheathe your weapon and shield for a die, as well as dropping your weapon, to fight with your fists; a tended Constitution check for wounds.
- Traits: Good Student, Gifted Talent and Quick Draw.

#### Changed
- The game is called **Growth** (it was Tomes and Homes). Saves under the old name move over the first time the app opens.
- Taking no weapon starts you with +2 Unarmed, instead of 2 more stat points.
- Rules: distances are in meters (standard movement is 4 meters); downtime covers training, tutoring, studying, healing and treating wounds, and the notes link to it.
- The README describes the whole app.

### 2026-12-16: Rules notes ([9894a15](https://github.com/Findict/GrowthTTRPG/commit/9894a15))

#### Added
- The game's rules notes, in `Documentation/Rules` (an Obsidian vault): characters, equipment, combat, world systems and world lore.
- The app's TODO list, in `Documentation/App TODO.md`.

### 2026-12-15: The prototype ([bbbcda6](https://github.com/Findict/GrowthTTRPG/commit/bbbcda6), [468f20e](https://github.com/Findict/GrowthTTRPG/commit/468f20e))

#### Added
- **Character creator**, in eight steps: name and species, backgrounds, traits (draw 10 and pick 3, or pick from all of them), levels and energy dice, equipment, magic, extra points, and a review.
- **Character sheet**: stats, magic values, proficiencies, traits, weapon cards and spells. Roll your energy dice and spend them on actions. A Play tab (a draft) tracks a fight.
- **Game data** as JSON files (weapons, spells, traits and backgrounds), checked when the app loads.
- **GM mode**: campaigns with an overview, ready-to-go characters, locations and lore with secret parts, and draft encounters with their own enemies.
- **Lobbies**: players join the GM's lobby with a code, browser to browser. They bring their characters or get ready-to-go ones, and see the lore the GM shows them.
- Published to GitHub Pages by a workflow.

#### Fixed
- Paths in the GitHub Pages workflow (468f20e).

### 2026-12-15: Repository created ([fa263ba](https://github.com/Findict/GrowthTTRPG/commit/fa263ba))

- MIT license.
