# 0.1.15: Mechanical polishing
The rules that come up in the first fight or right after it, and what the app needs to follow them.
## To decide first
The basics, and armor: the rules don't have an answer yet, and the app can't do them without one.
- [ ] Ranges in meters: Close, Reach, Short and Long on the [[Weapons|weapon cards]], and every [[Spells|spell]] (none has one). Also how far "a step back" is.
- [ ] What surprise does, besides having the [[_Combat#Initiative|initiative]] first. [[Ambush]], [[Observation]] and [[Infiltration]] are empty.
- [ ] How much experience a fight gives. See [[Proficiencies#Gaining experience]].
- [ ] Decide what [[Equipment/Armor|armor]] does: how many points each one has, what they do against an attack, and whether heavy armor makes anything harder. There are five, without effects.
## Rules
- [ ] Show the ranges in meters on the weapon cards and spells, in the app and the rules notes, once they're decided.
- [ ] Give experience after a fight: the GM ticks which proficiencies get it, like the rules say. Only downtime gives experience now. How much is still to decide, above.
- [ ] Make armor work in a fight, for characters and enemies: its points against an attack, and the attacks that ignore some or all of it. Enemies can't wear any yet: let creatures have it, and let the GM change it for each enemy in an encounter, to make a fight easier or harder. Update [[Defending/Armor]] and [[Equipment/Armor]] with it.
- [ ] Keep a severe wound partly closed: dice that add up to less than its severity take that much off the damage it deals at the end of the turn. With severity 3 and a 2 spent on it, it deals 1. For enemies too, and for the dice that go to it by themselves while incapacitated. Update [[Health and Wounds#Severe wounds]] with it.
- [ ] Carrying more than your Strength: you can't move or use any dice until you've dropped enough, and the app asks what to drop. After that you go on with the dice you have left, without a lasting penalty. It has to work during a fight as well, also for what you hold and wear (the inventory doesn't allow that now), and however it came about: the GM gave something, or Strength went down. Update [[Inventory#Weight]] with it.
- [ ] Switch to another weapon you carry during a fight, for the dice it costs (see [[Weapons#Fighting with your fists]]). For now only outside a fight, in the inventory.
- [ ] Trait effects in a fight: only their numbers count now. For example Pyromaniac's extra fire damage, Lucky's reroll, and Butterfingers dropping a weapon.
- [ ] Keep track of whether the crossbow is loaded (it does use up bolts), and of how many throwing knives are left. The knives can use what arrows use now: an item the card comes with and uses up. But they can be picked up again.
- [ ] Roll a check by clicking a stat or proficiency, with the GM's modifier. Saving throws can be rolled; for the rest, a real d20 until then.
- [ ] Drop or hand over several of the same thing at once in the inventory, e.g. 10 arrows. Now it's one at a time; only the GM can give more.
# 0.1.16: The mobile update
Players will mostly have a phone at the table. The app has to be as good there as on a computer, and forgive a wrong tap.
- [ ] Play tab: keep the dice and health in view, in a small bar. The page is over four screens long, and the bar scrolls away.
- [ ] Play tab: show each ability's damage and effect without hovering.
- [ ] Go through the other screens for anything that only shows when hovering, like why a button can't be used.
- [ ] Make the GM's fight shorter on a phone. It fits, but it's one card below the other.
- [ ] Go through the character creator, the inventory, downtime and the lobby on a phone screen, and fix what's too small, too wide or too long.
- [ ] Get back into the lobby after the phone was locked or changed networks: check that it goes by itself, and fix it if not. Trying it on real phones is under the first playtest.
- [ ] Warn before unsaved work is lost: at least when leaving a homebrew form with changes, like switching to another tab of the dataset. The encounter, downtime and lore editors too.
- [ ] Rules page: hide notes without any text, or say they aren't written yet. 33 of the 85 are empty, and so is the first link in the Overview.
# 0.1.17: Finalizing numbers
Once the rules work, the numbers in them. Final enough to playtest: nothing is set in stone before 1.0.
- [ ] What the spells a new character can have do, in numbers: how much Mend wounds heals, how far Gust pushes, how to get out of Entangle, and how long spells without concentration last. See [[Spells]].
- [ ] Adjust the sword values. With 2d4, a longsword (3 or more on one die) can't attack at all in 1 of 4 turns.
- [ ] Tune the armor: how many points each one has, next to the damage on the weapon cards and what they ignore.
- [ ] Put the numbers you settle under "For me" in the app and its data: experience per level, learning times, "Trained with", weights, weapon cards and spells.
- [ ] Run the fight simulations again with the final numbers, now with armor, partly closed wounds and trait effects, and update "Keep an eye on" below.
# 0.2.X: the first playtest
For one evening: 3 or 4 players with new characters, some exploring, a fight, a downtime and a second fight. Making the whole adventure in the app is part of it. What the rules and the app need for it is in 0.1.15 to 0.1.17.
## Before the session
- [ ] One page for the players: a turn, what a die can do, defending, saving throws, going down, and how a check works.
- [ ] Pick 3 to 5 things to find out, e.g. "does the initiative make a fight clearer?" and "does saving dice to defend feel like a real choice?"
- [ ] A short list of questions for the players afterwards, and what the GM writes down per fight: how many turns and minutes, who went down, and which rules had to be looked up or made up.
- [ ] Play one fight alone first: two characters against two goblins, run from the lobby.
- [ ] Try a lobby with real phones, on different networks, for half an hour. Lock a phone and come back. (Reloading the GM's tab works in browsers on one computer: the players get back in by themselves.)
- [ ] Let someone new make a character, and time it. Decide whether players do that at home, at the table, or get a ready-to-go one.
- [ ] Publish the version to play with, then don't push to `main` until the playtest is over: every push publishes, and the GM and players need the same version. Download the campaign file as a backup.
## Keep an eye on
- How many enemies make a fair fight. A rough simulation with initiative, of new characters with 2d4 each, without spells or magic items, against goblins that never run: 4 characters always beat 3 goblins, win 3 of 4 fights against 4, and 1 of 7 against 5. 3 characters win 5 of 6 fights against 3 goblins, and 1 of 7 against 4. Start with one goblin fewer than there are characters.
- How strong one big enemy is. In the same simulation, a level 20 enemy (2d10 and 4d8, 40 health, a longsword) against 3 characters: it always beats level 2, nearly always level 5, 3 of 5 times level 8, and nearly always loses to level 11. With a war hammer it does a bit better (level 11 wins 3 of 4 fights), with 20 health a lot worse (level 5 wins 7 of 10). Numbers count as much: against 6 characters of level 2, it loses 4 of 5 fights.
- 2d4 or 1d6 at the start: they cost the same levels, but one die is one attack. In the same simulation, 4 characters with 2d4 win 3 of 4 fights against 4 goblins, and with 1d6 about 1 in 7.
- Saving throws: a spell's cost makes it harder to resist twice, as its roll and in its difficulty. Someone with Dexterity 5 passes against Fireball (cost 4) 55% of the time, against Lightning (5) 40%, against Chain lightning (9) 10%, and never against Storm (16).
- Getting back up after going down: alone it's rare, and that's fine for now. Teammates can help, so a party with one character who's good at Medicine is well rewarded, and anyone can put free points in it. Most new characters have Medicine 1, and after a goblin takes them down, get up alone within 5 turns 2% of the time without kits, and 22% with the ones they start with. With Medicine 5 and those kits it's 64%, with Medicine 10 95%.
- Quiet players: there is no order within a side, so whoever talks first does the most.
- The first-draft numbers under "For me": weapon cards, spells and their saving throws, backgrounds, the trait draft, learning times and training.
- Armor: how much a point more or less on the enemies, or on the characters, changes a fight. It's meant to become a way to tweak the balance.
## Can wait
Leave these out of the first playtest, so they don't hold it up: bleeding and poisoning, gaining levels, travel, what sets the species apart, Epic and Legendary traits, and the regions.
# 0.2.X: battle maps
- [ ] Battle maps: the GM shows the players a map for a fight, with everyone on it, and moves them around. It needs the ranges in meters (0.1.15). Still to work out: where a map comes from (a picture, or drawn in the app), whether players move their own character, and whether the app checks distances.
# The atlas
A prototype on its own page. The land comes first, then what people made on it: each step builds on the one before.
## To decide first
- [ ] Draw where the countries are: about 80 in total. Regions are only topography: a country can have part of one, or parts of several. The drawings only have to be rough, since borders find the nearest river or ridge by themselves, like those of the regions do.
- [ ] How many cities and villages there should be. A first guess to react to: a medieval country has about 30 people per km², and nine in ten live in villages. Orion alone would have 20 million people, around 100 cities and tens of thousands of villages. Better to place the cities by hand, and villages only where the players go, with others made up along the roads.
- [ ] A name for the highest peak and the largest lake, and what the small islands of each group are called.
- [ ] What the Grand Ocean is for: the empty far side of the world. For now it's a wild sea where no one dares to go.
## To build, in this order
- [ ] Countries: a layer to turn on, like Cultures, with borders that follow rivers and mountains where they can. The borders on the globe now are those of the regions: they should become much fainter, or go.
- [ ] Cities: each with its country, how many people live there, and a size for its pin: a capital shows from further away than a town. Only the ones that matter get streets and houses.
- [ ] Roads: between cities, along valleys and around mountains, chasms and lakes. The heights are there now, so the app can find the easiest way. Measuring can then follow roads, which makes travel times much better.
- [ ] Villages: small pins that only show close by, with a few houses in the closer images.
- [ ] Places of interest: ruins, caves, temples, castles and lighthouses. Their icons are ready.
- [ ] Closer images of the whole globe, up to level 4 (maybe 5), once the above is settled: about 85 MB, or 340 MB with level 5. Roads and villages are drawn in them, so making them earlier means making them twice.
# Waiting for something else
- [ ] Move to TypeScript 7 once vue-tsc supports it (vue-tsc 3.4.3 doesn't: it needs TypeScript's old compiler, which 7 dropped).
# For me
## Rules for fights
- [ ] Give example scenarios for stopping a killing blow: attacking or distracting the enemy, shielding, taking the hit instead, magic. See [[Health and Wounds#Incapacitated]].
- [ ] Work out bleeding and poisoning, and how much easier being tended to makes the Constitution check.
- [ ] Design costly spells that help close wounds.
- [ ] Decide whether arrows and bolts can be picked up again after a fight, what they cost, and whether enemies can run out. Go over how many the big attacks use: Double shot 2, Volley 4 and Rain of arrows 5. See [[Weapons#Ammunition]].
## Characters and how they grow
- [ ] Decide how characters gain levels in play (see [[Levels]]). Until then, a character in play keeps the levels it was made with: the app has no way to raise them.
- [ ] Decide how much experience a proficiency needs to go up: the app uses (level + 1) × 10 for now. See [[Proficiencies#Gaining experience]].
- [ ] Decide which weapons, armor and spells can't be picked at character creation, only had in play. For now all of the game's own can. Holding one back is `"start": false` in weapons.json, armors.json or spells.json.
- [ ] Decide the rarity of [[Traits#Uncommon traits|Gifted Talent]] (now Uncommon), and whether it has a downside.
## First drafts to go over
- [ ] Go over which stats each proficiency is trained with: the "Trained with" column in [[Proficiencies]] is a first draft, also used by the app. See [[Down Time#Training]].
- [ ] Go over how many time units each spell takes to learn: the "Learning time" column in [[Spells]] is a first draft (about 1.75 × the cost, at least 2), also used by the app.
- [ ] Go over the first-draft [[Items]] and what studying them gives (in `items.json`), and the weights I filled in myself: hand axe, mace, hammer, spear, bows and rope 1, battle axe, polearm, crossbow and sturdy shield 2, scale armor 3.
- [ ] Go over the first-draft [[Enemy Personalities|enemy personalities]], and which ones each creature can draw.
## To playtest
- [ ] Playtest the new weapon cards and spells: unlock levels, damage and charge costs are a first guess.
- [ ] Playtest the backgrounds and extra points: the childhood list (11 places) and the young adult point spreads are a first guess.
- [ ] Playtest the draft modes. For now a player with a bad draw can still make a whole new character instead (the app doesn't stop that), and Total random has no minimum or maximum: decide whether that stays.
## To write
- [ ] Write more creatures: only the Goblin has numbers so far.
- [ ] Make weapons with hidden actions to study, like the blue fire sword in [[Down Time#GM information]]: none of the game's weapons has one yet.
- [ ] Write Epic and Legendary traits, and more curses (like tiredness, or the Curse of the Gorgon Sun in [[Traits#Curses]]): the game has none of the first two, and one curse. The Rarity separated draft draws 2 Epic and 1 Legendary by default, so until then it draws fewer.
