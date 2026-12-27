<script setup lang="ts">
import HelpButton from '@/components/shared/HelpButton.vue'
import { INCAPACITATED_OVER, KILLING_BLOW_FROM } from '@/data/rules'

// The "?" on the Play tab: how all of it works.
</script>

<template>
  <HelpButton title="Play (draft)" wide>
    <p>Everything for a fight on one page. A draft, to try out at the table.</p>
    <p>
      <strong>Dice:</strong> roll at the start of every turn. They're the same dice as on the Equipment tab. Click a
      die to mark it used, and again to take it back.
    </p>
    <p>
      <strong>Abilities:</strong> green ones can be paid for with the dice you have left. Grey ones can't be paid for,
      or are used up for this turn. Bows and crossbows also use up an arrow or bolt from your inventory for each shot.
    </p>
    <p>
      Hover one to see its dice. With only one way to pay, they're outlined green and a click uses them. With more
      than one, the dice that could pay are outlined orange, and a click asks which to use.
    </p>
    <p>For ↩️ reactions against their roll, like a parry or a dodge, type their roll first.</p>
    <p>
      <strong>Move:</strong> your species' movement comes free every turn. To go further, pick a die on the Move card:
      it adds what it shows.
    </p>
    <p><strong>Dodge:</strong> hit their roll exactly. Dice can be added together; more doesn't count.</p>
    <p>
      <strong>Getting hit:</strong> under Health, type the damage and their roll, and take the hit. At 0 health
      you're down, with a wound: only Move and 🩹 Wounds work. Heal the wound to 0 and you're back up, with your
      Constitution as health.
    </p>
    <p>
      <strong>Armor:</strong> each point takes 1 off the damage of an attack that hits, but at least 1 gets through.
      Some attacks ignore part of it, and spells ignore all of it. In heavy armor you can't dodge.
    </p>
    <p>
      <strong>Medical kits:</strong> one makes a Medicine check easier, and that check uses it up, whether it passes or
      not. Undo gives it back.
    </p>
    <p>
      <strong>Severe wounds:</strong> a hit that takes you down, or hits you while you're down, can leave one. Every
      turn, keep each closed with dice under 🩹 Wounds: one left open deals its damage when the turn ends. Dice that add up
      to less close it partly, and take that much off.
    </p>
    <p>
      <strong>Incapacitated:</strong> with a wound over {{ INCAPACITATED_OVER }} you're out for the rest of the
      combat. Bleeding or poisoned, make a Constitution check every turn, or die: not rolled by the end of the turn,
      it's rolled for you. At
      {{ KILLING_BLOW_FROM }} or more, an enemy can go for a killing blow. It has to declare it first, so your allies
      can step in: attack or distract it, shield you, take the hit, use magic. If nobody does, it succeeds.
    </p>
    <p>
      <strong>Weapons:</strong> only the actions your proficiency unlocks are listed, each with its damage. Under the
      abilities: what unlocks next. Drop yours for free, or put it in your inventory with any die: then draw another one you carry, for a
      die. A crossbow has to be loaded again after a shot, and a thrown knife costs a die to pick up. After a fight, you
      have back what you dropped and threw.
    </p>
    <p>
      <strong>Armor:</strong> put on other armor you carry, or take yours off, for a die.
    </p>
    <p>
      <strong>Carrying too much:</strong> with more weight than your Strength you can't move or use dice. The app asks
      what to drop, and then you go on with the dice you have left.
    </p>
    <p>
      <strong>Traits:</strong> Pyromaniac, Coward, Pacifist, Butterfingers, Quick Draw, Slowed and Lucky do
      what they say by themselves. Lucky's reroll is a button: under the dice for a die, or after a failed check.
    </p>
    <p>
      <strong>The end of a day:</strong> your GM says when. You roll your energy dice once to heal with, can change your
      prepared spells, and what you can do once a day is back. Outside a lobby, there's a button for it under Health.
    </p>
    <p><strong>Checks:</strong> click a stat or a proficiency to roll one, with what your GM says goes onto the d20.</p>
    <p>
      <strong>Magic:</strong> spend dice on ✨ Charge: each adds what it shows to that colour, up to your magic value,
      and it stays until you use it. Casting a spell takes its cost in charge, and no dice. Each spell once per turn.
    </p>
    <p>
      The charge a spell uses is its roll. Resisting it is a saving throw: a d20 with the spell's difficulty and its
      roll on it, equal to or under the stat.
    </p>
    <p>
      A 🔒 concentration spell also locks one of your unspent dice: it keeps its number every turn while you hold the
      spell. A hit with a higher roll breaks it; any other hit takes 1 off. Let go whenever you like: the die is free
      again from your next turn.
    </p>
    <p>
      <strong>Initiative:</strong> the side that has it acts. Without it you can only react, until you're attacked and
      don't stop it: then you can attack back, with one action. Stop an attack, and your side gets the initiative.
      Pass to keep the dice you have left: once everyone on your side passed or has no dice, the enemies get it.
    </p>
    <p>
      <strong>In a GM's lobby:</strong> the GM starts each turn. Pick the enemy an attack or spell is for, and what
      came of it shows in your list. An enemy's attack on you shows on top: stop it with one of the reactions next to
      it, or take the hit. Treat someone's wound under ➡️ Actions, and it goes down on their device. Your GM sees your
      health, dice and what you used, and can change your health.
    </p>
    <p>
      <strong>Undo last</strong> takes back the last thing this turn: an ability, a hit or a heal, and what it did to
      someone else.
    </p>
    <p>Everything here is saved in this browser: after a reload you go on where you were.</p>
  </HelpButton>
</template>
