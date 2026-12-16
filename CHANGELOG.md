# Changelog

What changed in Growth, newest first: the app, and the rules notes it follows.

Versions are `major.minor.build`. For a new version, add a section at the top with its number and date, sorted into Added, Changed, Fixed and Removed, and set the same number as `version` in `package.json`. The layout follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
