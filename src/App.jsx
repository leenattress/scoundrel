import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './App.css'
import { slotStyle, roomSlotStyle, WEAPON_SLOT, DECK_SLOT, DISCARD_SLOT, AVOID_SLOT } from './tableConfig.js'

const SUITS = {
  spade: { symbol: '♠', name: 'Spades', color: 'black', type: 'monster' },
  club: { symbol: '♣', name: 'Clubs', color: 'black', type: 'monster' },
  diamond: { symbol: '♦', name: 'Diamonds', color: 'red', type: 'weapon' },
  heart: { symbol: '♥', name: 'Hearts', color: 'red', type: 'potion' },
}
const TYPE_LABEL = { monster: 'Monster', weapon: 'Weapon', potion: 'Potion' }

// Background tracks in /public (shuffled: one random track per new game).
const MUSIC_TRACKS = [
  'Crow Outside the Door.mp3',
  'The Lament of the Vielle.mp3',
  "The Lute's Lament.mp3",
  'The Minor Wheel.mp3',
  'The Quiet Game.mp3',
].map(name => encodeURI(`/${name}`))
const trackTitle = src => decodeURI(src.split('/').pop() || '').replace(/\.mp3$/i, '')

// One-shot sound effects (cached per sound so replays are instant).
const sfxCache = {}
let sfxEnabled = true
let sfxLevel = 0.6
function playSfx(name) {
  if (!sfxEnabled || sfxLevel <= 0) return
  try {
    let a = sfxCache[name]
    if (!a) {
      a = new Audio(`/sfx_${name}.mp3`)
      a.preload = 'auto'
      sfxCache[name] = a
    }
    a.volume = sfxLevel
    a.currentTime = 0
    a.play().catch(() => {})
  } catch {}
}

function cardValue(rank) {
  if (rank === 'A') return 14
  if (rank === 'K') return 13
  if (rank === 'Q') return 12
  if (rank === 'J') return 11
  return Number(rank)
}

function randomSeed() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

