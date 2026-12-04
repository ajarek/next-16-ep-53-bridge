export type Suit = "♣" | "♦" | "♥" | "♠"
export type Seat = "N" | "E" | "S" | "W"
export type Side = "NS" | "EW"

export type Card = {
  id: string
  suit: Suit
  rank: string
  value: number
}

export type Bid = {
  seat: Seat
  text: string
  level?: number
  suit?: Suit | "NT"
  pass?: boolean
}

export type Contract = {
  level: number
  suit: Suit | "NT"
  declarer: Seat
  text: string
}

export type TrickCard = {
  seat: Seat
  card: Card
}

export type DealRecord = {
  id: string
  dealNumber: number
  contractText: string
  declarer: Seat
  declarerSide: Side
  vulnerable: boolean
  tricksMade: number
  tricksRequired: number
  belowPoints: number
  abovePoints: number
  penaltyPoints: number
  summary: string
  rubberBonus?: number
  timestamp: string
}

export type RubberGame = {
  belowNS: number
  belowEW: number
  winner: Side | null
}

export type CompletedRubber = {
  id: string
  winner: Side
  gamesNS: number
  gamesEW: number
  totalNS: number
  totalEW: number
  dealsCount: number
  finishedAt: string
}

export type RubberState = {
  rubberNumber: number
  games: RubberGame[]
  aboveNS: number
  aboveEW: number
  gamesWonNS: number
  gamesWonEW: number
  finishedWinner: Side | null
  rubberBonus: number
  deals: DealRecord[]
  completedRubbers: CompletedRubber[]
}

export const suits: Suit[] = ["♣", "♦", "♥", "♠"]
// Naprzemienna kolejność kolorów w ręce (czarny-czerwony-czarny-czerwony)
export const handSuitOrder: Suit[] = ["♠", "♥", "♣", "♦"]
export const ranks = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
]
export const rankValue: Record<string, number> = Object.fromEntries(
  ranks.map((rank, index) => [rank, index + 2]),
)
export const suitOrder: (Suit | "NT")[] = ["♣", "♦", "♥", "♠", "NT"]
export const seatNames: Record<Seat, string> = {
  N: "North",
  E: "East",
  S: "South",
  W: "West",
}
export const nextSeat: Record<Seat, Seat> = { N: "E", E: "S", S: "W", W: "N" }
export const partnerSeat: Record<Seat, Seat> = {
  N: "S",
  S: "N",
  E: "W",
  W: "E",
}

export function seatToSide(seat: Seat): Side {
  return seat === "N" || seat === "S" ? "NS" : "EW"
}

export function otherSide(side: Side): Side {
  return side === "NS" ? "EW" : "NS"
}

export function createInitialRubberState(
  completedRubbers: CompletedRubber[] = [],
  rubberNumber = 1,
): RubberState {
  return {
    rubberNumber,
    games: [{ belowNS: 0, belowEW: 0, winner: null }],
    aboveNS: 0,
    aboveEW: 0,
    gamesWonNS: 0,
    gamesWonEW: 0,
    finishedWinner: null,
    rubberBonus: 0,
    deals: [],
    completedRubbers,
  }
}

export function getRubberTotals(rubber: RubberState) {
  const belowTotalNS = rubber.games.reduce((sum, g) => sum + g.belowNS, 0)
  const belowTotalEW = rubber.games.reduce((sum, g) => sum + g.belowEW, 0)
  return {
    belowTotalNS,
    belowTotalEW,
    totalNS: belowTotalNS + rubber.aboveNS,
    totalEW: belowTotalEW + rubber.aboveEW,
  }
}

