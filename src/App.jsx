import { useState } from 'react'
import './App.css'
import { slotStyle, roomSlotStyle, WEAPON_SLOT, DECK_SLOT, DISCARD_SLOT, AVOID_SLOT } from './tableConfig.js'

const SUITS = {
  spade: { symbol: '♠', name: 'Spades', color: 'black', type: 'monster' },
  club: { symbol: '♣', name: 'Clubs', color: 'black', type: 'monster' },
  diamond: { symbol: '♦', name: 'Diamonds', color: 'red', type: 'weapon' },
  heart: { symbol: '♥', name: 'Hearts', color: 'red', type: 'potion' },
}
const TYPE_LABEL = { monster: 'Monster', weapon: 'Weapon', potion: 'Potion' }

function cardValue(rank) {
  if (rank === 'A') return 14
  if (rank === 'K') return 13
  if (rank === 'Q') return 12
  if (rank === 'J') return 11
  return Number(rank)
}

function createDeck() {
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
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

function newGame() {
  const deck = createDeck()
  const room = deck.splice(0, 4)
  return {
    hp: 20, deck, room, weapon: null, discard: [],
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
    while (s.room.length < 4 && s.deck.length > 0) s.room.push(s.deck.shift())
    say(s, 'Room done. One card stays for the next room.')
  }
}

function resolveWeapon(s, card) {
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
    say(s, `Potion healed you. Health ${s.hp} to ${healed}.`)
    s.hp = healed
    s.potionUsedThisTurn = true
  }
  s.discard.push(card)
}

function resolveMonster(s, card, useWeapon) {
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
  s.deck.push(...s.room)
  s.room = s.deck.splice(0, 4)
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
  const sym = SUITS[card.suit].symbol
  if (card.type === 'weapon') {
    return s.weapon
      ? `Weapon ${card.value}: take it. Your old weapon and its monsters are thrown away.`
      : `Weapon ${card.value}: take it. It reduces monster damage by ${card.value}.`
  }
  if (card.type === 'potion') {
    if (s.potionUsedThisTurn) return `Has no effect (you already healed this room).`
    const heal = Math.min(card.value, 20 - s.hp)
    return s.hp >= 20
      ? `Has no effect.`
      : `Heal ${heal} health (${s.hp} to ${s.hp + heal}). Only one potion works per room.`
  }
  // monster
  if (!s.weapon) return `${sym} Monster ${card.value}: fight it with your fists and take ${card.value} damage.`
  if (canUseWeaponOn(s, card)) {
    const dmg = Math.max(0, card.value - s.weapon.card.value)
    return `${sym} Monster ${card.value}: your weapon can beat it. With weapon: take ${dmg} damage. With fists: ${card.value} damage.`
  }
  return `${sym} Monster ${card.value}: your weapon cannot beat it (limit ${s.weapon.limit}). With fists: take ${card.value} damage.`
}

// Sprite sheet /cards.jpeg: 13 cols (A,2..10,J,Q,K) × 4 rows (♠ ♥ ♦ ♣)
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

