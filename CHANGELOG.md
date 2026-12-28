# Changelog

What changed in Growth, newest first: the app, and the rules notes it follows.

Versions are `major.minor.build`. A new minor version is a milestone, and the builds after it work towards the next one: 0.1.X is prototyping, 0.2.0 is the first playtest, and nothing is set in stone before 1.0. For a new version, add a section at the top with its number and date, sorted into Added, Changed, Fixed and Removed, and set the same number as `version` in `package.json`. The layout follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.1.16 - Unreleased

### Added
- **Sword Valley** in the atlas, between the Highlands and the mountains of Norge: an old stone road from its north end to the south, over eight stone bridges, and dirt roads to the villages that aren't on it. Its nine villages all differ in size: some are on the road, some on the river and some up in the woods. In between are 57 farms, hamlets, mills, fishers' huts and lodges, more of them in one stretch than in the next. A first try at smaller places.
- **Storholm** in the atlas, where the Sword River begins: a city of the Nord in the side of a mountain, on five terraces between rugged cliffs, with a ramp for carts up to the third. The river springs from the rock at the top, next to a tall white tower. It parts around the temple's island and for the mills, two brooks from the cliffs join it, and all of it comes together in the lake at the foot: eleven waterfalls. A wide stone road goes there.
- **Closer images of the whole globe** in the atlas: anywhere, you can zoom in four times as far as before.

### Changed
- The open ocean in the atlas has wide, soft patches instead of thin, light lines.
- The border between Harland and Axon Norte runs straight over the hills in the west and on to the high mountains, without a detour to the north, and whose land it is follows it.
- The ice around the Arctic Front has a more natural edge, and forests close by don't stand in rows any more.
- In the atlas, the edges of forests along smaller rivers aren't straight any more. Forests thin out into groups of trees and greener grass, instead of stopping at a line. There are no cracks in the land between two rivers any more either.

## 0.1.15 - 2026-12-27

Mechanical polishing: the rules that come up in the first fight or right after it. And the atlas, a globe of the world. Everyone in a lobby needs this version.

