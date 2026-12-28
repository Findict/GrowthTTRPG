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

`npm test` checks the rules (fights, magic, characters, the inventory, downtime, trait drafts), that saves survive something broken in them or an older version, that files and lobbies keep the GM's secrets, and that the game's data and the links between the rules notes have no mistakes. The tests are in `tests`, in the same folders as what they test in `src`: `tests/logic/encounters/fight.test.ts` is for `src/logic/encounters/fight.ts`. Those of the rules follow the examples in `Documentation/Rules`: when a rule changes there, change its test too.

## What it does

- **Start**: Player or GM.
- **Rules**: at the top of every page. The notes from `Documentation/Rules`, starting at the Overview, with their links, and a search. Closing them goes back to where you were.
- **Atlas**: at the top of every page, or at `/atlas`. A globe of the world, Myrria: drag to turn it, scroll or pinch to zoom, and open a region, city or pin to read about it. Right-click a spot for its coordinates. "Cultures" colours the land by who lives there. See [The atlas](#the-atlas).
- **Player home**: buttons to make a character and to join a game, your characters in play (each says which campaign), your drafts below them (see [Drafts](#drafts)), and your rulesets: the Standard one, and those you loaded from a file or got by joining a campaign (see [Rulesets](#rulesets)). Open or delete any of them. In a lobby, a character in play in the campaign has a Bring button, a draft made with its rules has "Bring a copy" and "Start from it", one made with other rules or in play elsewhere has "Ask your GM", and an Encyclopedia tab shows the lore the GM shares.
- **Downtime** (player): while the GM has one going on, a Downtime button in the lobby bar shows the time units left for the character you brought, and what to spend them on. Most actions can go on for several time units: pick how many after clicking one. Explore a place, study something, train a proficiency (a check on one of its stats), ask a party member to tutor you (or tutor them), heal or treat wounds (yourself or someone else; resting heals only yourself), learn a spell (from something you studied, or a party member who knows it), and change your prepared spells. It stops by itself when there's nothing left to do, like at full health, or when something is found. Dice are rolled on your screen. Experience raises a proficiency when there's enough, and healing changes the health and wounds of the Play tab.
- **The end of a day** (player): when the GM ends the day, the Play tab is for resting: roll your energy dice once, use each on health (twice what it shows) or a wound, and change your prepared spells. What's once a day is back. Outside a lobby, "End the day" under Health does the same.
- **Joining a game**: the GM's lobby code, then bring a character in play there, bring a copy of a draft or start from one, make a new character, or play a ready-to-go one the GM gives you. A new character made in a lobby follows the campaign's ruleset, is in play there, and is kept as a draft too. A draft made with other rules, or a character in play in another campaign, needs the GM's yes: the player then gets a copy, in play in this campaign, without the traits, weapons, spells and backgrounds the campaign doesn't have. The one they had stays as it was.
- **GM**, three parts:
  - **Campaigns**: each in five tabs.
    - **Overview**: the lobby, the settings, the files, name and description. Settings: whether players can bring their own characters; what new characters start at (levels); how players get their traits (one of six draft modes, like draw 10 and pick 3, with its numbers and the chance of each rarity, and about how many of each rarity a player gets); the homebrew dataset it uses, and for each kind of data in it, whether to keep the game's own next to it ("Keep vanilla data"); and its ruleset, which those make ("Use the Standard rules", or load the rules from a file). Files: download the campaign's ruleset, homebrew or the whole campaign.
    - **Characters**: ready-to-go characters the GM makes, and copies of the ones players brought.
    - **Locations & lore**: entries the GM writes, each with a secret part. "Show players" puts one in their encyclopedia.
    - **Downtime**: places to explore (what they read, a location, the proficiencies that help, items found at a number of points, and the progress so far, kept between downtimes), planned downtimes (time units, places and things to study), and the things to study: the items and weapons in the data (the game's, and the campaign's homebrew) that can be studied, with who studied them. An item to find in a place can be one of these items or weapons: once found, the party can study it.
    - **Encounters** (a draft): encounters and their enemies. Each enemy is a creature (the game's, or the campaign's homebrew), with its own name (or a number, like "Goblin 2"), its own enemy personality (picked, or drawn from the ones its creature can draw) and its own changes to its numbers. Each creature shows its level (what its energy dice cost), and says so when it has more dice than that level allows; the encounter shows the levels together. Encounters stand in the GM's own order. The tab also lists the campaign's creatures and personalities.
  - **Host a lobby**: pick a campaign and open its lobby. The lobby shows who's in, the characters they brought, and gives them a ready-to-go character or a saved copy. It also gives the characters they brought things and traits in play (weapons, shields, armor, items, anything else you type, Obtainable traits and curses), takes things and lifts curses, and answers a player who asks for a reroll of their traits, or to bring a character made with other rules or in play elsewhere (it says what the copy would lose). Start a downtime there, from a plan or set up on the spot, and follow it: each character's time units left (give or take some), the places explored, and what everyone did. Ending it keeps the progress exploring and who studied what. "End the day" lets everyone in the campaign rest, also those who aren't in the lobby until later; not during a fight or a downtime. Fights are run there too: see [Running a fight](#running-a-fight).
  - **Homebrew**: datasets of your own weapons, armor, spells, traits, backgrounds, items, creatures and enemy personalities (see [Homebrew](#homebrew)).
  - The campaigns list also loads a campaign file, to move a campaign to another computer or bring back a saved one.
- **Creator**, in eight steps:
  1. Name and species. Outside a campaign, also the ruleset to make it with: the Standard one, or one you loaded
  2. Background: a childhood and a young adult one
  3. Traits, the way the ruleset says. Outside a campaign, draw again as often as you like. In a campaign's lobby, draw once (ask the GM for a reroll), and pick if the mode has a choice. Only Draft traits come up
  4. Energy dice (add a d4 or upgrade a die per level), for the levels the ruleset starts at: for a draft too, when you edit it. The level limits how many dice: a second from level 2, then from 5, 9, 14 and 20
  5. Extra points: 3 for stats and 3 for proficiencies
  6. Equipment: a weapon (only those you have the proficiency for) or your fists (+2 Unarmed), a shield and armor. Only those that can be picked at character creation, and no more weight than the character's Strength. Everyone also gets two primitive medical kits and a professional one, and what comes with their weapon (20 arrows with a bow, 20 bolts with a crossbow)
  7. Magic: the spells you know and have prepared: only those you have the proficiencies and the magic value for, and that can be picked at character creation
  8. Review, with a to-do list of what's missing
- **Character sheet**: stats, magic values, proficiencies, traits, weapon cards and spells. Roll your energy dice, click dice to spend them, and the cards show which actions you can still pay for. The Play tab (a draft feature) tracks a fight: health and wounds, the Constitution check for a wound over 20 (easier when someone tends to you), and your weapon in hand, sheathed or dropped. Spend dice there to charge up, and cast spells with the charge: each once per turn. The app works out how hard the spell is to resist. Severe wounds that aren't kept closed deal their damage by themselves when the turn ends. Saving throws can be rolled there too, and any other check by clicking the stat or proficiency. The Inventory tab lists everything the character has and what it weighs, of the most they can carry (their Strength). In play, equip and put away things there, drop them, or hand them to someone in the lobby. A draft character has Edit, and no Play tab. A character in play has Rename instead of Edit.

## Where things are

| Path | What |
| --- | --- |
| `Documentation/Rules/` | The rules notes. The app bundles them for its Rules page (`src/logic/rules/rulesDocs.ts`) |
| `Documentation/App TODO.md` | What's left to do |
| `atlas/` | The atlas's page (`index.html`), and the map it's made from (`Myrria.map`) |
| `public/atlas/` | The globe's images (the land, and the cultures) and borders, made by `scripts/atlas.ts` |
| `src/data/json/` | The game data: weapons, armor, spells, traits, backgrounds, items, creatures and enemy personalities (see below) |
| `src/data/` | The other rules as data: stats, proficiencies, species, numbers. Also the code that reads the JSON files, and `ids.ts` (the GUIDs) |
| `src/logic/` | What the app does, in the same areas as the screens. `character/`: a character's numbers, dice costs and rolls, extra points, the inventory and weight (`inventory.ts`), health and wounds, charging and concentration, saving (`storage.ts`), what dice can pay for (`paying.ts`), what characters and enemies can both do in a fight (`abilities.ts`), and the Play tab's state (`play.ts`: the turn, and what the GM sees and changes). `rulesets/`: `rulesets.ts` (what's in one, its hash, fitting a character to a campaign, and a player's saved ones) and `traitRules.ts` (the draft modes, drawing, and estimates). `campaign/`: `campaigns.ts`, and `exports.ts` (the ruleset, homebrew and campaign files). `homebrew/`. `lobby/`: `protocol.ts` (the messages, the codes and the connection settings), the GM's side (`host.ts` opens and closes it, `hostState.ts`, and `hostGiving.ts`, `hostFight.ts` and `hostDowntime.ts` by subject), the player's side (`join.ts`, `joinState.ts`, `bringing.ts` for characters, `receiving.ts` for what the GM gives, `joinFight.ts` and `joinDowntime.ts`), and getting back in after a reload (`session.ts`, `resume.ts`). `encounters/` (draft: `encounters.ts`, `fight.ts` for the one going on, and `initiative.ts`). `downtime/`: `downtime.ts` (the rules, and what the GM's browser keeps) and `downtimePlayer.ts` (a player's actions). `atlas/`: the globe (`healpix.ts` cuts it into squares, `camera.ts` is where you look from, `tiles.ts` picks the images, `globe.ts` draws them, `labels.ts` places the names). `rules/`: the notes for the Rules page, and `markdown.ts` (a small renderer for them). `shared/`: saving files, times, columns, `hash.ts` (SHA-256, and JSON written the same way each time) and `migrate.ts`, which moves saves from the game's old name, and a campaign's old enemies into its homebrew |
| `src/components/` | The screens, by area. `atlas/`: `AtlasPage`, with `GlobeView` and `PlaceDetails`. `home/`: `StartScreen`, `PlayerHome` and `GmHome`. `character/`: `CharacterSheet` and the parts the creator shows too (stats, the magic diamond, proficiencies, trait chips, weapon, armor and spell cards) and `InventoryTab`, with `creator/` (`CharacterCreator` and its steps) and `play/` (`PlayTab`, a draft: a component for each of its panels, and what they share in `context.ts`, made from `fighter.ts`, `playAbilities.ts` and `spending.ts`). `rulesets/`: `RulesetList` (a player's) and `TraitRulesEditor` (the draft mode). `campaign/`: `CampaignList`, `CampaignView` with its tabs (`CampaignCharacters`, `CampaignLore`), and `CampaignEncyclopedia`. `homebrew/`: `HomebrewList`, `HomebrewEditor`, `HomebrewEntryForm`. `lobby/`: `JoinLobby`, `PlayerLobbyBar`, `HostLobby`, `GmLobby` with `GiveMenu` (things and traits in play). `downtime/`: `CampaignDowntime`, `PlaceEditor` and `DowntimePlanEditor` (GM), `DowntimeHost` (the GM's lobby), `DowntimeView` (players). `encounters/` (draft): `CampaignEncounters`, `EncounterEditor`, `CreatureCard`, and `FightHost` (the GM's lobby) with `EnemyCard` and `FighterCard`. `rules/`: `RulesView`. `shared/`: small parts used everywhere, like `HelpButton` (the "?"), `InfoTip` (hover tips), `NameChips` and `AmountsEditor` |
| `src/styles/` | The app's styles, by area: `index.css` loads them in order, `base.css` first (the theme, boxes, buttons, forms, tabs and tips), then `character.css`, `creator.css`, `home.css` and the rest. Where two rules style the same thing just as specifically, the later file wins |

An import starts with `./` for a file in the same folder or below it, and with `@/` for anything else: `@/` is `src/`, set in `vite.config.ts` and `tsconfig.json`.

The data is copied from the rules notes in `Documentation/Rules`. When you change a rule there, change it in `src/data/` too. Placeholders for things that aren't decided yet (like starting stats) are marked in `src/data/rules.ts`. The Rules page shows the notes as they are, so it's always up to date after a build. Only `Documentation/Rules` is in the app; `World of Myrria` and `Campaigns` aren't.

## Game data files

Weapons, armor, spells, traits, backgrounds, items, creatures and enemy personalities are JSON files in `src/data/json/`, built into the app. Edit one and the dev server reloads; run `npm run build` again for the static site. The GM's homebrew editor can also write these files for you: see [Homebrew](#homebrew).

Every entry starts with its `id`, a GUID, and whatever uses it points to it by that: a creature to its weapon, a character to its traits. So its name can change without anything losing track. Never change or reuse an `id`. For a new entry, make one with `[guid]::NewGuid()` in PowerShell, or leave it out: the message at the top of the page then gives you one to add.

| File | Besides `id` and `name` |
| --- | --- |
| `weapons.json` | `kind` (`"weapon"` or `"shield"`), `proficiency`, `hands` (1 or 2), `range` (in meters), `weight` (left out: 1), `actions`, and optional `notes` (a list of texts), `bundle` (items that come with it at character creation, by their ids, e.g. `{ "5362afad-fb13-82eb-a005-fbfdbacd32b2": 20 }` for 20 arrows) and `ammo` (the id of the item its attacks use up). Each action: `type` (`"action"` or `"reaction"`), `name`, `unlock`, `roll`, `perTurn` (a number or `"unlimited"`), `damage` (a number or `null`), `effect`, and optional `ammo` (how many it uses up; left out: 1 when it deals damage, or else none). A `roll` is `{ "dice": "single", "min": 2 }` for 🎲 2+, `{ "dice": "combined", "min": 4 }` for 🎲🎲 4+, or `{ "dice": "combined", "opponentPlus": 1 }` for 🎲🎲 their roll +1. There must be a `"Fists"` card: it's what characters without a weapon fight with. Optional, to make it a weapon to study in downtime: `study` (see `items.json`), and `"hidden": true` on the actions that studying it unlocks. Players see a hidden action only once their character studied the card; until then the card says "It looks like there is more to learn…". Optional `"start": false`: it can't be picked at character creation, only had in play (left out, it can). |
| `armors.json` | `type` (`"light"`, `"medium"` or `"heavy"`), `weight`, and optional `description`. Optional `points`: how much damage it takes off a hit; leave it out and it's what's usual for its type. Optional `"start": false`: it can't be picked at character creation, only had in play (left out, it can). |
| `spells.json` | `group` (where it's listed: its kind of magic, or `"Mixed"`), `needs` (e.g. `{ "Fire magic": 4 }`; the magic value it's cast with also has to be at least the cost, which doesn't have to be written), `damage` (a number or `null`), `concentration` (`true` or `false`), `description`. Optional `cost`: leave it out and it's what the spell needs in magic, added up. Optional `learnTime`: the time units it takes to learn in downtime; leave it out and it's 1.75 × the cost, rounded, at least 2. Optional `save`, the saving throw that resists it: `stat` (e.g. `"Dexterity"`), and optional `difficulty` (what's added to the d20 besides the spell's roll; left out, it's -10, from cost 5 it's -8 and from 9 it's -6) and `half` (`true`: passing still takes half the damage). Without `save`, it can't be resisted. Optional `range`: in meters, 0 for only yourself. Optional `curse`: the id of a trait with the Curse flag, that whoever doesn't resist the spell gets. Optional `"start": false`: it can't be picked at character creation, only learned in play (left out, it can). |
| `traits.json` | `rarity` (`"common"`, `"uncommon"`, `"rare"`, `"epic"` or `"legendary"`), `description`, `effects` (the text players see). Optional: `mods` (e.g. `{ "Strength": 2, "Deception": -1 }`), `fixed` (held at a value, e.g. `{ "Deception": 0 }`), `bonusDice` (e.g. `[4]`), `flags`: any of `"draft"` (can come up at character creation), `"obtainable"` (the GM can give it in play) and `"curse"` (wholly negative, and can be lifted). Leave `flags` out for `["draft"]`. Older files' `gained` and `"curse"` rarity still read: a curse is a Common trait with `["obtainable", "curse"]`. |
| `backgrounds.json` | `kind` (`"childhood"` or `"young adult"`), `description`, `mods` (e.g. `{ "Smithing": 5, "Crafting": 2 }`). The "+5 Smithing, +2 Crafting" text is made from `mods`. |
| `items.json` | `weight` (most things: 0), optional `description` (what players read), optional `medicine` (for a medical kit: how much easier it makes the Medicine check it's used up for), and optional `study`, to make it something to study in downtime: `check` (a stat, magic value or proficiency), and optional `easier` (taken off the check; below 0 makes it harder), `reward` (a text players read when they pass), `experience` (e.g. `{ "History": 10 }`), `spells` (the ids of spells they can learn from it), `secret` (for the GM only: players never get it). A study must give something: a reward, experience or spells. |
| `creatures.json` | For the GM's encounters. `description`, `health`, `dice` (its energy dice, e.g. `[4, 4]`; what they cost is its level, and more dice than that level allows is reported as a mistake, though it can still be used), `stats` (e.g. `{ "Strength": 2, "Dexterity": 5 }`; a stat left out is 0). Optional: `armor` (points), `proficiencies` (the ones it has, e.g. `{ "Swords": 3 }`), `weapon` and `shield` (the ids of cards in `weapons.json`; no weapon means Fists), `notes` (a list of texts), `personalities` (the ids of the ones it can draw at random; leave it out or empty to draw from all of them). |
| `personalities.json` | Enemy personalities, for the GM: `description` (how to play that enemy). |

Names in `proficiency`, `needs`, `mods` and `fixed` must match the stats, magic values and proficiencies exactly, e.g. `"Thrown weapons"`. Where an entry points to another one, its name works too, for files written by hand: it's looked up when the file is read, so it breaks when that one is renamed.

When the app loads it checks every entry. A mistake doesn't break it: the mistakes are listed at the top of the page, a broken entry is left out, and an unknown name or field is ignored. Broken JSON (a missing comma, say) is different: the build stops and says where.

## The atlas

A page of its own at `/atlas`, with a globe you can turn and zoom (a prototype). A link to a place can be shared: `/atlas/#marland`.

The globe is covered by 12 square images of the same area: 4 around the north pole, 4 around the equator and 4 around the south pole. That way nothing is stretched out near the poles, like on a flat map. Closer by, each square splits into 4 with more detail, four times: from 12 images of 512 × 512 pixels to 3,072. Some areas go on from there (see below). Together they're about 220 MB, and only the ones in view are loaded. (Astronomers call this layout HEALPix.)

**Places** are in `src/data/json/atlas.json`:

- `id`: also in the address, so lowercase letters and dashes
- `kind`: `"continent"`, `"region"`, `"area"` (a valley, say: only a name, from closer by), `"city"`, `"village"` (a pin that only shows from very close), `"ocean"` (its name shows from far away), `"water"` (a river or bay) or `"place"` (a pin, shown closer by)
- `name`, `summary`, and `lat` and `lon` (degrees north and east; south and west are below 0). Right-click a spot on the globe to copy them
- `size`, for a city or village: how many kilometres across it is drawn. Its streets are made up from its `id`. Veldhaven and Saelith are only there to test this. Veldhaven also has a harbour of its own, which changes the coast around it: `scripts/atlas/veldhaven.ts`
- `style`, for a city or village: who built it. `"orian"` (a rough rectangle of narrow streets, with a wall around the old city) or `"harland"` (round, in cells like a honeycomb; a draft), `"village"` (a village of the Nord) or `"storholm"` (only for Storholm, which has a lake and a file of its own: `scripts/atlas/storholm.ts`)
- `icon`, for a city, village or place: the drawing on its pin. `capital`, `city`, `port`, `village`, `peak`, `lake`, `island`, `castle`, `ruin`, `temple`, `cave`, `lighthouse` or `camp`. A new one needs a drawing in `src/components/atlas/PlaceIcon.vue`
- `facts`: shown as they are, e.g. `{ "Height": "2,100 m" }`
- Optional `in`: the `id` of what it's part of
- Optional `note`: the name of a note in `Documentation/Rules`. What's written there is shown with the place

**Cultures** are in `src/data/json/cultures.json`:

- `id`, `name`, `lat` and `lon`, as for places
- `color`: of their land, with "Cultures" on
- `lives`: the regions they live in, with how much of that region's land is theirs, in percent
- Optional `species`, as it's shown, and `note`, the name of its rules note. Left out: the rules don't have it yet, and the atlas says so
- Optional `ground`: what their land looks like, instead of what the map's climate makes of it. `"lush"` (green plains and forests), `"savanna"`, `"desert"`, `"tropical"` (rainforest and plains of tall grass) or one of the parts of the Highlands: `"scars"` (moor with deep, wide chasms), `"peaks"` (snow), `"ridges"` (rock), `"pines"` (forests on the slopes), `"cliffs"` (flat steps with cliffs) or `"glens"` (green valleys)
- Optional `forest`: more forest than their land would have by itself, or less, from -1 to 1. Most differences are small, such as 0.2

After changing a `name`, `color`, `ground` or `forest`, make the images again.

**Measuring**: right-click a spot and choose "Measure from here" for the distance and travel time to other points. How fast people travel is in `src/data/json/travel.json`: `kmPerDay`, and `hoursPerDay` for how long they're moving (for trips of less than a day). The rules don't have travel yet, so these are common medieval speeds.

**Heights** are lines for every 200 metres, from `public/atlas/heights.json`. They come from the same mountains as the images, but only show what's larger than a few kilometres.

**Closer images** are for the areas in `src/data/json/atlas-details.json`. The whole globe has levels 0 to 4, where a pixel is about 80 m. Every level after that is twice as close: 20 m at level 6, 5 m at level 8, 1.2 m at level 10. Each area has:

- `name`: only for you
- `level`: how close it goes
- `outline`: its corners, as `[north, east]` in degrees. All of it gets images, and every level has 4 times as many
- Or `around`: the `id` of a place. Only what's near it gets images. With `across`: at least that many kilometres
- Or `along`: the `id` of a path, `across` kilometres wide

**Paths** are in `src/data/json/atlas-paths.json`. Each has an `id`, a `name`, and `through`: the places it goes to, in order, by `id` or as `[north, east]`. The rest is found by the app: the easiest way there over the real hills and rivers, with a bridge where it crosses water (`scripts/atlas/roads.ts`). To do that after changing `through`, or the land:

```powershell
npm run atlas -- --paths
```

A path can also go to another one: with that path's `id` in `through`, it ends wherever the other is nearest. Its `surface` is `stone` for a main road, with bridges of stone, or `dirt`. With `wide`, it's that many metres wide.

The same command finds where people live around the paths, and keeps that in `src/data/json/atlas-settlements.json`: farms, hamlets, mills, fishers and lodges, with their tracks (`scripts/atlas/settle.ts` has how many of each, and what they need). Then make the images again. All of those, villages and bridges are drawn in `scripts/atlas/nord.ts`. A village's `layout` in `atlas.json` is what it's built around: `road`, `river` or `green`.

The world is 4,000 km around, a tenth of the Earth: `KM_AROUND` in `src/logic/atlas/healpix.ts`. That makes a pixel of the map about 2 km. The closer images make up what it doesn't have: smaller bends in the coast and rivers, hills, beaches, trees. How that's done is in `scripts/atlas/detail.ts`, and the cities in `scripts/atlas/city.ts`, with a file for each style. A city can also change the water and the land it's on: Storholm (`scripts/atlas/storholm.ts`) has a mountain and a lake of its own (`RAISE` and `RESHAPE`). Cities are seen at an angle: what's higher is drawn further north, so you see roofs and walls. Make the images again after changing an area or a city. For one area that already has them, add its name, which is much faster:

```powershell
npm run atlas -- veldhaven
```

Forests grow in hills, along wet coasts and on riverbanks. The wide valleys of large rivers are open, and dry land only has green along its rivers. That's `plantForests` in `scripts/atlas.ts`.

The map only has large rivers, lakes and islands. The rest is in `scripts/atlas/terrain.ts`: mountains, and islands with room for about a hundred people (`WATERS` has where those are, and how many). `RANGES` has the mountain ranges we added ourselves. One with `passes` is broken up: separate groups of peaks, with low, open land at each pass. None of it is random from one time to the next.

**Plains and forests** have slow hills, about 15 km from one to the next, and go down to their rivers from far away. Only mountains and the Highlands are rough (`withHills` in `scripts/atlas/terrain.ts`): there, rivers do run in deep valleys.

**Water** only runs down: `scripts/atlas/rivers.ts` makes all rivers and lakes as one network, over the land with its mountains. The map's own rivers keep their course, also where the land is in the way, unless that's a mountain range: then they begin behind it. Small rivers go where rain would run down, and lakes are where it would stand, each with one way out. How wide a river is comes from how much rain falls on the land it drains (`halfOf`), so rivers get wider on their way. They never cross, and meander where the land is flat. Where one comes down a lot at once there's a waterfall, most of all in the young river between Manchin and Junggo. A large river over low land splits up into a delta: its arms share the water it had (`delta`). Every time the images are made, `audit` checks all of it, and says where water does something it can't.

**Borders** between regions, and the outlines of the cultures, don't stay quite where the map has them. They move up to about 25 km, to the nearest river, ridge or edge of the Highlands (`scripts/atlas/borders.ts`): first the regions, then the cultures. The rugged land in the south of the Highlands is always part of them, however the borders move. Where a border still makes a strange turn, give it a course in `COURSES` (`scripts/atlas.ts`): a few points it goes through, and in between it finds the rivers and ridges. Then only the borders and cultures have to be made again, not the land:

```powershell
npm run atlas -- --borders
```

After changing the land, `npm run atlas -- --shares` also shows how much of each region is whose, for `lives` in `cultures.json`.

**The images** are made from `atlas/Myrria.map`, a save of [Azgaar's Fantasy Map Generator](https://azgaar.github.io/Fantasy-Map-Generator/). After changing the map, make them again (it takes about 90 minutes, and needs Node.js 24 or newer). Save it with the generator's Cultures and Borders layers on, or their outlines aren't in the file. All land in the far north is drawn as the Arctic Front, 1.7 times as wide as it is on the map:

```powershell
npm run atlas
```

To use your own art, replace the files in `public/atlas/tiles` (the land) or `public/atlas/cultures` (see-through where nobody lives, and only up to level 3: closer by, that one is stretched): `<level>/<face>-<x>-<y>`, as `.jpg` for the land and `.png` for the cultures, with `x` and `y` counted from the square's south corner. `npm run atlas` writes over them.

## Homebrew

A homebrew dataset is one JSON file holding weapons, armor, spells, traits, backgrounds, items, creatures and enemy personalities, in the same form as the game's files. The GM makes and changes them under GM → Homebrew, in the browser:

- **Make one**: empty, or starting from a copy of all the game's data.
- **Edit entries** with a form, or as JSON. Mistakes show while you type, the same checks the game's files get. "Copy one of the game's…" starts from a game entry, and Copy next to an entry of your own starts from that. A copy is an entry of its own, with a new `id`: a better goblin comes next to the Goblin.
- **Can be picked at character creation**: a checkbox on weapons, shields, armor and spells. Unticked, it's only had or learned in play (`"start": false`).
- **Rename** whatever you like: characters, encounters, places and other entries that use it follow, since they go by `id`.
- **Next to the game's, or instead of them**: each campaign decides, so two campaigns can use the same dataset in different ways. "Keep vanilla data", under the dataset in a campaign's settings, has a checkbox for each kind of data the dataset has. Ticked: the game's own stay, next to the dataset's. Unticked: only the dataset's are used. (Fists always stay.) The campaign's settings hold the unticked ones in `replaces` (e.g. `["items"]`), in its files too.
- **Change one of the game's own**: start a dataset from a copy of all the game's data. The entries in it have the same `id` as the game's, so they take their place, renamed or not.
- **Import** a dataset file, or one of the game's own files (like `traits.json`) into a dataset. An entry takes the place of the one with the same `id`, and the rest are added. Older files and ones written by hand have no ids: each entry gets the one that belongs to its name, so it still takes the place of the one it did.
- **Export**: the dataset as one file, or each of the game's files with the dataset in it, written like the files in `src/data/json/` (untick "Keep vanilla data" there for only the dataset's entries). Put one of those in that folder to make the change part of the game: entries the dataset doesn't change keep their exact text, so the change is easy to review.

A campaign picks one dataset in its settings. The lobby sends it to the players, so a character made for the campaign has its traits, weapons and so on, and keeps using it on its sheet. A GM's campaign screens and ready-to-go characters use it too. Its creatures and personalities are for the GM's encounters, and the `secret` of what can be studied is for the GM too: players don't get them.

## Rulesets

A ruleset is what decides how a character is made: the starting levels, how traits are handed out (the draft mode and its numbers), and the part of the homebrew you can get at character creation: Draft traits, backgrounds, and the weapons, armor and spells that can be picked at the start, and for each kind whether the game's own is kept. The homebrew items that come with those weapons are in it too. Creatures, personalities, other items and traits, and what studying gives aren't part of it. A campaign's settings and homebrew make its ruleset.

- **Hash**: each ruleset has a SHA-256 hash of its contents, written the same way each time (keys sorted, entries sorted by name). The same rules always give the same hash, whatever the campaign is called or the order entries were made in, and the numbers of draft modes that aren't used don't count. The game's own data doesn't count either, so app updates don't change it, and neither do ids: two people who write the same trait get the same hash. (Whether an entry takes the place of one of the game's does count.)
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

## Running a fight

A draft feature. In the GM's lobby, start one of the campaign's encounters. Pick which of its enemies are in it (the others can come in later), and which side has the initiative first: a side that surprises the other has it.

- **Turns**: "New turn" rolls every enemy's energy dice, and tells the players to roll theirs.
- **Initiative**: the side that has it can act; the other side can only react, or attack back with one action after being attacked. It moves by itself: to a side that stops an attack, and away from one that passes or is out of dice, once everyone has rolled. Players pass on their Play tab. The GM passes for the enemies, and can set it by hand.
- **Enemies**: a card each, with health, dice, personality, and what it can do. Every action shows the dice that can pay for it; click some to use it. An attack can then be aimed at a character: the player sees it with the reactions that can stop it, and uses one or takes the hit. The answer shows on the card. Any enemy can leave the fight.
- **Enemies at 0 health** are down, with a wound and severe wounds that work as they do for characters. When they all are, the app offers to end the fight.
- **Hitting an enemy**: players aim their attacks and spells at an enemy, and see what came of it. When the enemy can still parry or dodge, the attack waits on top of the fight for you. Otherwise it lands by itself, and a spell's saving throw is rolled. By hand: pick what a player used this turn, or type in the damage and their roll.
- **Treating wounds**: players pick whose wound they treat. When the Medicine check passes, it comes off on that player's device.
- **When a turn ends**: severe wounds that weren't kept closed deal their damage, and a Constitution check that was due is rolled, on each player's device.
- **Characters**: health, wounds, dice, charge, spells held and what they used this turn, as it happens. The GM can hit, heal, treat severe wounds, land a killing blow or put someone back to full health. The player's app makes the change and lists it, and either of them can undo it. Without a fight going on, the characters are there too.
- **Dice and rolls**: next to the lobby (above it on a small screen) are everyone's energy dice, and a log of every roll by players and enemies: dice and what they were used for, checks, saving throws and downtime. The log is kept until the tab is closed.
- **Kept**: the fight is part of the campaign, so a reload doesn't lose it. Ending it drops the enemies; the characters keep their health and wounds. Give experience as you end it: tick what each character used.

## Drafts

A player's characters are either in play in a campaign, or drafts. A draft is a template: it isn't in play anywhere.

- **Made outside a campaign**: every character is a draft. In a lobby, a new character is in play in the campaign, and a draft of it is kept too, made with the campaign's ruleset and its data.
- **Edit a draft** as you like: in the creator, with its ruleset, which also fixes its levels. A draft has no Play tab, and can't be brought to a lobby as it is.
- **In a campaign's lobby**, a draft made with its ruleset (when players can bring their own) can be used two ways. "Bring a copy": a copy, in play in the campaign, is brought. "Start from it": the creator opens, filled in from the draft, its traits counting as the draw. Saving makes a character in play and a new draft, like any character made in a lobby. Either way the draft stays as it was. A draft made with other rules goes through the GM, as "Ask your GM".
- **In play**: tagged with the campaign (`campaign`). Only the name can change, with Rename, and what it holds, wears and carries, in the Inventory tab: playing (downtime, the Play tab) and what the GM gives change the rest. Its levels stay as they are, for now: how characters gain levels isn't decided yet.
- **Older saves**: characters saved before drafts are drafts, with the Standard ruleset.

## GM mode and lobbies

A lobby runs in the GM's browser tab. Players connect to it directly, browser to browser (WebRTC, through the [PeerJS](https://peerjs.com) package).

- **Codes**: a lobby has a 5-letter code, like `HG2Y9`. Players type it, or open the GM's link (`…?join=HG2Y9`), which fills it in. A campaign's lobby opens under the same code each time, if it's free.
- **Introductions**: to find each other, the browsers use the free public PeerJS server (`0.peerjs.com`). It sees the lobby codes and the connection addresses, not the characters. After that, everything goes straight between the browsers. To use your own PeerJS server, change `PEER_OPTIONS` in `src/logic/lobby/protocol.ts`.
- **Characters**: a player's character stays on their device. While they're in the lobby, the GM sees it and every change to it, and the campaign keeps a copy (the last version the GM saw). If a player loses theirs, the GM can send that copy back from the lobby. The player chooses whether to save it.
- **Ready-to-go characters**: the GM gives one from the lobby. The player gets a new character of their own, marked as given in that campaign, so several players can each get one of the same. With the campaign's "own characters" setting off, players can only bring the ones they were given, and can't make new ones there.
- **What players get**: the campaign's name, its settings, its homebrew dataset (without its creatures and personalities), and the lore entries shown to them, never the secret parts or unshown entries. In a downtime: its places and things to study (never the GM's own notes; what a thing gives, and a weapon's hidden actions, only once they've studied it), the items found so far, the party's time units, proficiencies and known spells (for tutoring and learning), and the log. Changes reach them as soon as the GM saves.
- **Reloading**: a reload opens or joins the tab's lobby again. A player whose connection drops gets back in by themselves, also after the GM reloads: the app keeps trying for 15 minutes. After that there's a Rejoin button.
- **Hosting**: everyone needs to reach the app: that's the GitHub Pages address above. To try a change at home first, `npm run dev -- --host` makes it reachable from other devices on the same network, at the address it prints. The GM and the players must run the same version: after a change that touches lobbies (like 0.1.13, where characters and data go by id), everyone reloads.

## Saved in the browser

| Key | What |
| --- | --- |
| `growth.characters` | Your characters, in play and drafts, with the experience and spells they got in downtime (`experience`, `gained`, `known`, `learning`, and the weapons they studied, `studiedWeapons`), and what they have with them (`inventory`; `startGear` is the equipment they were made with, once it changed) |
| `growth.play`, `growth.play.magic`, `growth.play.weapon` | The Play tab: health and wounds, magic spent, and whether your weapon is in hand, or dropped |
| `growth.play.lucky`, `growth.play.day` | Whether today's Lucky reroll is used, and the last day that ended for each character, so they rest for it once |
| `growth.campaigns` | The GM's campaigns: settings, copies, ready-to-go characters, lore, enemies and encounters, the fight going on, downtime (places, plans, who studied what, and the one going on), and the last day that ended |
| `growth.downtime.done` | A player's results from others in downtime (a tutor's roll, healing) that were put on their character already, so a reload doesn't do it twice |
| `growth.homebrew` | The GM's homebrew datasets |
| `growth.homebrew.received` | Datasets a player got from a lobby, kept for their characters, and the homebrew of their rulesets |
| `growth.rulesets` | A player's rulesets: loaded from a file, or of a campaign they joined |
| `growth.unreadable.…` | What couldn't be read from one of the others, just as it was, until you remove it at the top of the page. Everything saved goes through `src/logic/shared/saved.ts` |
| `growth.player-name` | The name a player joins with |

The tab's lobby is kept in `sessionStorage` (`growth.lobby-session`) for reloads, and so is the GM's log of rolls (`growth.lobby-rolls`). Saves from when the game was called Tomes and Homes (`tomes-and-homes.*`) are moved to these keys the first time the app opens. Campaigns from before creatures were data had their own enemies: each one becomes a creature in the campaign's homebrew dataset (a new "<campaign> creatures" dataset if it had none), and the encounters use those. In saves and files from before 0.1.13 everything goes by name, and a dataset says itself whether it's used instead of the game's data. Names become the ids that belong to them (always the same id for the same name, so it works out the same in every browser), and what the dataset said moves to the campaigns that use it.
