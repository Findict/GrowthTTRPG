# Growth

A Vue app for the tabletop RPG Growth: make and track characters, read the rules, and run a game. A GM opens a lobby for a campaign, and players join it from their own devices. Everything is saved in the browser. There's no server of its own: lobbies connect the browsers directly (see [GM mode and lobbies](#gm-mode-and-lobbies)).

It's published at https://findict.github.io/GrowthTTRPG/. Every push to `main` builds and publishes it again (`.github/workflows/pages.yml`).

The rules themselves are notes in `Documentation/Rules` (written in Obsidian), and the app shows them too.

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## Run it

You need [Node.js](https://nodejs.org). In this folder:

```powershell
npm install
```

```powershell
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

`npm run build` makes a static site in `dist/` that can be hosted anywhere.

## What it does

- **Start**: Player or GM, and a link to the rules.
- **Rules**: at the top of every page. The notes from `Documentation/Rules`, starting at the Overview, with their links, and a search. Closing them goes back to where you were.
- **Player home**: buttons to make a character and to join a game, your characters in play (each says which campaign), your drafts below them (see [Drafts](#drafts)), and your rulesets: the Standard one, and those you loaded from a file or got by joining a campaign (see [Rulesets](#rulesets)). Open or delete any of them. In a lobby, a character in play in the campaign has a Bring button, a draft made with its rules has "Bring a copy" and "Start from it", one made with other rules or in play elsewhere has "Ask your GM", and an Encyclopedia tab shows the lore the GM shares.
- **Downtime** (player): while the GM has one going on, a Downtime button in the lobby bar shows the time units left for the character you brought, and what to spend them on, one unit each: explore a place, study something, train a proficiency (a check on one of its stats), ask a party member to tutor you (or tutor them), heal or treat wounds (yourself or someone else; resting heals only yourself), learn a spell (from something you studied, or a party member who knows it), and change your prepared spells. Dice are rolled on your screen. Experience raises a proficiency when there's enough, and healing changes the health and wounds of the Play tab.
- **Joining a game**: the GM's lobby code, then bring a character in play there, bring a copy of a draft or start from one, make a new character, or play a ready-to-go one the GM gives you. A new character made in a lobby follows the campaign's ruleset, is in play there, and is kept as a draft too. A draft made with other rules, or a character in play in another campaign, needs the GM's yes: the player then gets a copy, in play in this campaign, without the traits, weapons, spells and backgrounds the campaign doesn't have. The one they had stays as it was.
- **GM**, three parts:
  - **Campaigns**: each in five tabs.
    - **Overview**: the lobby, the settings, the files, name and description. Settings: whether players can bring their own characters; what new characters start at (levels); how players get their traits (one of six draft modes, like draw 10 and pick 3, with its numbers and the chance of each rarity, and about how many of each rarity a player gets); the homebrew dataset it uses; and its ruleset, which those make ("Use the Standard rules", or load the rules from a file). Files: download the campaign's ruleset, homebrew or the whole campaign.
    - **Characters**: ready-to-go characters the GM makes, and copies of the ones players brought.
    - **Locations & lore**: entries the GM writes, each with a secret part. "Show players" puts one in their encyclopedia.
    - **Downtime**: places to explore (what they read, a location, the proficiencies that help, items found at a number of points, and the progress so far, kept between downtimes), planned downtimes (time units, places and things to study), and the things to study: the items and weapons in the data (the game's, with the campaign's homebrew on top) that can be studied, with who studied them. An item to find in a place can be one of these items or weapons: once found, the party can study it.
    - **Encounters** (a draft): encounters and their enemies. Each enemy is a creature (the game's, or the campaign's homebrew), with its own enemy personality (picked, or drawn from the ones its creature can draw) and its own changes to its numbers. The tab also lists the campaign's creatures and personalities.
  - **Host a lobby**: pick a campaign and open its lobby. The lobby shows who's in, the characters they brought, and gives them a ready-to-go character or a saved copy. It also gives the characters they brought traits in play (Obtainable ones, curses too), takes back what it gave and lifts curses, and answers a player who asks for a reroll of their traits, or to bring a character made with other rules or in play elsewhere (it says what the copy would lose). Start a downtime there, from a plan or set up on the spot, and follow it: each character's time units left (give or take some), the places explored, and what everyone did. Ending it keeps the progress exploring and who studied what.
  - **Homebrew**: datasets of your own weapons, spells, traits, backgrounds, items, creatures and enemy personalities (see [Homebrew](#homebrew)).
  - The campaigns list also loads a campaign file, to move a campaign to another computer or bring back a saved one.
- **Creator**, in eight steps:
  1. Name and species. Outside a campaign, also the ruleset to make it with: the Standard one, or one you loaded
  2. Background: a childhood and a young adult one
  3. Traits, the way the ruleset says. Outside a campaign, draw again as often as you like. In a campaign's lobby, draw once (ask the GM for a reroll), and pick if the mode has a choice. Only Draft traits come up
  4. Energy dice (add a d4 or upgrade a die per level), for the levels the ruleset starts at: for a draft too, when you edit it
  5. Equipment: a weapon (only those you have the proficiency for) or your fists (+2 Unarmed), and a shield. Only those that can be picked at character creation
  6. Magic: the spells you know and have prepared. Only those that can be picked at character creation
  7. Extra points: 3 for stats and 3 for proficiencies
  8. Review, with a to-do list of what's missing
- **Character sheet**: stats, magic values, proficiencies, traits, weapon cards and spells. Roll your energy dice, click dice to spend them, and the cards show which actions you can still pay for. The Play tab (a draft feature) tracks a fight: health and wounds, the Constitution check for a wound over 20 (easier when someone tends to you), and your weapon in hand, sheathed or dropped. A draft character has Edit, and no Play tab. A character in play has Rename instead of Edit: only its name can change.

## Where things are

| Path | What |
| --- | --- |
| `Documentation/Rules/` | The rules notes. The app bundles them for its Rules page (`src/logic/rules/rulesDocs.ts`) |
| `Documentation/App TODO.md` | What's left to do |
| `src/data/json/` | The game data: weapons, spells, traits, backgrounds, creatures and enemy personalities (see below) |
| `src/data/` | The other rules as data: stats, proficiencies, species, numbers. Also the code that reads the JSON files |
| `src/logic/` | What the app does, in the same areas as the screens. `character/`: a character's numbers, dice costs and rolls, extra points, health and wounds, charging and concentration, saving (`storage.ts`), and the Play tab's state. `rulesets/`: `rulesets.ts` (what's in one, its hash, fitting a character to a campaign, and a player's saved ones), `traitRules.ts` (the draft modes, drawing, and estimates) and `hash.ts` (SHA-256, and JSON written the same way each time). `campaign/`: `campaigns.ts`, and `exports.ts` (the ruleset, homebrew and campaign files). `homebrew/`, `lobby/` and `encounters/` (draft). `downtime/`: `downtime.ts` (the rules, and what the GM's browser keeps) and `downtimePlayer.ts` (a player's actions). `rules/`: the notes for the Rules page, and `markdown.ts` (a small renderer for them). `shared/`: saving files, times, columns, and `migrate.ts`, which moves saves from the game's old name, and a campaign's old enemies into its homebrew |
| `src/components/` | The screens, by area. `home/`: `StartScreen`, `PlayerHome` and `GmHome`. `character/`: `CharacterSheet` and the parts the creator shows too (stats, the magic diamond, proficiencies, trait chips, weapon and spell cards), with `creator/` (`CharacterCreator` and its steps) and `play/` (`PlayTab`, a draft). `rulesets/`: `RulesetList` (a player's) and `TraitRulesEditor` (the draft mode). `campaign/`: `CampaignList`, `CampaignView` with its tabs (`CampaignCharacters`, `CampaignLore`), and `CampaignEncyclopedia`. `homebrew/`: `HomebrewList`, `HomebrewEditor`, `HomebrewEntryForm`, `ImportChoice`. `lobby/`: `JoinLobby`, `PlayerLobbyBar`, `HostLobby`, `GmLobby` with `GiveMenu` (traits in play). `downtime/`: `CampaignDowntime`, `PlaceEditor` and `DowntimePlanEditor` (GM), `DowntimeHost` (the GM's lobby), `DowntimeView` (players). `encounters/` (draft): `CampaignEncounters`, `EncounterEditor`, `CreatureCard`. `rules/`: `RulesView`. `shared/`: small parts used everywhere, like `HelpButton` (the "?"), `InfoTip` (hover tips), `NameChips` and `AmountsEditor` |
| `src/styles/` | The app's styles, by area: `index.css` loads them in order, `base.css` first (the theme, boxes, buttons, forms, tabs and tips), then `character.css`, `creator.css`, `home.css` and the rest. Where two rules style the same thing just as specifically, the later file wins |

An import starts with `./` for a file in the same folder or below it, and with `@/` for anything else: `@/` is `src/`, set in `vite.config.ts` and `tsconfig.json`.

The data is copied from the rules notes in `Documentation/Rules`. When you change a rule there, change it in `src/data/` too. Placeholders for things that aren't decided yet (like starting stats) are marked in `src/data/rules.ts`. The Rules page shows the notes as they are, so it's always up to date after a build. Only `Documentation/Rules` is in the app; `World of Myrria` and `Campaigns` aren't.

## Game data files

Weapons, spells, traits, backgrounds, items, creatures and enemy personalities are JSON files in `src/data/json/`, built into the app. Edit one and the dev server reloads; run `npm run build` again for the static site. The GM's homebrew editor can also write these files for you: see [Homebrew](#homebrew).

| File | Each entry |
| --- | --- |
| `weapons.json` | `name`, `kind` (`"weapon"` or `"shield"`), `proficiency`, `hands` (1 or 2), `range` (`"close"`, `"reach"`, `"short"` or `"long"`), `actions`, and optional `notes` (a list of texts). Each action: `type` (`"action"` or `"reaction"`), `name`, `unlock`, `roll`, `perTurn` (a number or `"unlimited"`), `damage` (a number or `null`), `effect`. A `roll` is `{ "dice": "single", "min": 2 }` for 🎲 2+, `{ "dice": "combined", "min": 4 }` for 🎲🎲 4+, or `{ "dice": "combined", "opponentPlus": 1 }` for 🎲🎲 their roll +1. There must be a `"Fists"` card: it's what characters without a weapon fight with. Optional, to make it a weapon to study in downtime: `study` (see `items.json`), and `"hidden": true` on the actions that studying it unlocks. Players see a hidden action only once their character studied the card; until then the card says "It looks like there is more to learn…". Optional `"start": false`: it can't be picked at character creation, only had in play (left out, it can). |
| `spells.json` | `name`, `group` (where it's listed: its kind of magic, or `"Mixed"`), `needs` (e.g. `{ "Fire magic": 4 }`), `damage` (a number or `null`), `concentration` (`true` or `false`), `description`. Optional `cost`: leave it out and it's what the spell needs in magic, added up. Optional `learnTime`: the time units it takes to learn in downtime; leave it out and it's 1.75 × the cost, rounded, at least 2. Optional `"start": false`: it can't be picked at character creation, only learned in play (left out, it can). |
| `traits.json` | `name`, `rarity` (`"common"`, `"uncommon"`, `"rare"`, `"epic"` or `"legendary"`), `description`, `effects` (the text players see). Optional: `mods` (e.g. `{ "Strength": 2, "Deception": -1 }`), `fixed` (held at a value, e.g. `{ "Deception": 0 }`), `bonusDice` (e.g. `[4]`), `flags`: any of `"draft"` (can come up at character creation), `"obtainable"` (the GM can give it in play) and `"curse"` (wholly negative, and can be lifted). Leave `flags` out for `["draft"]`. Older files' `gained` and `"curse"` rarity still read: a curse is a Common trait with `["obtainable", "curse"]`. |
| `backgrounds.json` | `name`, `kind` (`"childhood"` or `"young adult"`), `description`, `mods` (e.g. `{ "Smithing": 5, "Crafting": 2 }`). The "+5 Smithing, +2 Crafting" text is made from `mods`. |
| `items.json` | `name`, `weight` (in kg), optional `description` (what players read), and optional `study`, to make it something to study in downtime: `check` (a stat, magic value or proficiency), and optional `easier` (taken off the check; below 0 makes it harder), `reward` (a text players read when they pass), `experience` (e.g. `{ "History": 10 }`), `spells` (names of spells they can learn from it), `secret` (for the GM only: players never get it). A study must give something: a reward, experience or spells. |
| `creatures.json` | For the GM's encounters. `name`, `description`, `health`, `dice` (its energy dice, e.g. `[4, 4]`), `stats` (e.g. `{ "Strength": 2, "Dexterity": 5 }`; a stat left out is 0). Optional: `proficiencies` (the ones it has, e.g. `{ "Swords": 3 }`), `weapon` and `shield` (names of cards in `weapons.json`; no weapon means Fists), `notes` (a list of texts), `personalities` (the names of the ones it can draw at random; leave it out or empty to draw from all of them). |
| `personalities.json` | Enemy personalities, for the GM: `name` and `description` (how to play that enemy). |

Names in `proficiency`, `needs`, `mods` and `fixed` must match the stats, magic values and proficiencies exactly, e.g. `"Thrown weapons"`. Every entry needs its own `name`.

When the app loads it checks every entry. A mistake doesn't break it: the mistakes are listed at the top of the page, a broken entry is left out, and an unknown name or field is ignored. Broken JSON (a missing comma, say) is different: the build stops and says where.

## Homebrew

A homebrew dataset is one JSON file holding weapons, spells, traits, backgrounds, items, creatures and enemy personalities, in the same form as the game's files. The GM makes and changes them under GM → Homebrew, in the browser:

- **Make one**: empty, or starting from a copy of all the game's data.
- **Edit entries** with a form, or as JSON. Mistakes show while you type, the same checks the game's files get. "Copy one of the game's…" starts from a game entry, to change it.
- **Can be picked at character creation**: a checkbox on weapons, shields and spells. Unticked, it's only had or learned in play (`"start": false`).
- **On top of the game's, or instead of them**: set for each kind (weapons, spells, …) on its tab. On top: an entry with the same name as one of the game's takes its place, and the rest are added. Instead: only the dataset's are used, if it has any of that kind. The file says so in `replaces` (e.g. `["items"]`).
- **Import** a dataset file, or one of the game's own files (like `traits.json`) into a dataset. The GM picks whether what's in it goes on top of the game's or instead of it.
- **Export**: the dataset as one file, or each of the game's files with the dataset on top, written like the files in `src/data/json/`. Put one of those in that folder to make the change part of the game: entries the dataset doesn't change keep their exact text, so the change is easy to review.

A campaign picks one dataset in its settings. The lobby sends it to the players, so a character made for the campaign has its traits, weapons and so on, and keeps using it on its sheet. A GM's campaign screens and ready-to-go characters use it too. Its creatures and personalities are for the GM's encounters, and the `secret` of what can be studied is for the GM too: players don't get them.

## Rulesets

A ruleset is what decides how a character is made: the starting levels, how traits are handed out (the draft mode and its numbers), and the part of the homebrew you can get at character creation: Draft traits, backgrounds, and the weapons and spells that can be picked at the start, and for each kind whether it replaces the game's. Creatures, personalities, items, other traits and what studying gives aren't part of it. A campaign's settings and homebrew make its ruleset.

- **Hash**: each ruleset has a SHA-256 hash of its contents, written the same way each time (keys sorted, entries sorted by name). The same rules always give the same hash, whatever the campaign is called or the order entries were made in, and the numbers of draft modes that aren't used don't count. The game's own data doesn't count either, so app updates don't change it.
- **Characters** are tagged with the hash of the ruleset they were made with (`ruleset`), and once in play, with the campaign (`campaign`: its id and name). Saves from before rulesets get the Standard ruleset's hash.
- **Standard**: built in. The game's own data, Random draft (draw 10, pick 3), 2 starting levels. Outside a campaign, a character is made with it, or with a ruleset the player loaded.
- **Bringing a character to a campaign's lobby**: one in play there can always come in. A draft made with the campaign's ruleset can't, but a copy of it can, if the campaign lets players bring their own. With that setting on, any other can come in with the GM's yes: the player gets a fitted copy, in play there and following its rules.
- **Kept for drafts**: when a campaign's rules change, the player keeps its earlier ruleset while drafts made with it are there, to edit them with. A ruleset drafts use can't be forgotten.

Three files, from a campaign's Overview:

| File | What's in it | For |
| --- | --- | --- |
| Ruleset | The ruleset: settings for new characters, and the homebrew for making a character. `"growth": "ruleset"` | Players: load it under Rulesets, and make characters for the campaign at home |
| Homebrew | The settings, and all of the homebrew, GM-only parts too (creatures, personalities, what studying gives). No lore. `"growth": "homebrew"` | Another GM, or another campaign |
| Campaign | All of it: the campaign with its characters, lore, encounters and downtime too. `"growth": "campaign"` | Keeping it, or moving it to another computer |

Each file has the ruleset's `hash`: loading one as rules says if the file was changed by hand since. A campaign's settings load the rules from any of the three, and the campaigns list loads a campaign file, with its id, so the characters in play in it still count. Homebrew → Import reads the homebrew in any of them, too.

## Drafts

A player's characters are either in play in a campaign, or drafts. A draft is a template: it isn't in play anywhere.

- **Made outside a campaign**: every character is a draft. In a lobby, a new character is in play in the campaign, and a draft of it is kept too, made with the campaign's ruleset and its data.
- **Edit a draft** as you like: in the creator, with its ruleset, which also fixes its levels. A draft has no Play tab, and can't be brought to a lobby as it is.
- **In a campaign's lobby**, a draft made with its ruleset (when players can bring their own) can be used two ways. "Bring a copy": a copy, in play in the campaign, is brought. "Start from it": the creator opens, filled in from the draft, its traits counting as the draw. Saving makes a character in play and a new draft, like any character made in a lobby. Either way the draft stays as it was. A draft made with other rules goes through the GM, as "Ask your GM".
- **In play**: tagged with the campaign (`campaign`). Only the name can change, with Rename: playing (downtime, the Play tab) and what the GM gives change the rest. Its levels stay as they are, for now: how characters gain levels isn't decided yet.
- **Older saves**: characters saved before drafts are drafts, with the Standard ruleset.

## GM mode and lobbies

A lobby runs in the GM's browser tab. Players connect to it directly, browser to browser (WebRTC, through the [PeerJS](https://peerjs.com) package).

- **Codes**: a lobby has a 5-letter code, like `HG2Y9`. Players type it, or open the GM's link (`…?join=HG2Y9`), which fills it in. A campaign's lobby opens under the same code each time, if it's free.
- **Introductions**: to find each other, the browsers use the free public PeerJS server (`0.peerjs.com`). It sees the lobby codes and the connection addresses, not the characters. After that, everything goes straight between the browsers. To use your own PeerJS server, change `PEER_OPTIONS` in `src/logic/lobby/lobby.ts`.
- **Characters**: a player's character stays on their device. While they're in the lobby, the GM sees it and every change to it, and the campaign keeps a copy (the last version the GM saw). If a player loses theirs, the GM can send that copy back from the lobby. The player chooses whether to save it.
- **Ready-to-go characters**: the GM gives one from the lobby. The player gets a new character of their own, marked as given in that campaign, so several players can each get one of the same. With the campaign's "own characters" setting off, players can only bring the ones they were given, and can't make new ones there.
- **What players get**: the campaign's name, its settings, its homebrew dataset (without its creatures and personalities), and the lore entries shown to them, never the secret parts or unshown entries. In a downtime: its places and things to study (never the GM's own notes; what a thing gives, and a weapon's hidden actions, only once they've studied it), the items found so far, the party's time units, proficiencies and known spells (for tutoring and learning), and the log. Changes reach them as soon as the GM saves.
- **Reloading**: a reload opens or joins the tab's lobby again. If the GM's tab closes, players see "Connection lost" and can rejoin once it's open again.
- **Hosting**: everyone needs to reach the app: that's the GitHub Pages address above. To try a change at home first, `npm run dev -- --host` makes it reachable from other devices on the same network, at the address it prints. The GM and the players must run the same version: after a change that touches lobbies, everyone reloads.

## Saved in the browser

| Key | What |
| --- | --- |
| `growth.characters` | Your characters, in play and drafts, with the experience and spells they got in downtime (`experience`, `gained`, `known`, `learning`, and the weapons they studied, `studiedWeapons`) |
| `growth.play`, `growth.play.magic`, `growth.play.weapon` | The Play tab: health and wounds, magic spent, and whether your weapon is in hand, sheathed or dropped |
| `growth.campaigns` | The GM's campaigns: settings, copies, ready-to-go characters, lore, enemies and encounters, and downtime (places, plans, who studied what, and the one going on) |
| `growth.downtime.done` | A player's results from others in downtime (a tutor's roll, healing) that were put on their character already, so a reload doesn't do it twice |
| `growth.homebrew` | The GM's homebrew datasets |
| `growth.homebrew.received` | Datasets a player got from a lobby, kept for their characters, and the homebrew of their rulesets |
| `growth.rulesets` | A player's rulesets: loaded from a file, or of a campaign they joined |
| `growth.player-name` | The name a player joins with |

The tab's lobby is kept in `sessionStorage` (`growth.lobby-session`) for reloads. Saves from when the game was called Tomes and Homes (`tomes-and-homes.*`) are moved to these keys the first time the app opens. Campaigns from before creatures were data had their own enemies: each one becomes a creature in the campaign's homebrew dataset (a new "<campaign> creatures" dataset if it had none), and the encounters use those.