### Added
- **The end of a day**: the GM ends it from the lobby, and everyone rests. Players roll their energy dice once, and use each die for twice as much health, or to take that much off a wound. What's once a day, like Lucky, is back, and prepared spells can be changed. Characters who weren't there rest when they're back in the lobby. Outside a lobby, there's a button for it on the Play tab.
- **Armor works**: each point takes 1 off a hit, but at least 1 damage gets through. Attacks that ignore armor, or make it count less for the rest of the fight, do so by themselves. It counts against spells too. You can't dodge in heavy armor. Creatures can have armor, and the GM can change it for each enemy in an encounter.
- **Ranges in meters** on the weapon cards, in place of names like Close and Long, and a range for every spell (a first draft). Homebrew spells can have one too. Older homebrew files still read.
- **Experience after a fight**: when the GM ends one, the app suggests 5 for every level of the enemies. The GM ticks what each character used, and it's divided over that.
- **The version** is at the bottom left of the page, so everyone in a lobby can check they have the same one.
- **A log of every roll** for the GM, next to the lobby on a computer: energy dice, what they were used for and what came of it, checks, saving throws and downtime, by players and enemies. What someone takes back is crossed out. On a small screen it's folded up.
- **Everyone's energy dice** at a glance for the GM: the players' and the enemies', with how many each side has left.
- **Spells can put a curse on someone** who doesn't resist it. None of the game's spells does yet; homebrew spells can. Enemies can be cursed too, and the GM lifts it.
- **Switching weapons in a fight**: drop, sheathe, draw or pick up any weapon you carry, for the dice it costs. What you sheathe goes into your inventory.
- **Changing armor in a fight**: put it on, take it off or swap it, for a die.
- **Traits that do something in a fight** now do it in the app: Lucky, Pyromaniac, Coward, Pacifist, Butterfingers and Slowed. Quick Draw counts for every weapon you draw.
- **Crossbows have to be loaded**, and **throwing knives run out**: pick them up for a die each, or get them all back after the fight.
- **Roll a check** by clicking a stat or proficiency, with the GM's modifier.
- Drop or hand over **several of the same thing** at once.
- **The atlas** (a prototype): a globe of Myrria to turn and zoom, on a page of its own at `/atlas`, with a link at the top of every page. Open a continent, region or pin to see what's known about it: for now its geography, and what's in its rules note once something is written there. A link to a place can be shared.
- **Cultures** in the atlas: a button colours the land by who lives there. Regions list their cultures, and each culture says its species and where it lives.
- **The Arctic Front**: a new region over the north pole, a frozen desert with rocky cliffs.
- **Closer images** in the atlas, for the Orion Peninsula: zoom in for its coast, rivers, hills and forests, and down to the houses of Veldhaven, a made-up Orian capital on Merkul Bay to test this with. Its harbour is a peninsula like a crescent moon, with the palace on an island like a star. Saelith, in Harland, is a draft of an elven one.
- **Rougher land** in the atlas: every people of the Highlands has a part with its own character (moor with deep scars, snowy peaks, rocky ridges, pine forests, cliffs and green valleys), a mountain range divides the north and south of Axon, and there are hills, small rivers and lakes everywhere. Around Lamia and Symbia, off the coast of Junggo and in the Northern Ocean there are about 300 small islands.
- **Rivers that make sense** in the atlas: every one runs down from its spring to a lake or the sea, joins others on the way without crossing them, and gets wider. They meander, every lake has one river out of it at most, and there are about ninety waterfalls. Plains and forests roll slowly down to their rivers. Only in the mountains and the Highlands do those run through deep valleys. Zoom in on the border falls, between Manchin and Junggo, to see some up close.
- **The Orion Peninsula** in the atlas has a low mountain range down its middle, in separate groups of peaks with wide, open land between them to travel through. Rivers run from it to both coasts.
- **Deltas** in the atlas: large rivers, the Merkul first of all, split up before they get to the sea. The arms share the river's water, and how wide a river is comes from how much rain its land gets.
- Borders in the atlas follow rivers, with all of their bends, mountains and the edge of the Highlands. All of the dwarves' rugged land is in the Highlands.
- **Heights** in the atlas: a button for lines of equal height.
- Cities and places in the atlas have an icon on their pin, and the Northern Ocean and the Grand Ocean have their names.
- Right-click a spot in the atlas for its coordinates, to copy.
- **Measuring** in the atlas: right-click a spot and choose "Measure from here", then click the next points. It shows the distance and about how long it takes on foot, with a cart, on horseback and by ship. Drag points to move them, or a small one in between to bend the line.

### Changed
- **Severe wounds can be kept partly closed**: dice that add up to less than the severity take that much off the damage. For enemies too.
- **Carrying too much**: you can't move or use abilities until you've dropped enough, and the app asks what to drop. That works during a fight, also for what you hold and wear.

### Removed
- **Battle Fury**: it pushed players into killing everything, and that's not what Growth is about.

## 0.1.14 - 2026-12-24

### Changed
- Under the hood: the lobby and the Play tab, the two largest parts of the code, are split into smaller files, and characters and enemies share the rules for what anyone can do in a fight. Nothing should look or work differently.
- Tests for the rules, saves, files, what players get in a lobby, the game's data and the rules notes: `npm test`.
- Rules notes: dice you didn't spend are gone at the end of a turn, and a severe wound that isn't kept closed deals its severity in damage. The app did both already.

### Fixed
- **One thing in your saves that can't be read no longer costs you the rest.** Before, one broken character made all of them disappear, and the next change was saved over them. The same went for campaigns, homebrew, rulesets and the Play tab. Now everything else loads, and what can't be read is set aside just as it was: the top of the page says what it is, to download or remove. A broken copy, lore entry or encounter in a campaign doesn't take the campaign with it.
- When the browser can't save, e.g. because its storage is full, the app says so. Before, changes were lost without a word.

## 0.1.13 - 2026-12-22