export function applyDealToRubber(
  rubber: RubberState,
  contract: Contract,
  tricksMade: number,
  dealNumber: number,
): { nextRubber: RubberState; dealRecord: DealRecord } {
  const declarerSide = seatToSide(contract.declarer)
  const defenderSide = otherSide(declarerSide)
  const vulnerable =
    declarerSide === "NS" ? rubber.gamesWonNS >= 1 : rubber.gamesWonEW >= 1
  const target = contract.level + 6

  let belowPoints = 0
  let abovePoints = 0
  let penaltyPoints = 0
  let summary = ""

  if (tricksMade < target) {
    const undertricks = target - tricksMade
    penaltyPoints = undertricks * (vulnerable ? 100 : 50)
    summary = `${undertricks} wpadka (${penaltyPoints} pkt dla ${defenderSide})`
  } else {
    const trickValue = contract.suit === "♣" || contract.suit === "♦" ? 20 : 30
    const ntBonus = contract.suit === "NT" ? 10 : 0
    belowPoints = contract.level * trickValue + ntBonus

    const overtricks = tricksMade - target
    const overtrickPoints = overtricks * trickValue
    const slamBonus =
      contract.level === 6
        ? vulnerable
          ? 750
          : 500
        : contract.level === 7
          ? vulnerable
            ? 1500
            : 1000
          : 0

    abovePoints = overtrickPoints + slamBonus
    const totalWon = belowPoints + abovePoints
    summary =
      overtricks > 0
        ? `Kontrakt wygrany +${overtricks} (${totalWon} pkt)`
        : `Kontrakt wygrany (${totalWon} pkt)`
  }

  const games = rubber.games.map((g) => ({ ...g }))
  const currentGame = games[games.length - 1]

  let aboveNS = rubber.aboveNS
  let aboveEW = rubber.aboveEW
  let gamesWonNS = rubber.gamesWonNS
  let gamesWonEW = rubber.gamesWonEW
  let finishedWinner = rubber.finishedWinner
  let rubberBonus = rubber.rubberBonus
  const completedRubbers = [...rubber.completedRubbers]

  if (penaltyPoints > 0) {
    if (defenderSide === "NS") aboveNS += penaltyPoints
    else aboveEW += penaltyPoints
  } else {
    if (declarerSide === "NS") {
      currentGame.belowNS += belowPoints
      aboveNS += abovePoints
      if (currentGame.belowNS >= 100) {
        currentGame.winner = "NS"
        gamesWonNS += 1
      }
    } else {
      currentGame.belowEW += belowPoints
      aboveEW += abovePoints
      if (currentGame.belowEW >= 100) {
        currentGame.winner = "EW"
        gamesWonEW += 1
      }
    }

    if (currentGame.winner) {
      if (gamesWonNS >= 2 || gamesWonEW >= 2) {
        finishedWinner = gamesWonNS >= 2 ? "NS" : "EW"
        const loserGames = finishedWinner === "NS" ? gamesWonEW : gamesWonNS
        rubberBonus = loserGames === 0 ? 700 : 500
        if (finishedWinner === "NS") aboveNS += rubberBonus
        else aboveEW += rubberBonus
      } else {
        games.push({ belowNS: 0, belowEW: 0, winner: null })
      }
    }
  }

  const dealRecord: DealRecord = {
    id: `${rubber.rubberNumber}-${dealNumber}-${Date.now()}`,
    dealNumber,
    contractText: contract.text,
    declarer: contract.declarer,
    declarerSide,
    vulnerable,
    tricksMade,
    tricksRequired: target,
    belowPoints,
    abovePoints,
    penaltyPoints,
    summary,
    rubberBonus: rubberBonus > 0 && !rubber.finishedWinner ? rubberBonus : undefined,
    timestamp: new Date().toLocaleTimeString("pl-PL", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  }

  const nextDeals = [dealRecord, ...rubber.deals]

  if (finishedWinner && !rubber.finishedWinner) {
    const draftState: RubberState = {
      ...rubber,
      games,
      aboveNS,
      aboveEW,
      gamesWonNS,
      gamesWonEW,
      finishedWinner,
      rubberBonus,
      deals: nextDeals,
      completedRubbers,
    }
    const totals = getRubberTotals(draftState)
    completedRubbers.unshift({
      id: `rubber-${rubber.rubberNumber}-${Date.now()}`,
      winner: finishedWinner,
      gamesNS: gamesWonNS,
      gamesEW: gamesWonEW,
      totalNS: totals.totalNS,
      totalEW: totals.totalEW,
      dealsCount: nextDeals.length,
      finishedAt: dealRecord.timestamp,
    })
  }

  return {
    nextRubber: {
      ...rubber,
      games,
      aboveNS,
      aboveEW,
      gamesWonNS,
      gamesWonEW,
      finishedWinner,
      rubberBonus,
      deals: nextDeals,
      completedRubbers,
    },
    dealRecord,
  }
}

export function makeDeck() {
  return suits.flatMap((suit) =>
    ranks.map((rank) => ({
      id: `${suit}${rank}`,
      suit,
      rank,
      value: rankValue[rank],
    })),
  )
}

export function shuffle(cards: Card[]) {
  const result = [...cards]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[result[index], result[swap]] = [result[swap], result[index]]
  }
  return result
}

export function dealCards() {
  const shuffled = shuffle(makeDeck())
  return {
    N: shuffled.slice(0, 13),
    E: shuffled.slice(13, 26),
    S: shuffled.slice(26, 39),
    W: shuffled.slice(39, 52),
  } as Record<Seat, Card[]>
}

export function sortCardsBySuit(cards: Card[]) {
  return [...cards].sort((a, b) => {
    const suitDiff =
      handSuitOrder.indexOf(a.suit) - handSuitOrder.indexOf(b.suit)
    if (suitDiff !== 0) return suitDiff
    return b.value - a.value
  })
}

export function calculateHcp(cards: Card[]) {
  return cards.reduce((sum, card) => sum + Math.max(0, card.value - 10), 0)
}

