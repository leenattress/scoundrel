# Scoundrel - Rules

**Main (original) version only.** Scoundrel v1.0, 15 August 2011, by Zach Gage and Kurt Bieg.
A single-player roguelike card game played with a standard deck of playing cards.

## Objective

Make your way through the entire Dungeon deck without your life reaching 0.
The game ends when your life reaches 0, or when you have cleared the whole Dungeon.

## Setup

1. Take a standard 52-card deck.
2. Remove all Jokers, all red Face Cards (Jack, Queen, King of Hearts and Diamonds),
   and all red Aces (Ace of Hearts and Diamonds). Set them aside - they are not used.
3. The remaining **44 cards** form the Dungeon:
   - **26 Monsters** - all Clubs and Spades (2–10, Jack, Queen, King, Ace)
   - **9 Weapons** - Diamonds 2–10
   - **9 Health Potions** - Hearts 2–10
4. Shuffle the Dungeon and place it face down.
5. Set your starting Health to **20**.

## Card values

- Number cards are worth their number (2–10).
- Monsters: Jack = 11, Queen = 12, King = 13, Ace = 14.
- Weapons and Potions are only 2–10 (the red face cards and Aces were removed).

## Gameplay

### Rooms and turns

- At the start of each turn, flip cards from the top of the Dungeon one by one
  until there are **4 cards face up** in front of you. These form the Room.
- You must face **3 of the 4 cards**, one at a time, in any order you choose.
- The 4th card stays face up and becomes part of the next Room. Draw replacements
  from the Dungeon to bring the next Room back up to 4 cards.
- Play continues until the Dungeon is empty. In the final stretch, when fewer
  than 4 cards remain in total, face the remaining cards until none are left.

### Avoiding a Room

- Before facing any card in a Room, you may **avoid** the Room instead:
  scoop up all 4 cards and place them at the **bottom of the Dungeon**, then draw
  a new Room of 4 cards.
- You may avoid as many rooms as you want over the game, but **you may not avoid
  two Rooms in a row**. After avoiding once, you must face the next Room.

### Weapons (Diamonds)

- Weapons are **binding**: when you face a Weapon, you must equip it.
- Equipping a new Weapon discards your previous Weapon, along with any Monsters
  that were placed on it.
- A Weapon may still be showing while Monsters are stacked on it - place defeated
  Monsters face up on top of the Weapon, staggered so the Weapon's value is visible.
- You may always choose to fight a Monster **barehanded** instead of using your
  Weapon, even if the Weapon could be used. A Monster fought barehanded goes to
  the discard pile and does not affect your Weapon.

### Weapon restriction

- A freshly equipped Weapon can be used on any Monster.
- Once a Weapon has been used to slay a Monster, it can then only be used on
  Monsters of **equal or lower value** than the last Monster it slew.
  - Example: a 5-Weapon that has killed a Queen (12) may next be used on a
    6-Monster (6 ≤ 12), but not on a King (13).
  - If your 5-Weapon has killed a 6-Monster, you must fight a Queen barehanded
    (12 > 6). The Weapon is **not** discarded - it can still be used later
    against weaker Monsters (value ≤ 6), unless replaced by a new Weapon.

### Combat (Clubs and Spades)

- **Barehanded:** subtract the Monster's full value from your Health.
  Move the Monster to the discard pile.
- **With Weapon:** subtract the Weapon's value from the Monster's value, and
  subtract any remaining value from your Health (minimum 0 damage).
  Place the Monster on top of your Weapon.
  - Example: 5-Weapon vs 3-Monster → 3 − 5 < 0, so you take **0 damage**.
  - Example: 5-Weapon vs Jack (11) → 11 − 5 = **6 damage**.

### Health Potions (Hearts)

- Facing a Potion restores Health equal to its value, up to a maximum of **20**.
  Then discard the Potion.
- You may use **only one Health Potion per turn** (per Room). If you face a
  second Potion in the same Room, it is simply discarded with no effect.

### Discard pile

- Discarded cards (barehanded Monsters, used Potions, replaced Weapons and the
  Monsters on them) go to a discard pile, face down, beside the Room. They do
  not return to the Dungeon.

## Scoring

- **If you lose** (your life reaches 0): your score is your remaining life
  (zero or negative, including overkill damage) **minus the values of all
  remaining Monsters** still left in the Dungeon.
- **If you win** (you clear the entire Dungeon): your score is your remaining
  life. Additionally, if your life is exactly **20** and your last card was a
  Health Potion, add that Potion's value to your score.

## Worked example

You have a 5-Weapon that has slain a Queen (12), 9 Health, and a Room of:
Ace♣ (14), 6♠, Potion♥ 4, Weapon♦ 3.

1. **Potion 4** - heal to 13. (One Potion used this turn.)
2. **6♠ with Weapon** - allowed (6 ≤ 12). Damage = 6 − 5 = 1 → 12 Health.
   The 6 goes on the Weapon; the Weapon's limit is now ≤ 6.
3. **Weapon♦ 3** - binding: equip the 3, discarding the 5 and its Monsters
   (Queen, 6). Fresh 3-Weapon, no limit yet.

The Ace♣ (14) carries over into the next Room. Note the 3-Weapon would take
11 damage from the Ace (14 − 3), so you might instead avoid a future room -
but never twice in a row.