### Added
- **Running a fight** (a draft): the GM starts one of the campaign's encounters from the lobby.
  - Each enemy has a card with its health, its dice and what it can do with them. An attack can be aimed at a character: the player gets it with the reactions that can stop it, and uses one or takes the hit.
  - Players aim their attacks and spells at an enemy themselves, and see what came of it. When the enemy can still parry or dodge, the GM chooses; otherwise the damage comes off by itself. A spell's saving throw is rolled by itself.
  - The GM sees every character's health, wounds, dice, charge and what they used, as it happens, and can change their health and wounds, with or without a fight going on.
  - "New turn" rolls for all the enemies, and tells the players to roll. It says which attacks nobody has answered yet.
  - What still needs an answer stands on top of the fight: attacks an enemy can stop, and the players who have to react.
  - A player who's on another screen gets a "Fight" button in the lobby bar, straight to their Play tab.
  - The GM picks which of the encounter's enemies are in the fight when it starts, and can bring the others in later. An enemy can leave the fight too.
- **Initiative**: the players or the enemies have it, and only that side acts. The other side can react, or attack back with one action when it doesn't stop an attack. Stopping an attack with a parry, block or dodge wins it, a side that passes or runs out of dice loses it, and it stays where it is when a turn ends. The GM decides who has it first. In a lobby the app keeps track, and the GM can always change it. The rules note *Combat* has the rules.
- **Enemies at 0 health** are down with a wound, just like characters: they can recover, get severe wounds, and be incapacitated. When every enemy is down, the GM can end the fight there.
- **Inventory**: a tab on the character sheet with everything a character has. Every character starts with two primitive medical kits and a professional one.
  - **Weight**: a character can carry as much as their Strength. Weapons, shields, armor and items have a weight, and most small things weigh 0. What they hold and wear counts too.
  - In play, equip something you carry or put it away, drop it, or hand it to someone else in the lobby. Not during a fight, for what you hold and wear.
  - What the party finds in downtime can be taken: "Take it" puts it in your inventory, and everyone sees who has it.
  - The GM gives and takes weapons, shields, armor and items in the same menu as traits, or anything else by typing its name, like "12 silver coins".
- **Armor**: padded, leather, chain, scale and plate. It can be worn, and picked in the creator. It has a weight, but doesn't do anything yet. Homebrew datasets can have their own.
- **Arrows and bolts**: start with a bow and you get 20 arrows, with a crossbow 20 bolts. Every attack with one uses them up from the inventory (Double shot 2, Volley 4, Rain of arrows 5), and can't be used without enough of them. The card says how many, the Play tab how many are left, and "Undo last" gives them back.
- **Homebrew weapons can come with items**: any items, and how many of each, for whoever starts with the weapon. A weapon can also use up an item with its attacks, like a bow does with arrows.
- The GM can give **several of the same thing** at once, and a weapon with or without what comes with it.
- **Advanced and professional medical kits** as items.
- **How long in downtime**: after clicking an action, pick how many time units to spend on it. Exploring stops when something is found, and healing when there's nothing left to heal: the rest of the time is kept.
- **Your own order for encounters**: move them up and down in the campaign. The lobby uses the same order.
- A form that can't be saved says why, next to Save.
- **Treat someone's wound**: in a lobby, pick whose wound to treat on the Play tab. When the Medicine check passes, it comes off on their device.
- **Saving throws**: a check on one of your stats to resist a spell, at a d20 − 10 + the spell's roll (−8 for spells that cost 5 or more, −6 from 9). The charge a spell uses is its roll. Passing means nothing happens, or half the damage for spells like Fireball. 16 of the 33 spells have one. The rules notes *Magical Defense* and *Checks* have the rules, and homebrew spells can have one too.
- **Joining again by itself**: a player whose connection drops, or whose GM reloads, gets back in the lobby without doing anything. It keeps trying for 15 minutes, and right away when a phone is unlocked.
- **Dice limits by level**: a second energy die from level 2, a third from 5, then from 9, 14 and 20. The creator follows it.
- **A creature's level**: what its energy dice cost, shown in homebrew and in encounters. One with more dice than its level allows is listed under the dataset's mistakes, and can still be used.
- **"Keep vanilla data" per campaign**: a campaign's settings say for each kind of data in its homebrew dataset whether the game's own stays next to it, or only the dataset's is used. Two campaigns can use the same dataset in different ways.
- **Copy a homebrew entry**: every entry in a dataset has a Copy button, e.g. to make a better goblin from a goblin. The copy opens in the form under a free name, and the original stays as it was. That goes for copies of the game's own too: a copied Goblin comes next to the game's, also with the same name.
- **Names for enemies**: give an enemy in an encounter a name when you add it, or later. Several added at once are numbered ("Guard 1", "Guard 2"). Without a name, an enemy goes by its number, like "Goblin 2".

