# Character creator

A Vue app for making and tracking Tomes and Homes characters, and for running a game: a GM opens a lobby for a campaign, and players join it from their own devices. Everything is saved in the browser. There's no server of its own: lobbies connect the browsers directly (see [GM mode and lobbies](#gm-mode-and-lobbies)).

## Run it

You need [Node.js](https://nodejs.org). In this folder:

```powershell
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

`npm run build` makes a static site in `dist/` that can be hosted anywhere.

## What it does

- **Start**: Player or GM.
- **Player home**: buttons to make a character and to join a game, and your saved characters (open or delete them). In a lobby, each character has a Bring button, and an Encyclopedia tab shows the lore the GM shares.
- **Joining a game**: the GM's lobby code, then bring a saved character or make a new one, or play a ready-to-go one the GM gives you.
- **GM**: campaigns, each in four tabs:
  - **Overview**: the lobby, the settings (whether players can bring their own characters), name and description.
  - **Characters**: ready-to-go characters the GM makes, and copies of the ones players brought.
  - **Locations & lore**: entries the GM writes, each with a secret part. "Show players" puts one in their encyclopedia.
  - **Encounters** (a draft): enemies, which are cut-down characters, and encounters that use them.
- **Lobby** (GM): who's in, the characters they brought, and giving them a ready-to-go character or a saved copy.
- **Creator**, in eight steps:
  1. Name and species
  2. Background: a childhood and a young adult one
  3. Traits: draw 10 and pick 3, or pick from all of them
  4. Levels and energy dice (add a d4 or upgrade a die per level)
  5. Equipment: a weapon (only those you have the proficiency for) or your fists, and a shield
  6. Magic: the spells you hold
  7. Extra points: 3 for stats and 3 for proficiencies (2 more stat points without a weapon)
  8. Review, with a to-do list of what's missing
- **Character sheet**: stats, magic values, proficiencies, traits, weapon cards and spells. Roll your energy dice, click dice to spend them, and the cards show which actions you can still pay for. The Play tab (a draft) tracks a fight.

## Where things are

| Path | What |
| --- | --- |
| `src/data/json/` | The game data: weapons, spells, traits and backgrounds (see below) |
| `src/data/` | The other rules as data: stats, proficiencies, species, numbers. Also the code that reads the JSON files |
| `src/logic/` | Dice costs and rolls, working out a character's numbers, saving. GM mode: `campaigns.ts`, `lobby.ts`, and `encounters.ts` (draft) |
| `src/components/` | The screens. Player: `StartScreen`, `PlayerHome`, `JoinLobby`, `PlayerLobbyBar`, `CampaignEncyclopedia`. GM: `GmHome`, `CampaignView` with its tabs (`CampaignCharacters`, `CampaignLore`, `CampaignEncounters`), `GmLobby`. Encounters (draft): `CampaignEncounters`, `EncounterEditor`, `EnemyEditor` |

The data is copied from the rules notes in `Tomes and Homes/Rules`. When you change a rule there, change it in `src/data/` too. Placeholders for things that aren't decided yet (like starting stats) are marked in `src/data/rules.ts`.

## Game data files

Weapons, spells, traits and backgrounds are JSON files in `src/data/json/`, built into the app. Edit one and the dev server reloads; run `npm run build` again for the static site.

| File | Each entry |
| --- | --- |
| `weapons.json` | `name`, `kind` (`"weapon"` or `"shield"`), `proficiency`, `hands` (1 or 2), `range` (`"close"`, `"reach"`, `"short"` or `"long"`), `actions`, and optional `notes` (a list of texts). Each action: `type` (`"action"` or `"reaction"`), `name`, `unlock`, `roll`, `perTurn` (a number or `"unlimited"`), `damage` (a number or `null`), `effect`. A `roll` is `{ "dice": "single", "min": 2 }` for 🎲 2+, `{ "dice": "combined", "min": 4 }` for 🎲🎲 4+, or `{ "dice": "combined", "opponentPlus": 1 }` for 🎲🎲 their roll +1. There must be a `"Fists"` card: it's what characters without a weapon fight with. |
| `spells.json` | `name`, `group` (where it's listed: its kind of magic, or `"Mixed"`), `needs` (e.g. `{ "Fire magic": 4 }`), `damage` (a number or `null`), `concentration` (`true` or `false`), `description`. Optional `cost`: leave it out and it's what the spell needs in magic, added up. |
| `traits.json` | `name`, `rarity` (`"common"`, `"uncommon"`, `"rare"`, `"legendary"` or `"curse"`), `description`, `effects` (the text players see). Optional: `mods` (e.g. `{ "Strength": 2, "Deception": -1 }`), `fixed` (held at a value, e.g. `{ "Deception": 0 }`), `bonusDice` (e.g. `[4]`), `gained` (`"earned"` or `"given"`; leave out for traits you pick). |
| `backgrounds.json` | `name`, `kind` (`"childhood"` or `"young adult"`), `description`, `mods` (e.g. `{ "Smithing": 5, "Crafting": 2 }`). The "+5 Smithing, +2 Crafting" text is made from `mods`. |

Names in `proficiency`, `needs`, `mods` and `fixed` must match the stats, magic values and proficiencies exactly, e.g. `"Thrown weapons"`. Every entry needs its own `name`.

When the app loads it checks every entry. A mistake doesn't break it: the mistakes are listed at the top of the page, a broken entry is left out, and an unknown name or field is ignored. Broken JSON (a missing comma, say) is different: the build stops and says where.

## GM mode and lobbies

A lobby runs in the GM's browser tab. Players connect to it directly, browser to browser (WebRTC, through the [PeerJS](https://peerjs.com) package).

- **Codes**: a lobby has a 5-letter code, like `HG2Y9`. Players type it, or open the GM's link (`…?join=HG2Y9`), which fills it in. A campaign's lobby opens under the same code each time, if it's free.
- **Introductions**: to find each other, the browsers use the free public PeerJS server (`0.peerjs.com`). It sees the lobby codes and the connection addresses, not the characters. After that, everything goes straight between the browsers. To use your own PeerJS server, change `PEER_OPTIONS` in `src/logic/lobby.ts`.
- **Characters**: a player's character stays on their device. While they're in the lobby, the GM sees it and every change to it, and the campaign keeps a copy (the last version the GM saw). If a player loses theirs, the GM can send that copy back from the lobby. The player chooses whether to save it.
- **Ready-to-go characters**: the GM gives one from the lobby. The player gets a new character of their own, marked as given in that campaign, so several players can each get one of the same. With the campaign's "own characters" setting off, players can only bring the ones they were given, and can't make new ones there.
- **Encyclopedia**: the lobby sends players the campaign's name, its settings and the lore entries shown to them, never the secret parts or unshown entries. Changes reach them as soon as the GM saves.
- **Reloading**: a reload opens or joins the tab's lobby again. If the GM's tab closes, players see "Connection lost" and can rejoin once it's open again.
- **Hosting**: everyone needs to reach the app. Build it (`npm run build`) and put `dist/` on any static host. To try it at home instead, `npm run dev -- --host` makes it reachable from other devices on the same network, at the address it prints. The GM and the players must run the same version: after a change that touches lobbies, everyone reloads.

Saved in the browser: `tomes-and-homes.campaigns` (the GM's campaigns: copies, ready-to-go characters, lore, enemies and encounters) and `tomes-and-homes.player-name`. The tab's lobby is kept in `sessionStorage` for reloads.

## Note on Obsidian

`npm install` creates a `node_modules` folder with thousands of files. This vault shows all file types, so Obsidian will list them, and your sync may try to upload them. If that gets in the way, exclude `node_modules` from sync, or keep this project outside the vault.
