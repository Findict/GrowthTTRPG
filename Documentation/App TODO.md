# 0.1.15
- [ ] Improve the phone experience (low priority). On the Play tab, keep the dice and health in view, in a small bar (the page is over four screens long, and the bar scrolls away), and show each ability's damage and effect without hovering. The GM's fight fits a phone, but is long: one card below the other.
# 0.2.X: the first playtest
For one evening: 3 or 4 players with new characters, some exploring, a fight, a downtime and a second fight. Making the whole adventure in the app is part of it.
## To decide first
The basics: these come up in the first fight or right after it, and the rules don't have an answer yet.
- [ ] Ranges in meters: Close, Reach, Short and Long on the [[Weapons|weapon cards]], and every [[Spells|spell]] (none has one). Also how far "a step back" is.
- [ ] What surprise does, besides having the [[_Combat#Initiative|initiative]] first. [[Ambush]], [[Observation]] and [[Infiltration]] are empty.
- [ ] How much experience a fight gives. See [[Proficiencies#Gaining experience]].

These too, but a fight can start without them:
- [ ] What happens to unspent dice at the end of a turn: for now they're gone. See [[_Combat]].
- [ ] How much damage a severe wound deals when it isn't kept closed. The app uses its severity for now.
- [ ] Whether going down should mean being out of the fight. Most new characters have Medicine 1: that's 5% per die to pass the check, or 20% with a primitive kit, and a kit is used up by one check. A fight lasts 3 to 5 turns. After a goblin takes them down, the chance they get back up alone within 5 turns (2d4 a turn, with the best choices) is 2% without kits, and 22% with the ones they start with (two primitive and a professional one). With Medicine 5 and those kits it's 64%, with Medicine 10 95%. Decide after seeing it in play.
- [ ] What happens when someone carries more than their Strength. See [[Inventory]]. The app stops it when making a character, taking something or handing it over; when the GM gives something too heavy, it only says so.
- [ ] What the spells a new character can have do, in numbers: how much Mend wounds heals, how far Gust pushes, how to get out of Entangle, and how long spells without concentration last. See [[Spells]].
## App
Needed:
- [ ] Trait effects in a fight: only their numbers count now. For example Pyromaniac's extra fire damage, Lucky's reroll, and Butterfingers dropping a weapon.
- [ ] Warn before unsaved work is lost: at least when leaving a homebrew form with changes, like switching to another tab of the dataset. The encounter, downtime and lore editors too.
- [ ] Adjust the sword values. With 2d4, a longsword (3 or more on one die) can't attack at all in 1 of 4 turns.
- [ ] Keep track of whether the crossbow is loaded (it does use up bolts), and of how many throwing knives are left. The knives can use what arrows use now: an item the card comes with and uses up. But they can be picked up again.
- [ ] Give experience after a fight: the GM ticks which proficiencies get it, like the rules say. Only downtime gives experience now.
- [ ] Rules page: hide notes without any text, or say they aren't written yet. 33 of the 85 are empty, and so is the first link in the Overview.

Would help:
- [ ] Switch to another weapon you carry during a fight, for the dice it costs (see [[Weapons#Fighting with your fists]]). For now only outside a fight, in the inventory.
- [ ] Hand over several of the same thing at once in the inventory, e.g. 10 arrows. Now it's one at a time; only the GM can give more.
- [ ] Roll a check by clicking a stat or proficiency, with the GM's modifier. Saving throws can be rolled; for the rest, a real d20 until then.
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
- Quiet players: there is no order within a side, so whoever talks first does the most.
- The first-draft numbers under "For me": weapon cards, spells and their saving throws, backgrounds, the trait draft, learning times and training.
## Can wait
Leave these out of the first playtest, so they don't hold it up: what armor does (it can be worn, but only weighs something, so "ignores armor" does nothing), bleeding and poisoning, gaining levels, travel, what sets the species apart, Epic and Legendary traits, and the regions.
# 0.2.X: battle maps
- [ ] Battle maps: the GM shows the players a map for a fight, with everyone on it, and moves them around. It needs the ranges in meters (see the first playtest). Still to work out: where a map comes from (a picture, or drawn in the app), whether players move their own character, and whether the app checks distances.
# App
- [ ] Move to TypeScript 7 once vue-tsc supports it (vue-tsc 3.4.3 doesn't: it needs TypeScript's old compiler, which 7 dropped).
# For me
- [ ] Decide whether arrows and bolts can be picked up again after a fight, what they cost, and whether enemies can run out. Go over how many the big attacks use: Double shot 2, Volley 4 and Rain of arrows 5. See [[Weapons#Ammunition]].
- [ ] Give example scenarios for stopping a killing blow: attacking or distracting the enemy, shielding, taking the hit instead, magic. See [[Health and Wounds#Incapacitated]].
- [ ] Work out bleeding and poisoning, and how much easier being tended to makes the Constitution check.
- [ ] Go over which stats each proficiency is trained with: the "Trained with" column in [[Proficiencies]] is a first draft, also used by the app. See [[Down Time#Training]].
- [ ] Go over how many time units each spell takes to learn: the "Learning time" column in [[Spells]] is a first draft (about 1.75 × the cost, at least 2), also used by the app.
- [ ] Decide how much experience a proficiency needs to go up: the app uses (level + 1) × 10 for now. See [[Proficiencies#Gaining experience]].
- [ ] Decide the rarity of [[Traits#Uncommon traits|Gifted Talent]] (now Uncommon), and whether it has a downside.
- [ ] Design costly spells that help close wounds.
- [ ] Decide how characters gain levels in play (see [[Levels]]). Until then, a character in play keeps the levels it was made with: the app has no way to raise them.
- [ ] Decide which weapons, armor and spells can't be picked at character creation, only had in play. For now all of the game's own can. Holding one back is `"start": false` in weapons.json, armors.json or spells.json.
- [ ] Playtest the new weapon cards and spells: unlock levels, damage and charge costs are a first guess.
- [ ] Playtest the backgrounds and extra points: the childhood list (11 places) and the young adult point spreads are a first guess.
- [ ] Playtest the draft modes. For now a player with a bad draw can still make a whole new character instead (the app doesn't stop that), and Total random has no minimum or maximum: decide whether that stays.
- [ ] Go over the first-draft [[Enemy Personalities|enemy personalities]], and which ones each creature can draw.
- [ ] Write more creatures: only the Goblin has numbers so far.
- [ ] Go over the first-draft [[Items]] and what studying them gives (in `items.json`), and the weights I filled in myself: hand axe, mace, hammer, spear, bows and rope 1, battle axe, polearm, crossbow and sturdy shield 2, scale armor 3.
- [ ] Decide what [[Equipment/Armor|armor]] does: how many points each one has, what they do against an attack, and whether heavy armor makes anything harder. There are five, without effects.
- [ ] Make weapons with hidden actions to study, like the blue fire sword in [[Down Time#GM information]]: none of the game's weapons has one yet.
- [ ] Write Epic and Legendary traits, and more curses (like tiredness, or the Curse of the Gorgon Sun in [[Traits#Curses]]): the game has none of the first two, and one curse. The Rarity separated draft draws 2 Epic and 1 Legendary by default, so until then it draws fewer.
