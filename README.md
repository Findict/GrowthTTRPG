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
- **Player home**: buttons to make a character and to join a game, and your saved characters (open or delete them). In a lobby, each character has a Bring button, and an Encyclopedia tab shows the lore the GM shares.
- **Joining a game**: the GM's lobby code, then bring a saved character or make a new one, or play a ready-to-go one the GM gives you. A new character made in a lobby follows the campaign's settings and homebrew.
- **GM**, three parts:
  - **Campaigns**: each in four tabs.
    - **Overview**: the lobby, the settings, name and description. Settings: whether players can bring their own characters; what new characters start at (levels); draft mode (draw some traits once, pick some of them: the GM sets both numbers); and the homebrew dataset it uses.
    - **Characters**: ready-to-go characters the GM makes, and copies of the ones players brought.
    - **Locations & lore**: entries the GM writes, each with a secret part. "Show players" puts one in their encyclopedia.
    - **Encounters** (a draft): encounters and their enemies. Each enemy is a creature (the game's, or the campaign's homebrew), with its own enemy personality (picked, or drawn from the ones its creature can draw) and its own changes to its numbers. The tab also lists the campaign's creatures and personalities.
  - **Host a lobby**: pick a campaign and open its lobby. The lobby shows who's in, the characters they brought, and gives them a ready-to-go character or a saved copy.
  - **Homebrew**: datasets of your own weapons, spells, traits, backgrounds, creatures and enemy personalities (see [Homebrew](#homebrew)).
- **Creator**, in eight steps:
  1. Name and species
  2. Background: a childhood and a young adult one
  3. Traits: draw 10 and pick 3, or pick from all of them (in a campaign with draft mode: draw and pick what the GM set, and draw only once)
  4. Levels and energy dice (add a d4 or upgrade a die per level). A campaign can fix the levels.
  5. Equipment: a weapon (only those you have the proficiency for) or your fists (+2 Unarmed), and a shield
  6. Magic: the spells you hold
  7. Extra points: 3 for stats and 3 for proficiencies
  8. Review, with a to-do list of what's missing
- **Character sheet**: stats, magic values, proficiencies, traits, weapon cards and spells. Roll your energy dice, click dice to spend them, and the cards show which actions you can still pay for. The Play tab (a draft) tracks a fight: health and wounds, the Constitution check for a wound over 20 (easier when someone tends to you), and your weapon in hand, sheathed or dropped.

## Where things are

| Path | What |
| --- | --- |
| `Documentation/Rules/` | The rules notes. The app bundles them for its Rules page (`src/logic/rulesDocs.ts`) |
| `Documentation/App TODO.md` | What's left to do |
| `src/data/json/` | The game data: weapons, spells, traits, backgrounds, creatures and enemy personalities (see below) |
| `src/data/` | The other rules as data: stats, proficiencies, species, numbers. Also the code that reads the JSON files |
| `src/logic/` | Dice costs and rolls, working out a character's numbers, saving. GM mode: `campaigns.ts`, `lobby.ts`, `homebrew.ts`, and `encounters.ts` (draft). The rules page: `markdown.ts` (a small renderer for the notes) and `rulesDocs.ts`. `migrate.ts` moves saves from the game's old name, and a campaign's old enemies into its homebrew |
| `src/components/` | The screens. Player: `StartScreen`, `PlayerHome`, `JoinLobby`, `PlayerLobbyBar`, `CampaignEncyclopedia`. GM: `GmHome`, `CampaignList`, `CampaignView` with its tabs (`CampaignCharacters`, `CampaignLore`, `CampaignEncounters`), `HostLobby`, `GmLobby`, and homebrew: `HomebrewList`, `HomebrewEditor`, `HomebrewEntryForm`, `AmountsEditor`. Rules: `RulesView`. Encounters (draft): `CampaignEncounters`, `EncounterEditor`, `CreatureCard` |

The data is copied from the rules notes in `Documentation/Rules`. When you change a rule there, change it in `src/data/` too. Placeholders for things that aren't decided yet (like starting stats) are marked in `src/data/rules.ts`. The Rules page shows the notes as they are, so it's always up to date after a build. Only `Documentation/Rules` is in the app; `World of Myrria` and `Campaigns` aren't.

## Game data files

Weapons, spells, traits, backgrounds, creatures and enemy personalities are JSON files in `src/data/json/`, built into the app. Edit one and the dev server reloads; run `npm run build` again for the static site. The GM's homebrew editor can also write these files for you: see [Homebrew](#homebrew).

| File | Each entry |
| --- | --- |
| `weapons.json` | `name`, `kind` (`"weapon"` or `"shield"`), `proficiency`, `hands` (1 or 2), `range` (`"close"`, `"reach"`, `"short"` or `"long"`), `actions`, and optional `notes` (a list of texts). Each action: `type` (`"action"` or `"reaction"`), `name`, `unlock`, `roll`, `perTurn` (a number or `"unlimited"`), `damage` (a number or `null`), `effect`. A `roll` is `{ "dice": "single", "min": 2 }` for 🎲 2+, `{ "dice": "combined", "min": 4 }` for 🎲🎲 4+, or `{ "dice": "combined", "opponentPlus": 1 }` for 🎲🎲 their roll +1. There must be a `"Fists"` card: it's what characters without a weapon fight with. |
| `spells.json` | `name`, `group` (where it's listed: its kind of magic, or `"Mixed"`), `needs` (e.g. `{ "Fire magic": 4 }`), `damage` (a number or `null`), `concentration` (`true` or `false`), `description`. Optional `cost`: leave it out and it's what the spell needs in magic, added up. |
| `traits.json` | `name`, `rarity` (`"common"`, `"uncommon"`, `"rare"`, `"legendary"` or `"curse"`), `description`, `effects` (the text players see). Optional: `mods` (e.g. `{ "Strength": 2, "Deception": -1 }`), `fixed` (held at a value, e.g. `{ "Deception": 0 }`), `bonusDice` (e.g. `[4]`), `gained` (`"earned"` or `"given"`; leave out for traits you pick). |
| `backgrounds.json` | `name`, `kind` (`"childhood"` or `"young adult"`), `description`, `mods` (e.g. `{ "Smithing": 5, "Crafting": 2 }`). The "+5 Smithing, +2 Crafting" text is made from `mods`. |
| `creatures.json` | For the GM's encounters. `name`, `description`, `health`, `dice` (its energy dice, e.g. `[4, 4]`), `stats` (e.g. `{ "Strength": 2, "Dexterity": 5 }`; a stat left out is 0). Optional: `proficiencies` (the ones it has, e.g. `{ "Swords": 3 }`), `weapon` and `shield` (names of cards in `weapons.json`; no weapon means Fists), `notes` (a list of texts), `personalities` (the names of the ones it can draw at random; leave it out or empty to draw from all of them). |
| `personalities.json` | Enemy personalities, for the GM: `name` and `description` (how to play that enemy). |

Names in `proficiency`, `needs`, `mods` and `fixed` must match the stats, magic values and proficiencies exactly, e.g. `"Thrown weapons"`. Every entry needs its own `name`.

When the app loads it checks every entry. A mistake doesn't break it: the mistakes are listed at the top of the page, a broken entry is left out, and an unknown name or field is ignored. Broken JSON (a missing comma, say) is different: the build stops and says where.

## Homebrew

A homebrew dataset is one JSON file holding weapons, spells, traits, backgrounds, creatures and enemy personalities, in the same form as the game's files. The GM makes and changes them under GM → Homebrew, in the browser:

- **Make one**: empty, or starting from a copy of all the game's data.
- **Edit entries** with a form, or as JSON. Mistakes show while you type, the same checks the game's files get. "Copy one of the game's…" starts from a game entry, to change it.
- **On top of the game's**: an entry with the same name as one of the game's takes its place, and the rest are added. Or tick "Leave the game's own out" to use only the dataset's.
- **Import** a dataset file, or one of the game's own files (like `traits.json`) into a dataset.
- **Export**: the dataset as one file, or each of the game's files with the dataset on top, written like the files in `src/data/json/`. Put one of those in that folder to make the change part of the game: entries the dataset doesn't change keep their exact text, so the change is easy to review.

A campaign picks one dataset in its settings. The lobby sends it to the players, so a character made for the campaign has its traits, weapons and so on, and keeps using it on its sheet. A GM's campaign screens and ready-to-go characters use it too. Its creatures and personalities are for the GM's encounters: players don't get them.

## GM mode and lobbies

A lobby runs in the GM's browser tab. Players connect to it directly, browser to browser (WebRTC, through the [PeerJS](https://peerjs.com) package).

- **Codes**: a lobby has a 5-letter code, like `HG2Y9`. Players type it, or open the GM's link (`…?join=HG2Y9`), which fills it in. A campaign's lobby opens under the same code each time, if it's free.
- **Introductions**: to find each other, the browsers use the free public PeerJS server (`0.peerjs.com`). It sees the lobby codes and the connection addresses, not the characters. After that, everything goes straight between the browsers. To use your own PeerJS server, change `PEER_OPTIONS` in `src/logic/lobby.ts`.
- **Characters**: a player's character stays on their device. While they're in the lobby, the GM sees it and every change to it, and the campaign keeps a copy (the last version the GM saw). If a player loses theirs, the GM can send that copy back from the lobby. The player chooses whether to save it.
- **Ready-to-go characters**: the GM gives one from the lobby. The player gets a new character of their own, marked as given in that campaign, so several players can each get one of the same. With the campaign's "own characters" setting off, players can only bring the ones they were given, and can't make new ones there.
- **What players get**: the campaign's name, its settings, its homebrew dataset (without its creatures and personalities), and the lore entries shown to them, never the secret parts or unshown entries. Changes reach them as soon as the GM saves.
- **Reloading**: a reload opens or joins the tab's lobby again. If the GM's tab closes, players see "Connection lost" and can rejoin once it's open again.
- **Hosting**: everyone needs to reach the app: that's the GitHub Pages address above. To try a change at home first, `npm run dev -- --host` makes it reachable from other devices on the same network, at the address it prints. The GM and the players must run the same version: after a change that touches lobbies, everyone reloads.

## Saved in the browser

| Key | What |
| --- | --- |
| `growth.characters` | Your characters |
| `growth.play`, `growth.play.magic`, `growth.play.weapon` | The Play tab: health and wounds, magic spent, and whether your weapon is in hand, sheathed or dropped |
| `growth.campaigns` | The GM's campaigns: settings, copies, ready-to-go characters, lore, enemies and encounters |
| `growth.homebrew` | The GM's homebrew datasets |
| `growth.homebrew.received` | Datasets a player got from a lobby, kept for their characters |
| `growth.player-name` | The name a player joins with |

The tab's lobby is kept in `sessionStorage` (`growth.lobby-session`) for reloads. Saves from when the game was called Tomes and Homes (`tomes-and-homes.*`) are moved to these keys the first time the app opens. Campaigns from before creatures were data had their own enemies: each one becomes a creature in the campaign's homebrew dataset (a new "<campaign> creatures" dataset if it had none), and the encounters use those.