export default function App() {
  const [s, setS] = useState(newGame)
  const update = fn => setS(prev => (prev.outcome ? prev : fn(clone(prev))))
  const pending = s.room.find(c => c.id === s.pendingMonsterId) || null
  const canFlee = !s.outcome && s.resolvedThisTurn === 0 && s.room.length === 4 && !s.fledLastRoom && s.deck.length > 0 && !pending
  const finalStretch = s.deck.length === 0 && !s.outcome

  return (
    <main className="app stage">
      <header>
        <h1>Scoundrel</h1>
        <div className="hp-wrap" aria-label={`Health ${Math.max(0, s.hp)} of 20`}>
          <span>❤️ {Math.max(0, s.hp)} / 20 health</span>
          <div className="hp-bar"><div style={{ width: `${Math.max(0, Math.min(20, s.hp)) * 5}%` }} /></div>
          <span>Deck: {s.deck.length} cards</span>
          <span>Discard: {s.discard.length}</span>
        </div>
        <button className="btn" onClick={() => setS(newGame())}>New game</button>
      </header>

      <section className="next-choice" role="status" aria-live="polite">
        <strong>{nextChoice(s, pending, canFlee).title}</strong>
        <span>{nextChoice(s, pending, canFlee).detail}</span>
      </section>

      <div className="table-wrap">
        <img className="table-img" src="/table.png" alt="" />
      <section className="room-zone">

        <div className="room">
          {s.room.map((card, i) => (
            <div className="card-slot room-slot" key={card.id} style={roomSlotStyle(i)}>
              <CardView card={card} selected={pending?.id === card.id}
                disabled={!!s.outcome || !!pending}
                onClick={() => update(st => takeCard(st, card.id, undefined))} />
              <p className="meaning">{cardMeaning(s, card)}</p>
            </div>
          ))}
          {s.room.length === 0 && !s.outcome && <p>No cards in room.</p>}
        </div>

        {pending && (
          <section className="combat-choice">
            <h3>Fight {pending.rank}{SUITS[pending.suit].symbol} - {TYPE_LABEL[pending.type]} ({pending.value})</h3>
            <p className="meaning">{canUseWeaponOn(s, pending)
              ? `Your ${s.weapon.card.rank}♦ weapon can beat this monster. After this kill, the weapon can only beat monsters of ${pending.value} or less.`
              : `Your ${s.weapon.card.rank}♦ weapon can only beat monsters of ${s.weapon.limit} or less (its last kill). This monster is ${pending.value}, so it is too strong for the weapon. The weapon stays ready for weaker monsters.`}</p>
            <div className="row">
              <button className="btn primary combat-btn" disabled={!canUseWeaponOn(s, pending)}
                onClick={() => update(st => takeCard(st, pending.id, true))}>
                <span className="btn-line">{canUseWeaponOn(s, pending) ? `Use your ${s.weapon.card.rank}♦ weapon` : "🔒 Weapon can't be used"}</span>
                <span className="btn-line btn-sub">{canUseWeaponOn(s, pending) ? `Take ${Math.max(0, pending.value - s.weapon.card.value)} damage` : `Monster ${pending.value} > your limit ${s.weapon.limit}`}</span>
              </button>
              <button className="btn combat-btn" onClick={() => update(st => takeCard(st, pending.id, false))}>
                <span className="btn-line">Use your fists</span>
                <span className="btn-line btn-sub">Take {pending.value} damage</span>
              </button>
              <button className="btn" onClick={() => setS(prev => ({ ...prev, pendingMonsterId: null }))}>Cancel</button>
            </div>
          </section>
        )}
      </section>

      <section className="bottom-zone">
        <div className="weapon-zone" style={slotStyle(WEAPON_SLOT)}>
          <h2 className="zone-label">Your weapon</h2>
          {s.weapon ? (
            <div className="weapon-display">
              <div className="card-slot">
                <CardView card={s.weapon.card} disabled />
                <p className="meaning">Weapon {s.weapon.card.value}: monsters do {s.weapon.card.value} less damage to you.
                  {s.weapon.limit === null ? ' It can beat any monster.' : ` It can only beat monsters of ${s.weapon.limit} or less. Its last kill was ${s.weapon.limit}.`}</p>
              </div>
              <div className="stack">
                {s.weapon.stack.map((m, i) => (
                  <div className="card-slot" key={m.id}>
                    <CardView card={m} small disabled />
                    <p className="meaning">{i === s.weapon.stack.length - 1 ? `Last kill: ${m.value}` : `Slain: ${m.value}`}</p>
                  </div>
                ))}
                {s.weapon.stack.length === 0 && <p className="meaning">You have not killed a monster with this weapon yet.</p>}
              </div>
            </div>
          ) : <p className="meaning">No weapon yet. <span>Click a monster to fight it with your fists.</span></p>}
        </div>

        <div className="pile-panel" style={slotStyle(DECK_SLOT)}>
          <h2 className="zone-label">Deck</h2>
          <div className="card back" aria-label="Deck face down"><span>🂠<br />{s.deck.length}</span></div>
          <p className="meaning">Deck: {s.deck.length} cards left.</p>
        </div>
        <div className="pile-panel" style={slotStyle(DISCARD_SLOT)}>
          <h2 className="zone-label">Discard</h2>
          <div className="card back discard-back" aria-label="Discard pile"><span>Discard<br />{s.discard.length}</span></div>
          <p className="meaning">Discard pile: {s.discard.length} cards. Used cards stay here.</p>
        </div>
        <button type="button" className="card avoid-card" style={slotStyle(AVOID_SLOT)} disabled={!canFlee}
          onClick={() => update(fleeRoom)}
          title={s.fledLastRoom ? 'Cannot avoid two rooms in a row' : 'Put all 4 room cards at the bottom of the deck'}
          aria-label="Avoid room card">
          <span className="avoid-title">Avoid<br />Room</span>
          <span className="avoid-sub">{s.fledLastRoom ? '(already used: you cannot skip two rooms in a row)' : 'Put the room cards at the bottom of the deck'}</span>
        </button>
      </section>

        {s.outcome && (
          <section className="gameover">
            <h2>{s.outcome === 'win' ? '🏆 You won!' : '💀 You died'}</h2>
            <p><strong>Score: {s.score}</strong> ({s.scoreBreakdown})</p>
            <button className="btn primary" onClick={() => setS(newGame())}>Play again</button>
          </section>
        )}
      </div>
      <aside className="log-zone">
        <h2>Recent events</h2>
        <ul>{s.log.slice(0, 3).map((l, i) => <li key={i}>{l}</li>)}</ul>
        <p className="legend">♣♠ Monsters hurt you · ♦ Weapons reduce damage · ♥ Potions heal you (1 per room) · Pick 3 of 4 cards · You cannot skip two rooms in a row</p>
      </aside>
    </main>
  )
}