// Seeded PRNG (mulberry32): same 6-digit seed always deals the same deck.
function makeRng(seed) {
  let state = Number(seed) >>> 0
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createDeck(seed) {
  const rng = makeRng(seed)
  const deck = []
  let id = 0
  const add = (suit, rank) => {
    const value = cardValue(rank)
    deck.push({ id: id++, suit, rank, value, type: SUITS[suit].type })
  }
  // Monsters: all Clubs + Spades, 2..A
  for (const suit of ['spade', 'club'])
    for (const rank of ['2','3','4','5','6','7','8','9','10','J','Q','K','A']) add(suit, rank)
  // Weapons: Diamonds 2..10, Potions: Hearts 2..10
  for (const rank of ['2','3','4','5','6','7','8','9','10']) {
    add('diamond', rank)
    add('heart', rank)
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

function newGame(seed = randomSeed()) {
  const deck = createDeck(seed)
  const room = deck.splice(0, 4)
  room.forEach((c, i) => { c.slot = i })
  return {
    hp: 20, seed, deck, room, weapon: null, discard: [],
    resolvedThisTurn: 0, potionUsedThisTurn: false, fledLastRoom: false,
    pendingMonsterId: null, lastCard: null, outcome: null, score: null,
    log: ['New game. You have 20 health.'],
  }
}

function clone(s) {
  return {
    ...s, deck: [...s.deck], room: [...s.room], discard: [...s.discard], log: [...s.log],
    weapon: s.weapon ? { ...s.weapon, stack: [...s.weapon.stack] } : null,
  }
}
function say(s, msg) { s.log = [msg, ...s.log].slice(0, 30) }

function finishScore(s, outcome) {
  s.outcome = outcome
  if (outcome === 'lose') {
    const remaining = [...s.deck, ...s.room]
      .filter(c => c.type === 'monster').reduce((a, c) => a + c.value, 0)
    s.score = s.hp - remaining
    s.scoreBreakdown = `${s.hp} health minus ${remaining} for monsters still left in the deck`
  } else {
    const bonus = s.hp === 20 && s.lastCard?.type === 'potion' ? s.lastCard.value : 0
    s.score = s.hp + bonus
    s.scoreBreakdown = bonus ? `${s.hp} health plus ${bonus} bonus for the last potion` : `${s.hp} health`
  }
}

// After a card resolves: death / win / end-of-turn refill.
function afterResolve(s) {
  if (s.hp <= 0) { say(s, `You died.`); finishScore(s, 'lose'); return }
  if (s.room.length === 0 && s.deck.length === 0) { finishScore(s, 'win'); return }
  const finalStretch = s.deck.length === 0
  if (!finalStretch && s.resolvedThisTurn >= 3) {
    // Leave the 1 remaining card, refill room to 4, start new turn.
    s.fledLastRoom = false
    s.potionUsedThisTurn = false
    s.resolvedThisTurn = 0
    // Fill the empty slots only, so carried cards stay in their original place.
    const used = new Set(s.room.map(c => c.slot))
    for (let i = 0; i < 4 && s.deck.length > 0; i++) {
      if (used.has(i)) continue
      const c = s.deck.shift()
      c.slot = i
      s.room.push(c)
    }
    say(s, 'Room done. One card stays for the next room.')
  }
}

function resolveWeapon(s, card) {
  playSfx('weapon')
  if (s.weapon) {
    s.discard.push(s.weapon.card, ...s.weapon.stack)
    say(s, `You took the ${card.rank}♦ weapon. Your old weapon was thrown away.`)
  } else say(s, `You took the ${card.rank}♦ weapon.`)
  s.weapon = { card, stack: [], limit: null }
}

function resolvePotion(s, card) {
  if (s.potionUsedThisTurn) {
    say(s, `${card.rank}♥ potion: Has no effect. You already healed this room.`)
  } else {
    const healed = Math.min(20, s.hp + card.value)
    if (healed > s.hp) playSfx('potion')
    say(s, `Potion healed you. Health ${s.hp} to ${healed}.`)
    s.hp = healed
    s.potionUsedThisTurn = true
  }
  s.discard.push(card)
}

function resolveMonster(s, card, useWeapon) {
  playSfx('combat')
  if (useWeapon && s.weapon) {
    const dmg = Math.max(0, card.value - s.weapon.card.value)
    s.hp -= dmg
    s.weapon.stack.push(card)
    s.weapon.limit = card.value
    say(s, `You beat the ${card.rank}${SUITS[card.suit].symbol} monster with your weapon. You took ${dmg} damage. Your weapon can now only beat monsters of ${card.value} or less.`)
  } else {
    s.hp -= card.value
    s.discard.push(card)
    say(s, `You beat the ${card.rank}${SUITS[card.suit].symbol} monster with your fists. You took ${card.value} damage.`)
  }
}

function takeCard(s, cardId, useWeapon) {
  const idx = s.room.findIndex(c => c.id === cardId)
  if (idx < 0) return s
  const card = s.room[idx]
  if (card.type === 'monster' && s.weapon && useWeapon === undefined) {
    s.pendingMonsterId = cardId
    return s
  }
  s.room.splice(idx, 1)
  s.pendingMonsterId = null
  if (card.type === 'weapon') resolveWeapon(s, card)
  else if (card.type === 'potion') resolvePotion(s, card)
  else resolveMonster(s, card, useWeapon === true)
  s.lastCard = card
  s.resolvedThisTurn += 1
  afterResolve(s)
  return s
}

function fleeRoom(s) {
  if (s.resolvedThisTurn > 0 || s.room.length !== 4 || s.fledLastRoom || s.deck.length === 0) return s
  playSfx('avoid_room')
  s.deck.push(...s.room)
  s.room = s.deck.splice(0, 4)
  s.room.forEach((c, i) => { c.slot = i })
  s.fledLastRoom = true
  s.potionUsedThisTurn = false
  say(s, 'Room skipped. Its 4 cards went to the bottom of the deck.')
  return s
}

function canUseWeaponOn(s, monster) {
  return !!s.weapon && (s.weapon.limit === null || monster.value <= s.weapon.limit)
}

// Meaning of a shown card, in Scoundrel context right now.
function cardMeaning(s, card, inRoom = true) {
  if (card.type === 'weapon') return `Reduces damage by ${card.value}.`
  if (card.type === 'potion') {
    if (s.potionUsedThisTurn) return `Has no effect (you already healed this room).`
    const heal = Math.min(card.value, 20 - s.hp)
    return s.hp >= 20
      ? `Has no effect.`
      : `Heal ${heal} health (${s.hp} to ${s.hp + heal}). Only one potion works per room.`
  }
  // monster
  if (s.weapon && canUseWeaponOn(s, card)) {
    const dmg = Math.max(0, card.value - s.weapon.card.value)
    return `${card.value} Damage, Weapon ${dmg}`
  }
  return `${card.value} Damage`
}

// Sprite sheet /assets/cards.webp: 13 cols (A,2..10,J,Q,K) × 4 rows (♠ ♥ ♦ ♣)
const SPRITE_COL = { A: 0, '2': 1, '3': 2, '4': 3, '5': 4, '6': 5, '7': 6, '8': 7, '9': 8, '10': 9, J: 10, Q: 11, K: 12 }
const SPRITE_ROW = { spade: 0, heart: 1, diamond: 2, club: 3 }
function spriteStyle(card) {
  return {
    backgroundPosition: `${SPRITE_COL[card.rank] * 100 / 12}% ${SPRITE_ROW[card.suit] * 100 / 3}%`,
  }
}

function CardView({ card, onClick, disabled, selected, small }) {
  const meta = SUITS[card.suit]
  const face = ['J','Q','K'].includes(card.rank)
  return (
    <button type="button" className={`card ${meta.color} ${face ? 'face' : ''} ${card.rank === 'A' ? 'ace' : ''} ${selected ? 'selected' : ''} ${small ? 'small' : ''}`}
      onClick={onClick} disabled={disabled}
      aria-label={`${TYPE_LABEL[card.type]} ${card.rank} of ${meta.name}`}>
      <span className="sprite" style={spriteStyle(card)} />
    </button>
  )
}

// Always-visible instruction: exactly what the player must/should do next.
function nextChoice(s, pending, canFlee) {
  if (s.outcome === 'win') return { title: '🏆 You won! You made it through the deck.', detail: 'Click Play again to start a new game.' }
  if (s.outcome === 'lose') return { title: '💀 You died. Game over.', detail: 'Choose “Play again” to start a new game.' }
  if (pending) {
    const sym = SUITS[pending.suit].symbol
    return canUseWeaponOn(s, pending)
      ? { title: `⚔️ Fighting ${pending.rank}${sym} (${pending.value}): use your weapon, or fight with your fists?`, detail: `With your weapon: take ${Math.max(0, pending.value - s.weapon.card.value)} damage. With your fists: take ${pending.value} damage. Or click Cancel and pick a different card.` }
      : { title: `⚔️ Fighting ${pending.rank}${sym} (${pending.value}): your weapon can't be used - fight with your fists?`, detail: `Your weapon can only beat monsters of ${s.weapon.limit} or less, so this ${pending.value} monster is too strong for it. Fight it with your fists below, or click Cancel. Your weapon stays ready for weaker monsters.` }
  }
  const finalStretch = s.deck.length === 0
  if (s.room.length === 0) return { title: 'Pick a card', detail: 'No cards in the room. A new room is being dealt.' }
  if (finalStretch) return { title: '👉 Pick a remaining card', detail: 'The deck is empty. Click each card that is left. If you have a weapon, you will be asked: weapon or fists?' }
  if (s.resolvedThisTurn === 0) {
    if (s.fledLastRoom) return { title: '👉 Pick a card. You must face this room.', detail: 'You already skipped the last room. You cannot skip two rooms in a row. Click a monster, weapon, or potion.' }
    if (canFlee) return { title: '👉 Pick a card, or skip the room', detail: 'Click a monster to fight it, a weapon to take it, or a potion to heal. Or click the Avoid Room card to put all 4 cards at the bottom of the deck and draw a new room.' }
    return { title: '👉 Pick a card', detail: 'Click a monster, weapon, or potion.' }
  }
  return { title: `👉 Pick another card (${s.resolvedThisTurn} of 3 taken)`, detail: 'Click another monster, weapon, or potion. The last card left stays for the next room.' }
}

// Short room captions for the narrow mobile card grid (keeps them to 2 lines).
function mobileCardMeaning(s, card) {
  if (card.type === 'potion') {
    if (s.potionUsedThisTurn) return 'No effect - already healed this room.'
    const heal = Math.min(card.value, 20 - s.hp)
    if (s.hp >= 20) return 'Has no effect.'
    return `Heal ${heal} health (${s.hp} to ${s.hp + heal}). 1 per room.`
  }
  return cardMeaning(s, card)
}

// Shorter, easier-to-read prompt for the compact mobile helper bar.
function mobileChoice(s, pending, canFlee) {
  if (s.outcome === 'win') return { title: '🏆 You won!', detail: 'Tap Play again for a new game.' }
  if (s.outcome === 'lose') return { title: '💀 You died', detail: 'Tap Play again for a new game.' }
  if (pending) {
    const sym = SUITS[pending.suit].symbol
    if (canUseWeaponOn(s, pending)) {
      const dmg = Math.max(0, pending.value - s.weapon.card.value)
      return { title: `⚔️ Fight ${pending.rank}${sym} (${pending.value})`, detail: `Weapon: take ${dmg} damage. Fists: take ${pending.value} damage.` }
    }
    return { title: `⚔️ Fight ${pending.rank}${sym} (${pending.value})`, detail: `Weapon limit is ${s.weapon.limit}, so use your fists (take ${pending.value}) or Cancel.` }
  }
  if (s.room.length === 0) return { title: 'Pick a card', detail: 'No cards in the room. A new room is being dealt.' }
  if (s.deck.length === 0) return { title: '👉 Pick a remaining card', detail: 'The deck is empty. Play the cards that are left.' }
  if (s.resolvedThisTurn === 0) {
    if (s.fledLastRoom) return { title: '👉 Pick a card', detail: 'You cannot skip two rooms in a row.' }
    if (canFlee) return { title: '👉 Pick a card, or skip the room', detail: 'Tap a monster, weapon, or potion. Or tap Avoid Room.' }
    return { title: '👉 Pick a card', detail: 'Tap a monster, weapon, or potion.' }
  }
  return { title: `👉 Pick another card (${s.resolvedThisTurn} of 3)`, detail: 'The last card stays for the next room.' }
}

// Shown card in the Rules page: real rank/suit sprite.
function rulesCard(rank, suit) {
  return { id: `rules-${rank}-${suit}`, rank, suit, value: cardValue(rank), type: SUITS[suit].type }
}

function RuleCard({ card, caption }) {
  return (
    <div className="rule-card">
      <CardView card={card} disabled />
      <p>{caption}</p>
    </div>
  )
}

function CogIcon() {
  return (
    <svg viewBox="0 0 24 24" className="cog-icon" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function DiceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="dice-icon" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <circle cx="8.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="8.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="8.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="15.5" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  )
}

function SettingsPage({ musicOn, setMusicOn, musicVolume, setMusicVolume, sfxOn, setSfxOn, sfxVolume, setSfxVolume, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="rules-page settings-page" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="rules-bar">
        <h1 id="settings-title">Settings</h1>
        <button type="button" className="btn btn-gilded-inset" onClick={onClose}>Back to game</button>
      </div>

      <div className="rules-body settings-body">
        <section className="rule-section">
          <h2>Music</h2>
          <div className="setting-line">
            <label className="setting-toggle">
              <input type="checkbox" checked={!musicOn} onChange={e => setMusicOn(!e.target.checked)} />
              <span>Mute music</span>
            </label>
            <strong className="setting-value">{musicVolume}%</strong>
          </div>
          <input type="range" className="volume-slider" min="0" max="100" step="1"
            value={musicVolume} aria-label="Music volume"
            style={{ '--val': `${musicVolume}%` }}
            onChange={e => setMusicVolume(Number(e.target.value))} />
          <p className="setting-hint">Background music volume. Default is 60%.</p>
        </section>

        <section className="rule-section">
          <h2>Sound effects</h2>
          <div className="setting-line">
            <label className="setting-toggle">
              <input type="checkbox" checked={!sfxOn} onChange={e => setSfxOn(!e.target.checked)} />
              <span>Mute sound effects</span>
            </label>
            <strong className="setting-value">{sfxVolume}%</strong>
          </div>
          <input type="range" className="volume-slider" min="0" max="100" step="1"
            value={sfxVolume} aria-label="Sound effects volume"
            style={{ '--val': `${sfxVolume}%` }}
            onChange={e => setSfxVolume(Number(e.target.value))} />
          <p className="setting-hint">Weapon pickups, combat, potions, and avoiding rooms.</p>
        </section>

        <div className="rules-footer">
          <button type="button" className="btn btn-gilded-inset" onClick={onClose}>Back to game</button>
        </div>
      </div>
    </div>
  )
}

function RulesPage({ onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="rules-page" role="dialog" aria-modal="true" aria-labelledby="rules-title">
      <div className="rules-bar">
        <h1 id="rules-title">How to play Scoundrel</h1>
        <button type="button" className="btn btn-gilded-inset" onClick={onClose}>Back to game</button>
      </div>

      <div className="rules-body">
        <section className="rule-section">
          <h2>Your goal</h2>
          <p>You start with <strong>20 health</strong>. Make it through the whole deck without your health reaching 0.</p>
          <p>If the deck runs out, you win. If your health reaches 0, you lose.</p>
        </section>

        <section className="rule-section">
          <h2>The three kinds of cards</h2>
          <div className="rule-types">
            <div className="rule-type">
              <RuleCard card={rulesCard('7', 'club')} caption="Monster" />
              <p><strong>Clubs and spades.</strong> Monsters hurt you when you fight them.</p>
            </div>
            <div className="rule-type">
              <RuleCard card={rulesCard('5', 'diamond')} caption="Weapon" />
              <p><strong>Diamonds 2 to 10.</strong> A weapon lowers the damage monsters do to you.</p>
            </div>
            <div className="rule-type">
              <RuleCard card={rulesCard('6', 'heart')} caption="Potion" />
              <p><strong>Hearts 2 to 10.</strong> A potion gives you health back.</p>
            </div>
          </div>
          <p>Face cards count as numbers: Jack = 11, Queen = 12, King = 13, Ace = 14.</p>
        </section>

        <section className="rule-section">
          <h2>Rooms</h2>
          <p>Each turn, 4 cards are dealt face up. Together they are your room.</p>
          <p>Pick 3 of the 4 cards, one at a time, in any order you like. The 4th card stays on the table and joins the next room.</p>
          <div className="rule-cards">
            <RuleCard card={rulesCard('8', 'club')} caption="Monster 8" />
            <RuleCard card={rulesCard('3', 'diamond')} caption="Weapon 3" />
            <RuleCard card={rulesCard('4', 'heart')} caption="Potion 4" />
            <RuleCard card={rulesCard('9', 'spade')} caption="Monster 9" />
          </div>
          <p className="rule-note">Pick any 3 of these 4. The card you leave stays for the next room.</p>
        </section>

        <section className="rule-section">
          <h2>Fighting a monster</h2>
          <p>You can fight a monster in two ways:</p>
          <ul>
            <li><strong>With your fists:</strong> you lose health equal to the monster's number.</li>
            <li><strong>With your weapon:</strong> you lose health equal to the monster's number minus your weapon's number. You never lose less than 0.</li>
          </ul>
          <div className="rule-cards">
            <RuleCard card={rulesCard('5', 'diamond')} caption="Your 5♦ weapon" />
            <RuleCard card={rulesCard('9', 'club')} caption="9♣ monster" />
          </div>
          <p className="rule-note">With your 5♦ weapon: 9 - 5 = take 4 damage. With your fists: take 9 damage.</p>
          <p>If your weapon's number is equal to or bigger than the monster's number, you take 0 damage.</p>
        </section>

        <section className="rule-section">
          <h2>Your weapon's limit</h2>
          <p>A new weapon can fight any monster.</p>
          <p>After a weapon kills a monster, it can only fight monsters with <strong>that number or less</strong>. That number becomes the weapon's limit.</p>
          <div className="rule-cards">
            <RuleCard card={rulesCard('5', 'diamond')} caption="Your 5♦ weapon" />
            <RuleCard card={rulesCard('4', 'club')} caption="Last kill: 4♣" />
            <RuleCard card={rulesCard('9', 'club')} caption="9♣ is too strong" />
          </div>
          <p className="rule-note">This 5♦ weapon killed a 4♣, so it can only fight monsters of 4 or less. It cannot fight the 9♣. You must fight the 9♣ with your fists.</p>
          <p>Your weapon is not lost. It stays ready for monsters of 4 or less.</p>
        </section>

        <section className="rule-section">
          <h2>Potions</h2>
          <p>A potion heals you by its number, up to a maximum of 20 health.</p>
          <p>You can only use <strong>one potion per room</strong>. Any other potion in the same room has no effect.</p>
          <div className="rule-cards">
            <RuleCard card={rulesCard('6', 'heart')} caption="Potion 6: heals 6 health, up to 20." />
          </div>
        </section>

        <section className="rule-section">
          <h2>Taking a new weapon</h2>
          <p>You can only have one weapon. When you take a new weapon, your old weapon and all monsters on it go to the discard pile.</p>
          <div className="rule-cards">
            <RuleCard card={rulesCard('5', 'diamond')} caption="Old weapon: thrown away" />
            <RuleCard card={rulesCard('3', 'diamond')} caption="New weapon: yours now" />
          </div>
        </section>

        <section className="rule-section">
          <h2>Skipping a room</h2>
          <p>Before you pick any card, you can click the <strong>Avoid Room</strong> card.</p>
          <p>All 4 cards go to the bottom of the deck, and you get a new room of 4 cards.</p>
          <p>You <strong>cannot skip two rooms in a row</strong>. After you skip one room, you must play the next room.</p>
        </section>

        <section className="rule-section">
          <h2>Winning, losing and score</h2>
          <p><strong>Win:</strong> clear the whole deck. Your score is your health left. If you finish with 20 health and the last card you played was a potion, add that potion's number as a bonus.</p>
          <p><strong>Lose:</strong> your health reaches 0. Your score is your health at the end minus the numbers on all monsters still left in the deck.</p>
        </section>

        <div className="rules-footer">
          <button type="button" className="btn btn-gilded-inset" onClick={onClose}>Back to game</button>
        </div>
      </div>
    </div>
  )
}

function SeedPopup({ onStart, onCancel }) {
  const [seed, setSeed] = useState(randomSeed)
  const valid = /^\d{6}$/.test(seed)
  useEffect(() => {
    if (!onCancel) return
    const onKey = e => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  const submit = e => { e.preventDefault(); if (valid) onStart(seed) }
  return (
    <div className="seed-backdrop" onClick={e => { if (onCancel && e.target === e.currentTarget) onCancel() }}>
      <form className="seed-popup" role="dialog" aria-modal="true" aria-labelledby="seed-title" onSubmit={submit}>
        <h2 id="seed-title" className="seed-logo">Scoundrel</h2>
        <p className="seed-kicker">New game seed</p>
        <div className="seed-row">
          <input id="seed-input" className="seed-input" type="text" inputMode="numeric" autoFocus aria-label="Seed (6 digits)"
            value={seed} maxLength={6} onFocus={e => e.target.select()}
            onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          <button type="button" className="btn btn-gilded-inset seed-random-btn" onClick={() => setSeed(randomSeed())} aria-label="Random seed" title="Random seed"><DiceIcon /></button>
        </div>
        <p className="seed-help">Same seed deals the same deck.</p>
        <div className="row">
          <button type="submit" className="btn btn-gilded-inset" disabled={!valid}>Start game</button>
          {onCancel && <button type="button" className="btn btn-gilded-inset" onClick={onCancel}>Cancel</button>}
        </div>
      </form>
    </div>
  )
}

function WeaponFly({ fly, onEnd }) {
  const [sparks] = useState(() => Array.from({ length: 100 }, () => {
    const ang = Math.random() * 360
    const dist = 100 + Math.random() * 210
    return {
      tx: Math.cos(ang * Math.PI / 180) * dist, ty: Math.sin(ang * Math.PI / 180) * dist,
      rot: ang + 90, delay: 0.01 + Math.random() * 0.68, dur: 0.4 + Math.random() * 0.3,
      size: 6 + Math.random() * 6, len: 24 + Math.random() * 24,
    }
  }))
  return (
    <div className="weapon-fly-motion" aria-hidden="true"
      style={{ left: fly.cx - fly.w / 2, top: fly.cy - fly.h / 2, width: fly.w, height: fly.h,
        '--dx': `${fly.dx}px`, '--dy': `${fly.dy}px`, '--rot': `${WEAPON_SLOT.tilt}deg`, '--scale': fly.scale }}
      onAnimationEnd={e => { if (e.target === e.currentTarget) onEnd() }}>
      <div className="weapon-fly-card">
        <span className="sprite" style={spriteStyle(fly.card)} />
      </div>
      {sparks.map((sp, i) => (
        <span key={i} className="weapon-spark" style={{
          '--tx': `${sp.tx}px`, '--ty': `${sp.ty}px`, '--rot': `${sp.rot}deg`,
          width: sp.size, height: sp.len, animationDelay: `${sp.delay}s`, animationDuration: `${sp.dur}s`,
        }} />
      ))}
    </div>
  )
}

function HealFx() {
  const [bubbles] = useState(() => Array.from({ length: 36 }, () => ({
    left: 2 + Math.random() * 96, size: 16 + Math.random() * 38,
    delay: Math.random() * 0.5, dur: 0.9 + Math.random() * 0.5,
    drift: (Math.random() - 0.5) * 100,
  })))
  return (
    <div className="heal-fx" aria-hidden="true">
      <div className="heal-flash" />
      <div className="heal-rise" />
      {bubbles.map((b, i) => (
        <span key={i} className="heal-bubble" style={{
          left: `${b.left}%`, width: b.size, height: b.size, '--drift': `${b.drift}px`,
          animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`,
        }} />
      ))}
    </div>
  )
}

function useIsMobile() {
  const query = '(max-width: 760px), (max-width: 900px) and (orientation: portrait)'
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return matches
}

export default function App() {
  const isMobile = useIsMobile()
  const [s, setS] = useState(null)
  const [gameStarted, setGameStarted] = useState(false)
  const [showRules, setShowRules] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [showSeedPopup, setShowSeedPopup] = useState(false)
  const [hitKey, setHitKey] = useState(0)
  const [healKey, setHealKey] = useState(0)
  const [attack, setAttack] = useState(null)
  const [weaponFly, setWeaponFly] = useState(null)
  const [potionFly, setPotionFly] = useState(null)
  const [deal, setDeal] = useState(null)
  const [musicOn, setMusicOn] = useState(() => {
    try { return localStorage.getItem('scoundrel.musicOn') !== '0' } catch { return true }
  })
  const [musicVolume, setMusicVolume] = useState(() => {
    try {
      const v = parseInt(localStorage.getItem('scoundrel.musicVolume'), 10)
      return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 60
    } catch { return 60 }
  })
  const [sfxOn, setSfxOn] = useState(() => {
    try { return localStorage.getItem('scoundrel.sfxOn') !== '0' } catch { return true }
  })
  const [sfxVolume, setSfxVolume] = useState(() => {
    try {
      const v = parseInt(localStorage.getItem('scoundrel.sfxVolume'), 10)
      return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 60
    } catch { return 60 }
  })
  const [track, setTrack] = useState('')
  const [musicToast, setMusicToast] = useState(null)
  const audioRef = useRef(null)

  // Remember audio settings between visits.
  useEffect(() => {
    try { localStorage.setItem('scoundrel.musicOn', musicOn ? '1' : '0') } catch {}
  }, [musicOn])
  useEffect(() => {
    try { localStorage.setItem('scoundrel.musicVolume', String(musicVolume)) } catch {}
  }, [musicVolume])
  useEffect(() => {
    try { localStorage.setItem('scoundrel.sfxOn', sfxOn ? '1' : '0') } catch {}
  }, [sfxOn])
  useEffect(() => {
    try { localStorage.setItem('scoundrel.sfxVolume', String(sfxVolume)) } catch {}
  }, [sfxVolume])
  useEffect(() => {
    sfxEnabled = sfxOn
    sfxLevel = sfxVolume / 100
  }, [sfxOn, sfxVolume])

  // Background music: only starts once a game has been started (Start click),
  // then follows the settings. Each new game switches to a random track.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = Math.max(0, Math.min(1, musicVolume / 100))
    if (musicOn && gameStarted && track) audio.play().catch(() => {})
    else audio.pause()
  }, [musicOn, musicVolume, gameStarted, track])

  // "Now playing" toast whenever a track starts (new game / unmute).
  useEffect(() => {
    if (!(musicOn && gameStarted && track)) { setMusicToast(null); return }
    setMusicToast({ title: trackTitle(track), key: Date.now() })
    const t = setTimeout(() => setMusicToast(null), 4200)
    return () => clearTimeout(t)
  }, [musicOn, gameStarted, track])

  // Hold dealt cards hidden until the last flying clone has landed.
  useEffect(() => {
    if (!deal || deal.pending) return
    const t = setTimeout(() => setDeal(d => (d && d.key === deal.key ? null : d)), deal.totalMs)
    return () => clearTimeout(t)
  }, [deal])

  // Measure the actual room slots after they render (works for any layout,
  // including the vertical mobile grid) and launch clones out of the deck.
  useLayoutEffect(() => {
    if (!deal || !deal.pending) return
    const deckEl = document.querySelector('.card.back[aria-label="Deck face down"]')
    if (!deckEl) { setDeal(null); return }
    const dr = deckEl.getBoundingClientRect()
    const deckCx = dr.left + dr.width / 2, deckCy = dr.top + dr.height / 2
    const items = deal.cards.map((card, order) => {
      const el = document.querySelector(`.room .card-slot[data-card-id="${card.id}"] .card`)
      if (!el) return null
      const slot = el.closest('.card-slot')
      const r = el.getBoundingClientRect()
      const w = el.offsetWidth, h = el.offsetHeight
      const m = new DOMMatrixReadOnly(getComputedStyle(slot).transform)
      const rot = Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI * 10) / 10
      const destCx = r.left + r.width / 2, destCy = r.top + r.height / 2
      return {
        card, x: deckCx - w / 2, y: deckCy - h / 2, w, h,
        dx: destCx - deckCx, dy: destCy - deckCy, rot, delay: order * 0.12, radius: w * 0.076,
      }
    }).filter(Boolean)
    if (!items.length) { setDeal(null); return }
    setDeal(d => (d && d.key === deal.key ? {
      ...d, pending: false, items, totalMs: (items.length - 1) * 120 + 640,
    } : d))
  }, [deal])

  // Once the new weapon is in its slot, measure it and launch the fly-in.
  useEffect(() => {
    if (!weaponFly || weaponFly.ready) return
    const dest = document.querySelector('.weapon-zone .weapon-display > .card-slot > .card')
    if (!dest) { setWeaponFly(null); return }
    const dr = dest.getBoundingClientRect()
    setWeaponFly(f => (f && f.key === weaponFly.key ? {
      ...f, ready: true,
      dx: dr.left + dr.width / 2 - f.cx, dy: dr.top + dr.height / 2 - f.cy,
      scale: (dest.offsetWidth || f.w) / f.w,
    } : f))
  }, [weaponFly])

  useEffect(() => {
    if (!showHint) return
    const onKey = e => { if (e.key === 'Escape') setShowHint(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showHint])
  useEffect(() => {
    if (showRules || showSettings || showSeedPopup) setShowHint(false)
  }, [showRules, showSettings, showSeedPopup])

  const startGame = seed => {
    const choices = MUSIC_TRACKS.filter(t => t !== track)
    const nextTrack = choices[Math.floor(Math.random() * choices.length)] || MUSIC_TRACKS[0]
    setDeal(null); setWeaponFly(null); setPotionFly(null); setAttack(null)
    setS(newGame(seed)); setShowSeedPopup(false); setGameStarted(true); setTrack(nextTrack)
  }

  const update = fn => {
    if (s.outcome) return
    const next = fn(clone(s))
    const played = s.room.find(c => !next.room.some(r => r.id === c.id))
    if (next.hp > s.hp) {
      setHealKey(k => k + 1)
      if (played?.type === 'potion') {
        const el = document.querySelector(`.room .card-slot[data-card-id="${played.id}"] .card`)
        const bar = document.querySelector('.hp-bar')
        if (el && bar) {
          const r = el.getBoundingClientRect(), br = bar.getBoundingClientRect()
          setPotionFly({
            key: Date.now(), card: played,
            cx: r.left + r.width / 2, cy: r.top + r.height / 2,
            w: el.offsetWidth, h: el.offsetHeight,
            dx: br.left + br.width / 2 - (r.left + r.width / 2),
            dy: br.top + br.height / 2 - (r.top + r.height / 2),
          })
        }
      }
    }
    if (played?.type === 'weapon') {
      const el = document.querySelector(`.room .card-slot[data-card-id="${played.id}"] .card`)
      if (el) {
        const r = el.getBoundingClientRect()
        setWeaponFly({
          key: Date.now(), card: played, ready: false,
          cx: r.left + r.width / 2, cy: r.top + r.height / 2,
          w: el.offsetWidth, h: el.offsetHeight,
        })
      }
    }
    if (next.hp < s.hp && s.hp - next.hp > 0) {
      setHitKey(k => k + 1)
      if (played?.type === 'monster') {
        const el = document.querySelector(`.room .card-slot[data-card-id="${played.id}"] .card`)
        if (el) {
          const r = el.getBoundingClientRect()
          setAttack({
            card: played, key: Date.now(), x: r.left, y: r.top, w: r.width, h: r.height,
            dx: window.innerWidth / 2 - (r.left + r.width / 2), dy: window.innerHeight - 42 - r.top - r.height,
          })
        }
      }
    }

    // Newly dealt cards (refill or Avoid Room) fly out of the deck one by one.
    // Cards carried over from the previous room are not in this list, so they stay put.
    const newCards = next.room.filter(c => !s.room.some(r => r.id === c.id)).sort((a, b) => a.slot - b.slot)
    if (newCards.length) {
      setDeal({
        key: Date.now(), ids: newCards.map(c => c.id), cards: newCards,
        items: [], pending: true, totalMs: 0,
      })
    }
    setS(next)
  }
  // Before the first Start: undealt, just the new-game screen (no Cancel).
  if (!s) {
    return (
      <main className="app stage start-stage">
        <header><h1>Scoundrel</h1></header>
        <audio ref={audioRef} src={track || undefined} loop preload="auto" />
        <SeedPopup onStart={startGame} />
      </main>
    )
  }

  const pending = s.room.find(c => c.id === s.pendingMonsterId) || null
  const canFlee = !s.outcome && !deal && s.resolvedThisTurn === 0 && s.room.length === 4 && !s.fledLastRoom && s.deck.length > 0 && !pending
  const finalStretch = s.deck.length === 0 && !s.outcome

  const hpPct = Math.max(0, Math.min(20, s.hp)) * 5
  const choice = isMobile ? mobileChoice(s, pending, canFlee) : nextChoice(s, pending, canFlee)

  const fxOverlays = (
    <>
      {hitKey > 0 && <div key={hitKey} className="damage-vignette" aria-hidden="true" />}
      {healKey > 0 && <HealFx key={healKey} />}
      {attack && (
        <div key={attack.key} className="attack-card" aria-hidden="true"
          style={{ left: attack.x, top: attack.y, width: attack.w, height: attack.h, '--dx': `${attack.dx}px`, '--dy': `${attack.dy}px` }}
          onAnimationEnd={e => { if (e.target === e.currentTarget) setAttack(a => (a && a.key === attack.key ? null : a)) }}>
          <div className="attack-card-inner">
            <span className="sprite" style={spriteStyle(attack.card)} />
          </div>
        </div>
      )}
      {deal && deal.items.map(it => (
        <div key={it.card.id} className="deal-card" aria-hidden="true"
          style={{ left: it.x, top: it.y, width: it.w, height: it.h, borderRadius: it.radius,
            '--dx': `${it.dx}px`, '--dy': `${it.dy}px`, '--rot': `${it.rot}deg`,
            '--startRot': `${DECK_SLOT.tilt}deg`, '--delay': `${it.delay}s` }}>
          <span className="sprite" style={spriteStyle(it.card)} />
        </div>
      ))}
      {potionFly && (
        <div key={potionFly.key} className="potion-fly" aria-hidden="true"
          style={{ left: potionFly.cx - potionFly.w / 2, top: potionFly.cy - potionFly.h / 2,
            width: potionFly.w, height: potionFly.h,
            '--dx': `${potionFly.dx}px`, '--dy': `${potionFly.dy}px` }}
          onAnimationEnd={() => setPotionFly(p => (p && p.key === potionFly.key ? null : p))}>
          <span className="sprite" style={spriteStyle(potionFly.card)} />
        </div>
      )}
      {weaponFly?.ready && (
        <WeaponFly key={weaponFly.key} fly={weaponFly}
          onEnd={() => setWeaponFly(f => (f && f.key === weaponFly.key ? null : f))} />
      )}
      {musicToast && (
        <div key={musicToast.key} className="music-toast" role="status" aria-live="polite">
          <span className="music-toast-note" aria-hidden="true">♪</span>
          <div className="music-toast-text">
            <span className="music-toast-label">Now playing</span>
            <strong>{musicToast.title}</strong>
          </div>
        </div>
      )}
      {showHint && (
        <div className="hint-popup" role="dialog" aria-label="Hint">
          <div className="hint-head">
            <h2>Hint</h2>
            <button type="button" className="hint-close" onClick={() => setShowHint(false)} aria-label="Close hint">×</button>
          </div>
          <p className="hint-title">{choice.title}</p>
          <p className="hint-detail">{choice.detail}</p>
        </div>
      )}
    </>
  )

  if (isMobile) {
    return (
      <main className="app stage mobile-stage">
        <div className="m-shell">
          <header className="m-header">
            <h1>Scoundrel</h1>
            <div className="m-controls">
              <button type="button" className="btn btn-gilded-inset m-btn" onClick={() => setShowRules(true)}>Rules</button>
              <button type="button" className="btn btn-gilded-inset m-btn" onClick={() => setShowHint(v => !v)} aria-expanded={showHint}>Hint</button>
              <button type="button" className="btn btn-gilded-inset m-btn" onClick={() => setShowSeedPopup(true)}>New game</button>
              <button type="button" className="btn btn-gilded-inset m-btn m-cog-btn" onClick={() => setShowSettings(true)} aria-label="Settings" title="Settings"><CogIcon /></button>
            </div>
          </header>
          <audio ref={audioRef} src={track || undefined} loop preload="auto" />

          <section className="m-equip" aria-label="Your weapon and slain monsters">
            <h2 className="m-equip-label">
              {s.weapon
                ? (s.weapon.limit === null ? 'Your weapon - can beat any monster' : `Your weapon - can only beat monsters of ${s.weapon.limit} or less`)
                : 'Your weapon'}
            </h2>
            <div className="m-equip-rail">
              <div className={`weapon-zone${weaponFly ? ' weapon-flying' : ''}`}>
                {s.weapon ? (
                  <div className="weapon-display">
                    <div className="card-slot m-weapon-slot">
                      <CardView card={s.weapon.card} disabled />
                      <p className="meaning">Reduces damage by {s.weapon.card.value}.</p>
                    </div>
                    <div className="stack">
                      {s.weapon.stack.map((m, i) => (
                        <div className="card-slot" key={m.id}>
                          <CardView card={m} small disabled />
                          <p className="meaning">{i === s.weapon.stack.length - 1 ? `Last kill: ${m.value}` : `Slain: ${m.value}`}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="m-empty-weapon">
                    <div className="m-empty-card">No<br />weapon</div>
                    <p className="meaning">Tap a monster to fight with your fists.</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="m-thumb" aria-label="Current room">
            <div className="room-zone m-room-zone">
              <div className="room m-room">
                {s.room.map((card, i) => {
                  const dealing = !!deal && deal.ids.includes(card.id)
                  const slot = card.slot ?? i
                  const tilt = [-1, 1, .6, -.6][slot] || 0
                  return (
                    <div className={`card-slot room-slot m-room-slot${dealing ? ' dealing' : ''}`} key={card.id} data-card-id={card.id}
                      style={{ gridColumn: (slot % 2) + 1, gridRow: Math.floor(slot / 2) + 1, '--tilt': `${tilt}deg` }}>
                      <CardView card={card} selected={pending?.id === card.id}
                        disabled={!!s.outcome || !!pending || !!deal}
                        onClick={() => update(st => takeCard(st, card.id, undefined))} />
                      <p className="meaning">{mobileCardMeaning(s, card)}</p>
                    </div>
                  )
                })}
                {s.room.length === 0 && !s.outcome && <p>No cards in room.</p>}
              </div>

              {pending && (
                <section className="combat-choice m-combat">
                  <h3>Fight {pending.rank}{SUITS[pending.suit].symbol} - {TYPE_LABEL[pending.type]} ({pending.value})</h3>
                  <p className="meaning">{canUseWeaponOn(s, pending)
                    ? `Your ${s.weapon.card.rank}♦ weapon can beat this monster. After this kill, the weapon can only beat monsters of ${pending.value} or less.`
                    : `Your ${s.weapon.card.rank}♦ weapon can only beat monsters of ${s.weapon.limit} or less (its last kill). This monster is ${pending.value}, so it is too strong for the weapon. The weapon stays ready for weaker monsters.`}</p>
                  <div className="row">
                    <button className="btn btn-gilded-inset combat-btn" disabled={!canUseWeaponOn(s, pending)}
                      onClick={() => update(st => takeCard(st, pending.id, true))}>
                      <span className="btn-line">{canUseWeaponOn(s, pending) ? `Use your ${s.weapon.card.rank}♦ weapon` : "🔒 Weapon can't be used"}</span>
                      <span className="btn-line btn-sub">{canUseWeaponOn(s, pending) ? `Take ${Math.max(0, pending.value - s.weapon.card.value)} damage` : `Monster ${pending.value} > your limit ${s.weapon.limit}`}</span>
                    </button>
                    <button className="btn btn-gilded-inset combat-btn" onClick={() => update(st => takeCard(st, pending.id, false))}>
                      <span className="btn-line">Use your fists</span>
                      <span className="btn-line btn-sub">Take {pending.value} damage</span>
                    </button>
                    <button className="btn btn-gilded-inset" onClick={() => setS(prev => ({ ...prev, pendingMonsterId: null }))}>Cancel</button>
                  </div>
                </section>
              )}
            </div>

            <div className="m-avoid-wrap">
              <h2 className="zone-label m-avoid-label">Avoid Room</h2>
              <button type="button" className="card avoid-card m-avoid" disabled={!canFlee} onClick={() => update(fleeRoom)}
                title={s.fledLastRoom ? 'Cannot avoid two rooms in a row' : 'Put all 4 room cards at the bottom of the deck'}
                aria-label="Avoid room card" />
            </div>
          </section>

          <section className="m-status" aria-label="Game status">
            <div className="m-health">
              <div className="m-hp-text">❤️ {Math.max(0, s.hp)} / 20 health</div>
              <div className="hp-bar-wrap">
                <div className="hp-bar">
                  <div className="hb-vial-fill" style={{ '--hp': `${hpPct}%`, width: `${hpPct}%` }}>
                    <div className="hb-vial-crest" />
                  </div>
                  {healKey > 0 && <span key={healKey} className="hp-flash" />}
                </div>
                {healKey > 0 && <span key={`ring-${healKey}`} className="hp-pulse-ring" />}
              </div>
            </div>
            <div className="m-piles">
              <div className="m-pile">
                <div className="card back mini-back" aria-label="Deck face down" />
                <span>{s.deck.length}</span>
              </div>
              <div className="m-pile">
                <div className="card back discard-back mini-back" aria-label="Discarded pile" />
                <span>{s.discard.length}</span>
              </div>
            </div>
          </section>

          {s.outcome && (
            <section className="gameover m-gameover">
              <h2>{s.outcome === 'win' ? '🏆 You won!' : '💀 You died'}</h2>
              <p><strong>Score: {s.score}</strong> ({s.scoreBreakdown})</p>
              <button className="btn btn-gilded-inset" onClick={() => setShowSeedPopup(true)}>Play again</button>
            </section>
          )}
        </div>
        {fxOverlays}
        {showRules && <RulesPage onClose={() => setShowRules(false)} />}
        {showSettings && (
          <SettingsPage musicOn={musicOn} setMusicOn={setMusicOn}
            musicVolume={musicVolume} setMusicVolume={setMusicVolume}
            sfxOn={sfxOn} setSfxOn={setSfxOn} sfxVolume={sfxVolume} setSfxVolume={setSfxVolume}
            onClose={() => setShowSettings(false)} />
        )}
        {showSeedPopup && (
          <SeedPopup onCancel={() => setShowSeedPopup(false)} onStart={startGame} />
        )}
      </main>
    )
  }

  return (
    <main className="app stage">
      <header>
        <h1>Scoundrel</h1>
        <div className="hp-wrap" aria-label={`Health ${Math.max(0, s.hp)} of 20`}>
          <span>❤️ {Math.max(0, s.hp)} / 20 health</span>
          <div className="hp-bar-wrap">
            <div className="hp-bar">
              <div className="hb-vial-fill" style={{ '--hp': `${Math.max(0, Math.min(20, s.hp)) * 5}%`, width: `${Math.max(0, Math.min(20, s.hp)) * 5}%` }}>
                <div className="hb-vial-crest" />
              </div>
              {healKey > 0 && <span key={healKey} className="hp-flash" />}
            </div>
            {healKey > 0 && <span key={`ring-${healKey}`} className="hp-pulse-ring" />}
          </div>
          <span>Seed: {s.seed}</span>
        </div>
      </header>
      <audio ref={audioRef} src={track || undefined} loop preload="auto" />

      <div className="table-wrap">
        <img className="table-img" src="/assets/table.webp" alt="" />
      <section className="room-zone">

        <div className="room">
          {s.room.map((card, i) => {
            const dealing = !!deal && deal.ids.includes(card.id)
            return (
              <div className={`card-slot room-slot${dealing ? ' dealing' : ''}`} key={card.id} data-card-id={card.id} style={roomSlotStyle(card.slot ?? i)}>
                <CardView card={card} selected={pending?.id === card.id}
                  disabled={!!s.outcome || !!pending || !!deal}
                  onClick={() => update(st => takeCard(st, card.id, undefined))} />
                <p className="meaning">{cardMeaning(s, card)}</p>
              </div>
            )
          })}
          {s.room.length === 0 && !s.outcome && <p>No cards in room.</p>}
        </div>

        {pending && (
          <section className="combat-choice">
            <h3>Fight {pending.rank}{SUITS[pending.suit].symbol} - {TYPE_LABEL[pending.type]} ({pending.value})</h3>
            <p className="meaning">{canUseWeaponOn(s, pending)
              ? `Your ${s.weapon.card.rank}♦ weapon can beat this monster. After this kill, the weapon can only beat monsters of ${pending.value} or less.`
              : `Your ${s.weapon.card.rank}♦ weapon can only beat monsters of ${s.weapon.limit} or less (its last kill). This monster is ${pending.value}, so it is too strong for the weapon. The weapon stays ready for weaker monsters.`}</p>
            <div className="row">
              <button className="btn btn-gilded-inset combat-btn" disabled={!canUseWeaponOn(s, pending)}
                onClick={() => update(st => takeCard(st, pending.id, true))}>
                <span className="btn-line">{canUseWeaponOn(s, pending) ? `Use your ${s.weapon.card.rank}♦ weapon` : "🔒 Weapon can't be used"}</span>
                <span className="btn-line btn-sub">{canUseWeaponOn(s, pending) ? `Take ${Math.max(0, pending.value - s.weapon.card.value)} damage` : `Monster ${pending.value} > your limit ${s.weapon.limit}`}</span>
              </button>
              <button className="btn btn-gilded-inset combat-btn" onClick={() => update(st => takeCard(st, pending.id, false))}>
                <span className="btn-line">Use your fists</span>
                <span className="btn-line btn-sub">Take {pending.value} damage</span>
              </button>
              <button className="btn btn-gilded-inset" onClick={() => setS(prev => ({ ...prev, pendingMonsterId: null }))}>Cancel</button>
            </div>
          </section>
        )}
      </section>

      <section className="bottom-zone">
        <div className={`weapon-zone${weaponFly ? ' weapon-flying' : ''}`} style={slotStyle(WEAPON_SLOT)}>
          <h2 className="zone-label">Your weapon</h2>
          {s.weapon ? (
            <div className="weapon-display">
              <div className="card-slot">
                <CardView card={s.weapon.card} disabled />
                <p className="meaning">Reduces damage by {s.weapon.card.value}.
                  {s.weapon.limit === null ? ' It can beat any monster.' : ` It can only beat monsters of ${s.weapon.limit} or less.`}</p>
              </div>
              <div className="stack">
                {s.weapon.stack.map((m, i) => (
                  <div className="card-slot" key={m.id}>
                    <CardView card={m} small disabled />
                    <p className="meaning">{i === s.weapon.stack.length - 1 ? `Last kill: ${m.value}` : `Slain: ${m.value}`}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : <p className="meaning">No weapon yet. <span>Click a monster to fight it with your fists.</span></p>}
        </div>

        <div className="pile-panel" style={slotStyle(DECK_SLOT)}>
          <h2 className="zone-label">Deck</h2>
          <div className="card back" aria-label="Deck face down"><span><span className="deck-label">Remaining</span><b className="deck-count">{s.deck.length}</b></span></div>
        </div>
        <div className="pile-panel" style={slotStyle(DISCARD_SLOT)}>
          <h2 className="zone-label">Discard</h2>
          <div className="card back discard-back" aria-label="Discarded pile"><span>Discarded<br />{s.discard.length}</span></div>
        </div>
        <div className="pile-panel avoid-panel" style={slotStyle(AVOID_SLOT)}>
          <h2 className="zone-label">Avoid Room</h2>
          <button type="button" className="card avoid-card" disabled={!canFlee}
            onClick={() => update(fleeRoom)}
            title={s.fledLastRoom ? 'Cannot avoid two rooms in a row' : 'Put all 4 room cards at the bottom of the deck'}
            aria-label="Avoid room card" />
        </div>
      </section>

        {s.outcome && (
          <section className="gameover">
            <h2>{s.outcome === 'win' ? '🏆 You won!' : '💀 You died'}</h2>
            <p><strong>Score: {s.score}</strong> ({s.scoreBreakdown})</p>
            <button className="btn btn-gilded-inset" onClick={() => setShowSeedPopup(true)}>Play again</button>
          </section>
        )}
      </div>
      <div className="rules-zone">
        <button type="button" className="btn btn-gilded-inset" onClick={() => setShowSeedPopup(true)}>New game</button>
        <button type="button" className="btn btn-gilded-inset settings-btn" onClick={() => setShowSettings(true)} aria-label="Settings" title="Settings"><CogIcon /></button>
        <button type="button" className="btn btn-gilded-inset rules-btn" onClick={() => setShowRules(true)}>Rules</button>
        <button type="button" className="btn btn-gilded-inset hint-btn" onClick={() => setShowHint(v => !v)} aria-expanded={showHint}>Hint</button>
      </div>

      {fxOverlays}
      {showRules && <RulesPage onClose={() => setShowRules(false)} />}
      {showSettings && (
        <SettingsPage musicOn={musicOn} setMusicOn={setMusicOn}
          musicVolume={musicVolume} setMusicVolume={setMusicVolume}
          sfxOn={sfxOn} setSfxOn={setSfxOn} sfxVolume={sfxVolume} setSfxVolume={setSfxVolume}
          onClose={() => setShowSettings(false)} />
      )}
      {showSeedPopup && (
        <SeedPopup
          onCancel={() => setShowSeedPopup(false)}
          onStart={startGame} />
      )}
    </main>
  )
}