### Changed
- **Attack spells deal more damage**, as they have to beat a simple weapon attack: Static 3 (was 1), Water whip 5 (2), Frost shard 6 (3), Fireball 7 (5), Lightning 9 (6), Chain lightning 8 (5), Wall of flame 5 (3), Steam cloud 4 (2) and Storm 8 (4).
- **A spell also needs a magic value of at least its cost**, to be picked, learned or prepared: Fireball needs Fire magic 4 and Blue magic 4. Before, you could have a spell you could never cast.
- **A medical kit is used up by one Medicine check**, whether it passes or not. Pick which kit to use, or none, from the ones in the inventory: on the Play tab the weakest one is picked already, in downtime none. "Undo last" gives a kit back. Before, you could pick any kit on the Play tab, whether you had it or not.
- Items no longer weigh in kilograms, but on the same scale as weapons and armor. **Homebrew items keep the number they had**: check them, as 2 kg is now a weight of 2, and most things should be 0.
- **Extra points come before equipment and magic** in the creator, so a point can unlock a weapon or a spell in the next steps.
- **Each spell can be cast once per turn.** Casting takes charge and no dice, as before.
- **Severe wounds deal their damage at the end of a turn**, by themselves, unless they were kept closed. Before, it was at the start of a turn, with a button. A Constitution check that wasn't rolled by then is rolled too.
- This turn's dice and what was used are kept after a reload.
- Tutoring suggests the best tutor in the party, and training and tutoring the stat you're best at.
- "Undo last" on the Play tab also takes back what it did to someone else: a hit on an enemy, a wound treated, or an enemy's attack that was stopped.
- A draft with more dice than its level allows, like 3d4 at level 3, has to change them before a copy can come into play. Characters already in play keep theirs.
- **Everything in the data goes by GUID instead of by name**: weapons, spells, traits, backgrounds, items, creatures and enemy personalities, in the game's files, homebrew, characters, encounters and downtime. Names can change and can be the same. Older saves and files are brought over by themselves.
- Whether homebrew is used instead of the game's data moved from the dataset to the campaign. Campaigns keep what their dataset said. Importing a file doesn't ask about it any more.
- An entry with the same name as one of the game's doesn't take its place by itself any more, unless it did already. To change the game's own, start a dataset from a copy of all its data.
- The GM and the players in a lobby need the same version: everyone reloads. A ruleset with a homebrew weapon that teaches spells when it's studied gets another hash, so drafts made with it need the GM's yes.
- Rules that stood under a downtime action or on the Play tab (training, tutoring, healing, wounds, the killing blow, letting go of a spell) are in that box's "?" now.
- Short labels say what a line of text did before: how long the time units take, the +2 Unarmed for no weapon, "none ticked: all" for a creature's personalities, and what each campaign file is for.
- What a trait's flags mean, and why a character needs the GM's yes, show when you hover them.
- The homebrew list shows what's in each dataset with an icon and a number per kind of data, instead of a long line of text. Hover one for its name. A dataset's tabs have the same icons.

### Fixed
- Renaming a homebrew weapon, trait, spell, creature or personality broke whatever used it: characters lost it, and encounters and creatures couldn't find it.
- Saving a homebrew entry under a name the dataset already has replaced the other entry without a word. Now both stay, and the form says there's another one with that name.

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