export function isBidHigher(level: number, suit: Suit | "NT", last?: Bid) {
  if (!last?.level || !last.suit) return true
  return (
    level > last.level ||
    (level === last.level &&
      suitOrder.indexOf(suit) > suitOrder.indexOf(last.suit))
  )
}

export function isRed(suit: Suit) {
  return suit === "♦" || suit === "♥"
}

export function isRedBid(text: string) {
  return text.includes("♥") || text.includes("♦")
}

export function getLegalCards(cards: Card[], leadSuit?: Suit): Card[] {
  if (!leadSuit) return cards
  const follows = cards.filter((card) => card.suit === leadSuit)
  return follows.length > 0 ? follows : cards
}

export function getTrickWinner(
  currentTrick: TrickCard[],
  trump: Suit | "NT",
): TrickCard {
  const lead = currentTrick[0].card.suit
  const eligible = currentTrick.filter(
    ({ card }) => card.suit === trump || card.suit === lead,
  )
  return eligible.reduce((best, item) =>
    (item.card.suit === trump && best.card.suit !== trump) ||
    (item.card.suit === best.card.suit && item.card.value > best.card.value)
      ? item
      : best,
  )
}

function doesCardBeat(
  candidate: Card,
  currentBest: Card,
  leadSuit: Suit,
  trump: Suit | "NT",
) {
  const candidateIsTrump = trump !== "NT" && candidate.suit === trump
  const bestIsTrump = trump !== "NT" && currentBest.suit === trump
  if (candidateIsTrump && !bestIsTrump) return true
  if (!candidateIsTrump && bestIsTrump) return false
  if (candidate.suit === currentBest.suit) {
    return candidate.value > currentBest.value
  }
  return candidate.suit === leadSuit && currentBest.suit !== leadSuit
}

export function chooseAiCard(
  cards: Card[],
  seat: Seat,
  currentTrick: TrickCard[],
  contract: Contract,
): Card | undefined {
  const leadSuit = currentTrick[0]?.card.suit
  const legal = getLegalCards(cards, leadSuit)
  if (legal.length <= 1) return legal[0]

  if (!leadSuit) {
    const suitCounts = new Map<Suit, number>()
    for (const card of legal) {
      suitCounts.set(card.suit, (suitCounts.get(card.suit) ?? 0) + 1)
    }
    return [...legal].sort((a, b) => {
      const lenDiff = (suitCounts.get(b.suit) ?? 0) - (suitCounts.get(a.suit) ?? 0)
      if (lenDiff !== 0) return lenDiff
      return b.value - a.value
    })[0]
  }

  const currentWinner = getTrickWinner(currentTrick, contract.suit)
  const partnerWinning = currentWinner.seat === partnerSeat[seat]
  const sortedAsc = [...legal].sort((a, b) => a.value - b.value)
  const hasLeadSuit = legal[0].suit === leadSuit

  if (hasLeadSuit) {
    if (partnerWinning) return sortedAsc[0]
    const winning = sortedAsc.find((card) =>
      doesCardBeat(card, currentWinner.card, leadSuit, contract.suit),
    )
    return winning ?? sortedAsc[0]
  }

  if (!partnerWinning && contract.suit !== "NT") {
    const winningTrump = sortedAsc.find(
      (card) =>
        card.suit === contract.suit &&
        doesCardBeat(card, currentWinner.card, leadSuit, contract.suit),
    )
    if (winningTrump) return winningTrump
  }

  const nonTrump = sortedAsc.filter((card) => card.suit !== contract.suit)
  return nonTrump[0] ?? sortedAsc[0]
}

export function chooseAiBid(cards: Card[], seat: Seat, currentBids: Bid[]): Bid {
  const currentLast = [...currentBids].reverse().find((bid) => !bid.pass)
  const hcp = calculateHcp(cards)
  const suitCounts = suits.map((suit) => ({
    suit,
    count: cards.filter((card) => card.suit === suit).length,
  }))
  const longestSuit = suitCounts.sort((a, b) => b.count - a.count)[0].suit

  if (!currentLast?.level || !currentLast.suit) {
    if (hcp >= 12) {
      return { seat, text: `1${longestSuit}`, level: 1, suit: longestSuit }
    }
    return { seat, text: "Pas", pass: true }
  }

  const candidateSuits: (Suit | "NT")[] = [longestSuit, "NT"]
  for (const level of [currentLast.level, currentLast.level + 1]) {
    if (level > 4) break
    for (const suit of candidateSuits) {
      if (isBidHigher(level, suit, currentLast)) {
        const neededHcp = 10 + level * 2
        if (hcp >= neededHcp) {
          return { seat, text: `${level}${suit}`, level, suit }
        }
      }
    }
  }

  return { seat, text: "Pas", pass: true }
}
