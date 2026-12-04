"use client"
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  type Bid,
  type Card,
  type Contract,
  type RubberState,
  type Seat,
  type Suit,
  type TrickCard,
  applyDealToRubber,
  calculateHcp,
  chooseAiBid,
  chooseAiCard,
  createInitialRubberState,
  dealCards,
  getLegalCards,
  getRubberTotals,
  getTrickWinner,
  handSuitOrder,
  isBidHigher,
  isRed,
  isRedBid,
  nextSeat,
  partnerSeat,
  seatNames,
  sortCardsBySuit,
  suitOrder,
} from "../lib/bridge"

type PanelTab = "play" | "rubber" | "history"

const STORAGE_KEY = "bridge-master-rubber-v1"

export default function Home() {
  const [hands, setHands] = useState<Record<Seat, Card[]> | null>(null)
  const [dealNumber, setDealNumber] = useState(1)
  const [turn, setTurn] = useState<Seat>("N")
  const [bids, setBids] = useState<Bid[]>([])
  const [passedOut, setPassedOut] = useState(false)
  const [contract, setContract] = useState<Contract | null>(null)
  const [dummy, setDummy] = useState<Seat | null>(null)
  const [trick, setTrick] = useState<TrickCard[]>([])
  const [tricksWon, setTricksWon] = useState<Record<Seat, number>>({
    N: 0,
    E: 0,
    S: 0,
    W: 0,
  })
  const [message, setMessage] = useState("Rozdanie gotowe. Zaczyna North.")
  const [lastDealSummary, setLastDealSummary] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<PanelTab>("play")
  const [rubber, setRubber] = useState<RubberState>(() =>
    createInitialRubberState(),
  )
  const [storageReady, setStorageReady] = useState(false)

  // Wczytanie zapisu robra i historii po stronie klienta (bez błędów hydratacji)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as RubberState
        if (parsed && Array.isArray(parsed.games) && Array.isArray(parsed.deals)) {
          setRubber(parsed)
          setDealNumber(parsed.deals.length + 1)
        }
      }
    } catch {
      // Ignoruj uszkodzony zapis w localStorage
    } finally {
      setStorageReady(true)
    }
  }, [])

  // Automatyczny zapis zmian robra i historii rozgrywek
  useEffect(() => {
    if (!storageReady) return
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rubber))
    } catch {
      // Ignoruj błędy limitu pamięci przeglądarki
    }
  }, [rubber, storageReady])

  const startDeal = useCallback((increment = true) => {
    setHands(dealCards())
    if (increment) setDealNumber((prev) => prev + 1)
    setTurn("N")
    setBids([])
    setPassedOut(false)
    setContract(null)
    setDummy(null)
    setTrick([])
    setTricksWon({ N: 0, E: 0, S: 0, W: 0 })
    setLastDealSummary(null)
    setMessage("Rozdanie gotowe. Zaczyna North.")
  }, [])

  const newDeal = useCallback(
    (increment = true) => {
      if (rubber.finishedWinner) {
        setRubber((prev) =>
          createInitialRubberState(prev.completedRubbers, prev.rubberNumber + 1),
        )
        setDealNumber(1)
        startDeal(false)
        return
      }
      startDeal(increment)
    },
    [rubber.finishedWinner, startDeal],
  )

  const resetAllScores = () => {
    setRubber(createInitialRubberState([], 1))
    setDealNumber(1)
    startDeal(false)
  }

  useEffect(() => {
    startDeal(false)
  }, [startDeal])

  const lastBid = [...bids].reverse().find((bid) => !bid.pass)

  const sortedHand = useMemo(
    () => sortCardsBySuit(hands?.S ?? []),
    [hands],
  )
  const handSuitGroups = useMemo(
    () =>
      handSuitOrder
        .map((suit) => ({
          suit,
          cards: sortedHand.filter((card) => card.suit === suit),
        }))
        .filter((group) => group.cards.length > 0),
    [sortedHand],
  )
  const hcp = useMemo(() => calculateHcp(sortedHand), [sortedHand])

  const sortedDummyHand = useMemo(
    () => (dummy && hands?.[dummy] ? sortCardsBySuit(hands[dummy]) : []),
    [dummy, hands],
  )

  const currentLead = trick[0]?.card.suit
  const totalTricks = tricksWon.N + tricksWon.E + tricksWon.S + tricksWon.W

  const playSeat = useCallback(
    (seat: Seat) =>
      seat === "S" || (dummy === seat && contract?.declarer === "S"),
    [dummy, contract?.declarer],
  )

  const applyBid = useCallback((bid: Bid, currentBids: Bid[]) => {
    const nextBids = [...currentBids, bid]
    setBids(nextBids)

    const lastNonPassIdx = nextBids.findLastIndex((item) => !item.pass)
    const consecutivePasses =
      lastNonPassIdx === -1
        ? nextBids.length
        : nextBids.length - lastNonPassIdx - 1

    if (lastNonPassIdx === -1 && nextBids.length >= 4) {
      setPassedOut(true)
      setMessage("Wszyscy spasowali — nowe rozdanie.")
      return
    }

    if (lastNonPassIdx !== -1 && consecutivePasses >= 3) {
      const finalBid = nextBids[lastNonPassIdx]
      if (!finalBid.level || !finalBid.suit) return

      const winningSide =
        finalBid.seat === "N" || finalBid.seat === "S"
          ? new Set<Seat>(["N", "S"])
          : new Set<Seat>(["E", "W"])
      const declarer =
        nextBids.find(
          (item) =>
            !item.pass &&
            item.suit === finalBid.suit &&
            winningSide.has(item.seat),
        )?.seat ?? finalBid.seat

      const partner = partnerSeat[declarer]
      setContract({
        level: finalBid.level,
        suit: finalBid.suit,
        declarer,
        text: `${finalBid.level}${finalBid.suit}`,
      })
      setDummy(partner)
      setTurn(nextSeat[declarer])
      setMessage(
        `Kontrakt ${finalBid.level}${finalBid.suit}. Rozgrywa ${seatNames[declarer]}, dziadek to ${seatNames[partner]}.`,
      )
      return
    }

    const following = nextSeat[bid.seat]
    setTurn(following)
    setMessage(
      following === "S"
        ? "Twoja odzywka."
        : `${seatNames[following]} licytuje...`,
    )
  }, [])

  useEffect(() => {
    if (!passedOut) return
    const timer = window.setTimeout(() => startDeal(true), 1000)
    return () => window.clearTimeout(timer)
  }, [passedOut, startDeal])

  useEffect(() => {
    if (!hands || contract || passedOut || turn === "S") return
    const timer = window.setTimeout(() => {
      const aiBid = chooseAiBid(hands[turn], turn, bids)
      applyBid(aiBid, bids)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [hands, contract, passedOut, turn, bids, applyBid])

  const announceBid = (level: number, suit: Suit | "NT") => {
    if (contract || passedOut || turn !== "S") return
    if (!isBidHigher(level, suit, lastBid)) {
      setMessage("Ta odzywka musi być wyższa od poprzedniej.")
      return
    }
    applyBid({ seat: "S", text: `${level}${suit}`, level, suit }, bids)
  }

  const pass = () => {
    if (contract || passedOut || turn !== "S") return
    applyBid({ seat: "S", text: "Pas", pass: true }, bids)
  }

  const resolveTrick = useCallback(
    (currentTrick: TrickCard[]) => {
      if (!contract || currentTrick.length !== 4) return
      const winner = getTrickWinner(currentTrick, contract.suit)
      const nextWins = {
        ...tricksWon,
        [winner.seat]: tricksWon[winner.seat] + 1,
      }
      const completedTricks = nextWins.N + nextWins.E + nextWins.S + nextWins.W
      setTricksWon(nextWins)
      setTrick([])

      if (completedTricks >= 13) {
        const partnership =
          contract.declarer === "N" || contract.declarer === "S"
            ? nextWins.N + nextWins.S
            : nextWins.E + nextWins.W

        const { nextRubber, dealRecord } = applyDealToRubber(
          rubber,
          contract,
          partnership,
          dealNumber,
        )
        setRubber(nextRubber)
        setLastDealSummary(dealRecord.summary)

        if (nextRubber.finishedWinner) {
          setMessage(
            `Koniec rozdania: ${dealRecord.summary}. Robber #${nextRubber.rubberNumber} wygrywa para ${nextRubber.finishedWinner} (+${nextRubber.rubberBonus} pkt)!`,
          )
        } else {
          setMessage(`Koniec rozdania: ${dealRecord.summary}.`)
        }
        return
      }

      setTurn(winner.seat)
      setMessage(
        `${seatNames[winner.seat]} bierze lewę. Lewy NS: ${nextWins.N + nextWins.S} · EW: ${nextWins.E + nextWins.W}.`,
      )
    },
    [contract, tricksWon, rubber, dealNumber],
  )

  useEffect(() => {
    if (!hands || !contract || trick.length !== 4) return
    const timer = window.setTimeout(() => resolveTrick(trick), 750)
    return () => window.clearTimeout(timer)
  }, [hands, contract, trick, resolveTrick])

  useEffect(() => {
    if (
      !hands ||
      !contract ||
      trick.length >= 4 ||
      totalTricks >= 13 ||
      playSeat(turn)
    )
      return

    const timer = window.setTimeout(() => {
      if (trick.some((item) => item.seat === turn)) return
      const chosen = chooseAiCard(hands[turn], turn, trick, contract)
      if (!chosen) return

      const nextTrick = [...trick, { seat: turn, card: chosen }]
      setHands((old) =>
        old
          ? {
              ...old,
              [turn]: old[turn].filter((item) => item.id !== chosen.id),
            }
          : old,
      )
      setTrick(nextTrick)

      if (nextTrick.length < 4) {
        const following = nextSeat[turn]
        setTurn(following)
        setMessage(
          playSeat(following)
            ? `Twoja kolej (${seatNames[following]}). Wybierz kartę.`
            : `${seatNames[following]} myśli...`,
        )
      } else {
        setMessage("Rozstrzyganie lewy...")
      }
    }, 450)

    return () => window.clearTimeout(timer)
  }, [hands, contract, trick, totalTricks, turn, playSeat])

  const playCard = (seat: Seat, card: Card) => {
    if (
      !hands ||
      !contract ||
      trick.length >= 4 ||
      !playSeat(seat) ||
      turn !== seat ||
      trick.some((item) => item.seat === seat)
    )
      return

    const legal = getLegalCards(hands[seat], currentLead)
    if (!legal.some((item) => item.id === card.id)) return

    const nextTrick = [...trick, { seat, card }]
    setHands({
      ...hands,
      [seat]: hands[seat].filter((item) => item.id !== card.id),
    })
    setTrick(nextTrick)

    if (nextTrick.length < 4) {
      const following = nextSeat[seat]
      setTurn(following)
      setMessage(
        playSeat(following)
          ? `Twoja kolej (${seatNames[following]}). Wybierz kartę.`
          : `${seatNames[following]} myśli...`,
      )
    } else {
      setMessage("Rozstrzyganie lewy...")
    }
  }

  const bidButtons = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => index + 1).flatMap((level) =>
        suitOrder.map((suit) => ({ level, suit })),
      ),
    [],
  )

  if (!hands) return <main className='loading'>Przygotowuję rozdanie…</main>

  const nsTricks = tricksWon.N + tricksWon.S
  const ewTricks = tricksWon.E + tricksWon.W
  const nsVul = rubber.gamesWonNS >= 1
  const ewVul = rubber.gamesWonEW >= 1
  const currentGame = rubber.games[rubber.games.length - 1]
  const rubberTotals = getRubberTotals(rubber)

  const southLegalIds = new Set(
    getLegalCards(hands.S, currentLead).map((item) => item.id),
  )
  const dummyLegalIds = new Set(
    dummy ? getLegalCards(hands[dummy], currentLead).map((item) => item.id) : [],
  )

  const getSeatRole = (seat: Seat) => {
    if (!contract) return undefined
    if (contract.declarer === seat) return "Rozgrywający"
    if (dummy === seat) return "Dziadek"
    return undefined
  }

  return (
    <main className='app-shell'>
      <header className='topbar'>
        <div>
          <p className='eyebrow'>BRIDGE MASTER · STÓŁ 01</p>
          <h1>Wieczorny brydż</h1>
        </div>
        <div className='top-actions'>
          <span className='deal-pill'>
            Robber #{rubber.rubberNumber} · Rozdanie #{dealNumber}
          </span>
          <span className='status-pill'>
            <i /> Partie {rubber.gamesWonNS}:{rubber.gamesWonEW}
          </span>
          <button className='ghost-button' onClick={() => newDeal(true)}>
            {rubber.finishedWinner ? "★ Nowy robber" : "↻ Nowe rozdanie"}
          </button>
        </div>
      </header>

      <section className='workspace-grid'>
        <div className='left-column'>
          <div className='table-area'>
            <div className='table-scoreboard'>
              <span>
                NS <strong>{nsTricks}</strong>
                {nsVul && <em className='vul-badge'>Po partii</em>}
              </span>
              <span className='sep'>·</span>
              <span>
                EW <strong>{ewTricks}</strong>
                {ewVul && <em className='vul-badge'>Po partii</em>}
              </span>
              <span className='sep'>|</span>
              <span className='below-mini'>
                Pod kreską: {currentGame.belowNS}/{currentGame.belowEW}
              </span>
            </div>

            <div className='player north'>
              <PlayerBadge
                seat='N'
                active={turn === "N" && totalTricks < 13}
                count={hands.N.length}
                role={getSeatRole("N")}
              />
            </div>
            <div className='player west'>
              <PlayerBadge
                seat='W'
                active={turn === "W" && totalTricks < 13}
                count={hands.W.length}
                role={getSeatRole("W")}
              />
            </div>

            <div className='felt'>
              <div className='felt-ring' />
              <span className='compass-mark compass-n'>N</span>
              <span className='compass-mark compass-e'>E</span>
              <span className='compass-mark compass-s'>S</span>
              <span className='compass-mark compass-w'>W</span>

              <div className='center-note'>
                <span>{contract ? `Kontrakt ${contract.text}` : "Aukcja"}</span>
                <strong>
                  {contract ? `${totalTricks} / 13 lew` : "Licytacja trwa"}
                </strong>
              </div>

              {trick.map(({ seat, card }) => (
                <div
                  key={`${seat}-${card.id}`}
                  className={`played-card played-${seat} ${isRed(card.suit) ? "red" : ""}`}
                >
                  <CardView card={card} />
                </div>
              ))}
            </div>

            <div className='player east'>
              <PlayerBadge
                seat='E'
                active={turn === "E" && totalTricks < 13}
                count={hands.E.length}
                role={getSeatRole("E")}
              />
            </div>
            <div className='player south'>
              <PlayerBadge
                seat='S'
                active={turn === "S" && totalTricks < 13}
                count={hands.S.length}
                role={getSeatRole("S")}
              />
            </div>
          </div>

          <section className='hand-panel'>
            <div className='hand-heading'>
              <div>
                <p className='eyebrow'>TWOJA RĘKA · SOUTH</p>
                <h2>Wybierz kartę</h2>
              </div>
              <div className='hand-meta'>
                <span className='suit-summary'>
                  {handSuitOrder.map((suit) => {
                    const count = sortedHand.filter(
                      (card) => card.suit === suit,
                    ).length
                    return (
                      <span
                        key={suit}
                        className={isRed(suit) ? "red-suit" : undefined}
                      >
                        {suit}
                        {count}
                      </span>
                    )
                  })}
                </span>
                <span className='hcp-badge'>{hcp} PC</span>
                <span>{sortedHand.length} kart</span>
              </div>
            </div>

            <div className='hand-suits-row'>
              {handSuitGroups.map((group) => (
                <div key={group.suit} className='suit-group'>
                  {group.cards.map((card) => {
                    const isPlayable =
                      Boolean(contract) &&
                      trick.length < 4 &&
                      turn === "S" &&
                      southLegalIds.has(card.id)
                    return (
                      <button
                        key={card.id}
                        className={`card-button ${isRed(card.suit) ? "red" : ""} ${isPlayable ? "playable" : ""}`}
                        disabled={!isPlayable}
                        onClick={() => playCard("S", card)}
                      >
                        <CardView card={card} />
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            {dummy && dummy !== "S" && contract?.declarer === "S" && (
              <div className='dummy-row'>
                <span className='dummy-label'>
                  Dziadek · {seatNames[dummy]}:
                </span>
                {sortedDummyHand.map((card) => {
                  const isDummyPlayable =
                    trick.length < 4 &&
                    turn === dummy &&
                    dummyLegalIds.has(card.id)
                  return (
                    <button
                      key={card.id}
                      className={`card-button ${isRed(card.suit) ? "red" : ""} ${isDummyPlayable ? "playable" : ""}`}
                      disabled={!isDummyPlayable}
                      onClick={() => playCard(dummy, card)}
                    >
                      <CardView card={card} compact />
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        <aside className='side-panel'>
          <div className='panel-heading'>
            <div>
              <p className='eyebrow'>PANEL GRY</p>
              <h2>
                {activeTab === "play"
                  ? contract
                    ? "Rozgrywka"
                    : "Twoja licytacja"
                  : activeTab === "rubber"
                    ? `Robber #${rubber.rubberNumber}`
                    : "Historia rozdań"}
              </h2>
            </div>
            <span className='round'>
              {contract ? `${totalTricks}/13` : `${bids.length} odz.`}
            </span>
          </div>

          <div className='panel-tabs' role='tablist' aria-label='Widok panelu'>
            <button
              role='tab'
              aria-selected={activeTab === "play"}
              className={activeTab === "play" ? "active" : undefined}
              onClick={() => setActiveTab("play")}
            >
              Gra
            </button>
            <button
              role='tab'
              aria-selected={activeTab === "rubber"}
              className={activeTab === "rubber" ? "active" : undefined}
              onClick={() => setActiveTab("rubber")}
            >
              Robber ({rubber.gamesWonNS}:{rubber.gamesWonEW})
            </button>
            <button
              role='tab'
              aria-selected={activeTab === "history"}
              className={activeTab === "history" ? "active" : undefined}
              onClick={() => setActiveTab("history")}
            >
              Zapis ({rubber.deals.length})
            </button>
          </div>

          {activeTab === "play" && (
            <>
              <div className='message'>{message}</div>

              {contract && dummy ? (
                <div className='contract-card'>
                  <div className='contract-top'>
                    <div>
                      <span>Kontrakt</span>
                      <strong>{contract.text}</strong>
                    </div>
                    <div>
                      <span>Cel</span>
                      <small>{contract.level + 6} lew</small>
                    </div>
                  </div>
                  <small>
                    Rozgrywa {seatNames[contract.declarer]} · Dziadek{" "}
                    {seatNames[dummy]}
                  </small>
                  <div className='trick-progress'>
                    <div className='trick-progress-labels'>
                      <span>NS: {nsTricks}</span>
                      <span>EW: {ewTricks}</span>
                    </div>
                    <div className='progress-track'>
                      <div
                        className='progress-ns'
                        style={{ width: `${(nsTricks / 13) * 100}%` }}
                      />
                      <div
                        className='progress-ew'
                        style={{ width: `${(ewTricks / 13) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className='auction-header-row'>
                    <span>N</span>
                    <span>E</span>
                    <span>S</span>
                    <span>W</span>
                  </div>
                  <div className='auction-list'>
                    {bids.length ? (
                      bids.map((bid, index) => (
                        <div
                          key={`${bid.seat}-${index}`}
                          className={`auction-cell ${bid.pass ? "pass" : ""} ${!bid.pass && isRedBid(bid.text) ? "red-bid" : ""}`}
                        >
                          {bid.text}
                        </div>
                      ))
                    ) : (
                      <p className='empty'>Odzywki pojawią się tutaj</p>
                    )}
                  </div>
                </>
              )}

              {!contract && (
                <div className='bid-controls'>
                  <div className='bid-grid'>
                    {bidButtons.map(({ level, suit }) => {
                      const canBid =
                        !passedOut &&
                        turn === "S" &&
                        isBidHigher(level, suit, lastBid)
                      return (
                        <button
                          key={`${level}-${suit}`}
                          className={
                            suit === "♥" || suit === "♦"
                              ? "red-suit"
                              : undefined
                          }
                          disabled={!canBid}
                          onClick={() => announceBid(level, suit)}
                        >
                          {level}
                          {suit}
                        </button>
                      )
                    })}
                  </div>
                  <button
                    className='pass-button'
                    disabled={passedOut || turn !== "S"}
                    onClick={pass}
                  >
                    Pas
                  </button>
                </div>
              )}

              {contract && (
                <div className='score-box'>
                  <span>Wynik robra (NS : EW)</span>
                  <strong>
                    {rubberTotals.totalNS} : {rubberTotals.totalEW}
                  </strong>
                  <small>
                    {lastDealSummary ?? `${totalTricks} / 13 rozegranych lew`}
                  </small>
                </div>
              )}

              {rubber.finishedWinner && (
                <div className='rubber-banner'>
                  <strong>
                    Robber #{rubber.rubberNumber} wygrany przez{" "}
                    {rubber.finishedWinner}!
                  </strong>
                  <p>
                    Premia +{rubber.rubberBonus} pkt nad kreską. Kliknij poniżej,
                    aby rozpocząć kolejnego robra.
                  </p>
                  <button
                    className='ghost-button'
                    onClick={() => newDeal(true)}
                  >
                    ★ Rozpocznij nowy robber
                  </button>
                </div>
              )}

              <div className='rules'>
                <b>System robra</b>
                <p>
                  100 pkt pod kreską daje partię (Po partii). Wygranie 2 partii
                  kończy robra z premią +700 (2:0) lub +500 (2:1).
                </p>
              </div>
            </>
          )}

          {activeTab === "rubber" && (
            <div className='rubber-view'>
              <div className='rubber-status-row'>
                <div className={`side-pill ${nsVul ? "vul" : ""}`}>
                  <span>NS (Ty + N)</span>
                  <strong>
                    {rubber.gamesWonNS} {rubber.gamesWonNS === 1 ? "partia" : "partie"}
                  </strong>
                  <small>{nsVul ? "Po partii" : "Przed partią"}</small>
                </div>
                <div className={`side-pill ${ewVul ? "vul" : ""}`}>
                  <span>EW (E + W)</span>
                  <strong>
                    {rubber.gamesWonEW} {rubber.gamesWonEW === 1 ? "partia" : "partie"}
                  </strong>
                  <small>{ewVul ? "Po partii" : "Przed partią"}</small>
                </div>
              </div>

              <div className='rubber-sheet'>
                <div className='sheet-header'>
                  <span>NS</span>
                  <span>Kreska</span>
                  <span>EW</span>
                </div>

                <div className='sheet-section'>
                  <div className='sheet-label'>Nad kreską (premie i wpadki)</div>
                  <div className='sheet-row above'>
                    <strong>{rubber.aboveNS}</strong>
                    <span>Premie</span>
                    <strong>{rubber.aboveEW}</strong>
                  </div>
                </div>

                <div className='sheet-divider' />

                <div className='sheet-section'>
                  <div className='sheet-label'>Pod kreską (partie do 100 pkt)</div>
                  {rubber.games.map((game, idx) => (
                    <div
                      key={idx}
                      className={`sheet-row game-row ${game.winner ? "won" : ""}`}
                    >
                      <strong className={game.winner === "NS" ? "win" : undefined}>
                        {game.belowNS}
                      </strong>
                      <span>Partia {idx + 1}</span>
                      <strong className={game.winner === "EW" ? "win" : undefined}>
                        {game.belowEW}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className='sheet-total'>
                  <strong>{rubberTotals.totalNS}</strong>
                  <span>Suma robra</span>
                  <strong>{rubberTotals.totalEW}</strong>
                </div>
              </div>

              {rubber.completedRubbers.length > 0 && (
                <div className='completed-rubbers'>
                  <div className='sheet-label'>Zakończone robry</div>
                  {rubber.completedRubbers.slice(0, 5).map((item) => (
                    <div key={item.id} className='completed-rubber-item'>
                      <span>
                        Wygrało <b>{item.winner}</b> ({item.gamesNS}:{item.gamesEW})
                      </span>
                      <span>
                        {item.totalNS} : {item.totalEW}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className='rubber-actions'>
                {rubber.finishedWinner && (
                  <button
                    className='ghost-button'
                    onClick={() => newDeal(true)}
                  >
                    ★ Nowy robber
                  </button>
                )}
                <button
                  className='reset-button'
                  onClick={resetAllScores}
                >
                  Wyczyść zapis
                </button>
              </div>
            </div>
          )}

          {activeTab === "history" && (
            <div className='history-view'>
              {rubber.deals.length === 0 ? (
                <p className='empty-history'>
                  Brak zapisanych rozdań w bieżącym robrze. Rozegraj rozdanie do
                  końca (13 lew), aby zapisać wynik.
                </p>
              ) : (
                <div className='history-list'>
                  {rubber.deals.map((deal) => (
                    <div key={deal.id} className='history-item'>
                      <div className='history-top'>
                        <strong>
                          #{deal.dealNumber} · {deal.contractText} (
                          {deal.declarer})
                        </strong>
                        <span className='history-time'>{deal.timestamp}</span>
                      </div>
                      <div className='history-meta'>
                        <span>
                          Lewy: {deal.tricksMade}/{deal.tricksRequired}
                        </span>
                        <span>
                          {deal.vulnerable ? "Po partii" : "Przed partią"}
                        </span>
                      </div>
                      <p className='history-summary'>{deal.summary}</p>
                      {deal.rubberBonus && (
                        <span className='history-bonus'>
                          ★ Premia za robra: +{deal.rubberBonus} pkt
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </section>

      <footer>
        <span>♠ ♥ ♣ ♦</span>
        <span>
          Brydż robrowy · Zapis rozgrywek zapisywany lokalnie w przeglądarce
        </span>
      </footer>
    </main>
  )
}

function PlayerBadge({
  seat,
  active,
  count,
  role,
}: {
  seat: Seat
  active: boolean
  count: number
  role?: string
}) {
  return (
    <div className={`player-badge ${active ? "active" : ""}`}>
      <div className='avatar'>{seat}</div>
      <div className='player-meta'>
        <div className='player-name-row'>
          <strong>{seat === "S" ? "Ty" : seatNames[seat]}</strong>
          {role && <span className='role-tag'>{role}</span>}
        </div>
        <span className='sub'>{active ? "Twoja kolej" : `${count} kart`}</span>
      </div>
    </div>
  )
}

function CardView({ card, compact }: { card: Card; compact?: boolean }) {
  return (
    <span className={`card-face ${compact ? "dummy-card-face" : ""}`}>
      <span>{card.rank}</span>
      <span className='card-suit'>{card.suit}</span>
    </span>
  )
}
