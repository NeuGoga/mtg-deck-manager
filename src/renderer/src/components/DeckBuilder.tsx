import { useState, useEffect, useMemo, useRef } from 'react'
import { Deck, CardData, HydratedCard } from '../types'
import DeckHeader from './DeckHeader'
import DeckToolbar from './DeckToolbar'
import DeckCards from './DeckCards'
import CardModal from './CardModal'
import DeckStats from './DeckStats'

interface DeckBuilderProps {
  activeDeck: Deck
  updateActiveDeck: (updates: Partial<Deck>) => void
  theme: any
  onGoBack: () => void
  onDeleteDeck: (id: number) => void
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function base64ToUint8(base64: string): Uint8Array {
  const normalized = base64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export default function DeckBuilder({
  activeDeck,
  updateActiveDeck,
  theme: t,
  onGoBack,
  onDeleteDeck
}: DeckBuilderProps) {
  const [cardMap, setCardMap] = useState<Record<string, CardData>>({})
  const [searchQuery, setSearchQuery] = useState('')
  const [sortMethod, setSortMethod] = useState('cmc_low')
  const [viewMode, setViewMode] = useState('stacks')
  const [groupMethod, setGroupMethod] = useState('type')

  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showCardSearchModal, setShowCardSearchModal] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const [_hoveredCard, setHoveredCard] = useState<HydratedCard | null>(null)
  const [selectedCard, setSelectedCard] = useState<HydratedCard | null>(null)

  const [importText, setImportText] = useState('')
  const [isImporting, setIsImporting] = useState(false)
  const [importErrors, setImportErrors] = useState<string[]>([])

  const [scryfallQuery, setScryfallQuery] = useState('')
  const [scryfallResults, setScryfallResults] = useState<any[]>([])
  const [isSearchingScryfall, setIsSearchingScryfall] = useState(false)
  const [searchTargetSection, setSearchTargetSection] = useState(
    activeDeck.sections[0] || 'Mainboard'
  )
  const effectiveSearchSection = activeDeck.sections.includes(searchTargetSection)
    ? searchTargetSection
    : activeDeck.sections[0] || 'Mainboard'

  const attemptedHydrateIds = useRef<Set<string>>(new Set())

  useEffect(() => {
    const fetchMissing = async () => {
      const missingIds = Array.from(
        new Set(
          activeDeck.cards
            .filter((c) => !cardMap[c.id] && !attemptedHydrateIds.current.has(c.id))
            .map((c) => c.id)
        )
      )
      if (missingIds.length === 0) return

      missingIds.forEach((id) => attemptedHydrateIds.current.add(id))
      const newCardData = await (window as any).api.hydrateCards(missingIds)
      if (newCardData && Object.keys(newCardData).length > 0) {
        setCardMap((prev) => ({ ...prev, ...newCardData }))
      }
    }
    fetchMissing()
  }, [activeDeck.cards, cardMap])

  const hydratedCards: HydratedCard[] = useMemo(() => {
    return activeDeck.cards
      .filter((c) => cardMap[c.id])
      .map((c) => {
        const dbCard = cardMap[c.id]
        const scryfall_id = dbCard.scryfall_id || dbCard.id
        return { ...dbCard, scryfall_id, ...c }
      })
  }, [activeDeck.cards, cardMap])

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 2500)
  }

  const decodeAndDecompress = async (base64: string): Promise<string> => {
    const bytes = base64ToUint8(base64)
    for (const algo of ['deflate-raw', 'gzip', 'deflate'] as const) {
      try {
        const stream = new Blob([bytes as BlobPart])
          .stream()
          .pipeThrough(new DecompressionStream(algo))
        const text = await new Response(stream).text()
        if (text) return text
      } catch {
        // Try next compression format
      }
    }
    try {
      const plain = new TextDecoder().decode(bytes)
      try {
        return decodeURIComponent(plain)
      } catch {
        return plain
      }
    } catch {
      return base64
    }
  }

  const looksLikeDeckCode = (text: string): boolean => {
    const compact = text.replace(/\s+/g, '')
    return (
      !text.includes(' ') &&
      compact.length >= 8 &&
      /^[A-Za-z0-9+/=_-]+$/.test(compact)
    )
  }

  const handleImport = async () => {
    let parsedText = importText.trim()
    if (!parsedText) return

    setIsImporting(true)
    setImportErrors([])

    if (looksLikeDeckCode(parsedText)) {
      try {
        parsedText = await decodeAndDecompress(parsedText)
      } catch (err) {
        console.error('Failed to decode deck code:', err)
      }
    }

    const lines = parsedText.split(/\r?\n/)

    const newCards = activeDeck.cards.map((c) => ({ ...c }))
    const newSections = new Set(activeDeck.sections)
    const failedCards: string[] = []

    let currentSection = activeDeck.sections[0] || 'Mainboard'
    newSections.add(currentSection)

    const addCardToDeck = (cardData: CardData, quantity: number, targetSection: string) => {
      setCardMap((prev) => ({ ...prev, [cardData.name]: cardData }))
      newSections.add(targetSection)
      const existing = newCards.findIndex(
        (c) => c.id === cardData.name && c.section === targetSection
      )
      if (existing !== -1) {
        newCards[existing] = {
          ...newCards[existing],
          quantity: newCards[existing].quantity + quantity
        }
      } else {
        newCards.push({ id: cardData.name, quantity, section: targetSection })
      }
    }

    let importedTotal = 0

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue

      // 1) New pipe-delimited code format: qty|section|cardName
      const newCodeMatch = trimmed.match(/^(\d+)\|([^|]+)\|(.+)$/)
      // 2) Legacy pipe-delimited code format: qtySection|cardName (e.g. 4Mainboard|Lightning Bolt)
      const legacyCodeMatch = !newCodeMatch ? trimmed.match(/^(\d+)([^|\s][^|]*)\|(.+)$/) : null
      // 3) Standard decklist line: 4 Card Name or 4x Card Name
      const standardMatch =
        !newCodeMatch && !legacyCodeMatch ? trimmed.match(/^(\d+)[xX]?\s+(.+)$/) : null

      if (newCodeMatch || legacyCodeMatch) {
        const match = (newCodeMatch || legacyCodeMatch)!
        const quantity = parseInt(match[1], 10)
        const targetSection = match[2].trim()
        const cardName = match[3].trim()

        if (!quantity || !cardName) continue

        const result = await (window as any).api.getCardData(cardName)
        if (result.success) {
          addCardToDeck(result.data as CardData, quantity, targetSection)
          importedTotal += quantity
        } else {
          console.error(`Import failed for [${cardName}]: ${result.error}`)
          failedCards.push(cardName)
        }
      } else if (standardMatch) {
        const quantity = parseInt(standardMatch[1], 10)
        const rawName = standardMatch[2].trim()
        // Strip optional Arena/Moxfield trailing set/collector suffix like " (MH2) 123"
        const cleanedName = rawName.replace(/\s+\([A-Z0-9]{2,6}\)(?:\s+\d+[a-z]?)?$/i, '').trim()

        let result = await (window as any).api.getCardData(rawName)
        if (!result.success && cleanedName && cleanedName !== rawName) {
          result = await (window as any).api.getCardData(cleanedName)
        }

        if (result.success) {
          addCardToDeck(result.data as CardData, quantity, currentSection)
          importedTotal += quantity
        } else {
          console.error(`Import failed for [${rawName}]: ${result.error}`)
          failedCards.push(rawName)
        }
      } else {
        const sectionName = trimmed.replace(/^\/\/\s*/, '').replace(/:$/, '').trim()
        if (sectionName) {
          currentSection = sectionName
          newSections.add(currentSection)
        }
      }
    }

    if (failedCards.length > 0) setImportErrors(failedCards)

    updateActiveDeck({ cards: newCards, sections: Array.from(newSections) })
    setIsImporting(false)

    if (failedCards.length === 0) {
      setImportText('')
      setShowImportModal(false)
      if (importedTotal > 0) showToast(`Imported ${importedTotal} card(s)!`)
    }
  }

  const handleExportList = async () => {
    const lines: string[] = []
    activeDeck.sections.forEach((section) => {
      const sectionCards = hydratedCards.filter((c) => c.section === section)
      if (sectionCards.length === 0) return
      lines.push(section)
      sectionCards.forEach((c) => lines.push(`${c.quantity} ${c.name}`))
      lines.push('')
    })
    await navigator.clipboard.writeText(lines.join('\n').trim())
    showToast('Decklist copied to clipboard!')
  }

  const handleExportCode = async () => {
    if (activeDeck.cards.length === 0) {
      showToast('Deck is empty!')
      return
    }
    const payload = activeDeck.cards.map((c) => `${c.quantity}|${c.section}|${c.id}`).join('\n')
    const stream = new Blob([payload]).stream().pipeThrough(new CompressionStream('deflate-raw'))
    const buffer = await new Response(stream).arrayBuffer()
    await navigator.clipboard.writeText(uint8ToBase64(new Uint8Array(buffer)))
    showToast('Deck Code copied!')
  }

  const handleReloadPrices = async () => {
    setIsRefreshing(true)
    const uniqueIds = Array.from(new Set(activeDeck.cards.map((c) => c.id)))
    for (const id of uniqueIds) {
      const cardName = cardMap[id]?.name || id
      if (!cardName) continue
      const result = await (window as any).api.getCardData(cardName, true)
      if (result.success) setCardMap((prev) => ({ ...prev, [id]: result.data }))
    }
    setIsRefreshing(false)
    showToast('Prices updated!')
  }

  const handleScryfallSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const q = scryfallQuery.trim()
    if (!q) return
    setIsSearchingScryfall(true)
    try {
      const res = await fetch(
        `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&order=name`
      )
      if (!res.ok) {
        setScryfallResults([])
      } else {
        const json = await res.json()
        setScryfallResults((json.data || []).slice(0, 12))
      }
    } catch {
      setScryfallResults([])
    } finally {
      setIsSearchingScryfall(false)
    }
  }

  const handleAddSearchedCard = async (cardName: string) => {
    const result = await (window as any).api.getCardData(cardName)
    if (!result.success) {
      showToast('Failed to add card')
      return
    }
    const cardData = result.data as CardData
    setCardMap((prev) => ({ ...prev, [cardData.name]: cardData }))
    const newCards = activeDeck.cards.map((c) => ({ ...c }))
    const existing = newCards.findIndex(
      (c) => c.id === cardData.name && c.section === effectiveSearchSection
    )
    if (existing !== -1) {
      newCards[existing] = { ...newCards[existing], quantity: newCards[existing].quantity + 1 }
    } else {
      newCards.push({ id: cardData.name, quantity: 1, section: effectiveSearchSection })
    }
    updateActiveDeck({ cards: newCards })
    showToast(`Added ${cardData.name} to ${effectiveSearchSection}`)
  }

  const setExactQuantity = (cardId: string, section: string, amount: number) => {
    let newCards = [...activeDeck.cards]
    if (amount <= 0) newCards = newCards.filter((c) => !(c.id === cardId && c.section === section))
    else
      newCards = newCards.map((c) =>
        c.id === cardId && c.section === section ? { ...c, quantity: amount } : c
      )
    updateActiveDeck({ cards: newCards })
    if (selectedCard && selectedCard.id === cardId && selectedCard.section === section) {
      setSelectedCard(amount <= 0 ? null : { ...selectedCard, quantity: amount })
    }
  }

  const moveCardSection = (
    cardId: string,
    oldSection: string,
    newSection: string,
    amount: number
  ) => {
    if (oldSection === newSection) return
    const newCards = activeDeck.cards.map((c) => ({ ...c }))
    const sourceIndex = newCards.findIndex((c) => c.id === cardId && c.section === oldSection)
    if (sourceIndex > -1) newCards.splice(sourceIndex, 1)

    const targetIndex = newCards.findIndex((c) => c.id === cardId && c.section === newSection)
    if (targetIndex > -1)
      newCards[targetIndex] = {
        ...newCards[targetIndex],
        quantity: newCards[targetIndex].quantity + amount
      }
    else newCards.push({ id: cardId, quantity: amount, section: newSection })

    updateActiveDeck({ cards: newCards })
    setSelectedCard(null)
  }

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        backgroundColor: t.bg,
        display: 'flex',
        flexDirection: 'column',
        overflowY: 'auto',
        position: 'relative'
      }}
    >
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '30px',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: t.success,
            color: 'white',
            padding: '12px 24px',
            borderRadius: '30px',
            fontWeight: 'bold',
            fontSize: '14px',
            zIndex: 1000,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            pointerEvents: 'none'
          }}
        >
          {toastMessage}
        </div>
      )}

      {selectedCard && (
        <CardModal
          card={selectedCard}
          sections={activeDeck.sections}
          theme={t}
          onClose={() => setSelectedCard(null)}
          onUpdateQuantity={setExactQuantity}
          onMoveCard={moveCardSection}
          onSetCover={(id, url) => {
            updateActiveDeck({ coverCardId: id, coverCardUrl: url })
            showToast('Deck cover updated!')
          }}
        />
      )}

      <div
        style={{
          maxWidth: '1400px',
          width: '100%',
          margin: '0 auto',
          padding: 'clamp(14px, 2.5vw, 30px)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px'
        }}
      >
        <div
          style={{
            borderRadius: '6px',
            border: `1px solid ${t.border}`,
            boxShadow: '0 8px 24px rgba(0,0,0,0.15)'
          }}
        >
          <DeckHeader
            activeDeck={activeDeck}
            updateActiveDeck={updateActiveDeck}
            hydratedCards={hydratedCards}
            theme={t}
            onGoBack={onGoBack}
            onExportList={handleExportList}
            onExportCode={handleExportCode}
            onDeleteDeck={onDeleteDeck}
            onReloadPrices={handleReloadPrices}
            isRefreshing={isRefreshing}
          />
        </div>

        <div
          style={{
            borderRadius: '6px',
            border: `1px solid ${t.border}`,
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            backgroundColor: t.panel
          }}
        >
          <DeckToolbar
            theme={t}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            sortMethod={sortMethod}
            setSortMethod={setSortMethod}
            viewMode={viewMode}
            setViewMode={setViewMode}
            groupMethod={groupMethod}
            setGroupMethod={setGroupMethod}
            onImportClick={() => setShowImportModal(true)}
            onCardSearchClick={() => setShowCardSearchModal(true)}
          />
        </div>

        <div
          style={{
            borderRadius: '6px',
            border: `1px solid ${t.border}`,
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            backgroundColor: t.panel
          }}
        >
          <DeckCards
            activeDeck={activeDeck}
            hydratedCards={hydratedCards}
            updateActiveDeck={updateActiveDeck}
            setHoveredCard={setHoveredCard}
            onCardClick={setSelectedCard}
            searchQuery={searchQuery}
            sortMethod={sortMethod}
            viewMode={viewMode}
            groupMethod={groupMethod}
            theme={t}
          />
        </div>

        <div
          style={{
            borderRadius: '6px',
            border: `1px solid ${t.border}`,
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
            backgroundColor: t.panel
          }}
        >
          <DeckStats activeDeck={activeDeck} hydratedCards={hydratedCards} theme={t} />
        </div>
      </div>

      {showImportModal && (
        <div
          onClick={() => setShowImportModal(false)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundColor: 'rgba(0,0,0,0.7)',
            zIndex: 1000,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: t.panel,
              padding: '25px',
              borderRadius: '10px',
              width: 'min(520px, 100%)',
              border: `1px solid ${t.border}`,
              boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '15px'
              }}
            >
              <h2 style={{ margin: 0, color: t.text }}>Import Cards</h2>
              <button
                onClick={() => setShowImportModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: t.subText,
                  cursor: 'pointer',
                  fontSize: '20px'
                }}
              >
                ✕
              </button>
            </div>

            <p style={{ color: t.subText, fontSize: '13px', marginBottom: '15px' }}>
              Paste a decklist or an exported Deck Code below. Use names for sections (e.g.,
              &quot;Mainboard&quot;, &quot;Sideboard&quot;).
            </p>

            <textarea
              placeholder="Creatures&#10;4 Goblin Guide&#10;4 Monastery Swiftspear&#10;&#10;Instants&#10;4 Lightning Bolt"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              style={{
                width: '100%',
                height: '200px',
                padding: '15px',
                borderRadius: '5px',
                backgroundColor: t.inputBg,
                color: t.text,
                border: `1px solid ${t.border}`,
                resize: 'none',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />

            <button
              onClick={handleImport}
              disabled={isImporting}
              style={{
                marginTop: '15px',
                padding: '12px',
                backgroundColor: t.primary,
                color: 'white',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
                width: '100%',
                fontWeight: 'bold'
              }}
            >
              {isImporting ? 'Importing Cards...' : 'Import List'}
            </button>

            {importErrors.length > 0 && (
              <div
                style={{
                  marginTop: '15px',
                  padding: '15px',
                  backgroundColor: 'rgba(220, 53, 69, 0.1)',
                  border: `1px solid ${t.danger}`,
                  borderRadius: '5px',
                  maxHeight: '150px',
                  overflowY: 'auto'
                }}
              >
                <strong style={{ color: t.danger, fontSize: '13px' }}>
                  Could not find these cards:
                </strong>
                <ul
                  style={{
                    margin: '5px 0 0 0',
                    paddingLeft: '20px',
                    color: t.danger,
                    fontSize: '12px'
                  }}
                >
                  {importErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {showCardSearchModal && (
        <div
          onClick={() => setShowCardSearchModal(false)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundColor: 'rgba(0,0,0,0.7)',
            zIndex: 1000,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: t.panel,
              padding: '24px',
              borderRadius: '10px',
              width: 'min(760px, 100%)',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '15px',
              border: `1px solid ${t.border}`,
              boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <h2 style={{ margin: 0, color: t.text }}>Card Search</h2>
              <button
                onClick={() => setShowCardSearchModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: t.subText,
                  cursor: 'pointer',
                  fontSize: '20px'
                }}
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleScryfallSearch}
              style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}
            >
              <input
                value={scryfallQuery}
                onChange={(e) => setScryfallQuery(e.target.value)}
                placeholder="Search Scryfall (e.g. Lightning Bolt, t:creature cmc<=2)..."
                style={{
                  flex: '1 1 240px',
                  padding: '10px 12px',
                  borderRadius: '5px',
                  border: `1px solid ${t.border}`,
                  backgroundColor: t.inputBg,
                  color: t.text,
                  outline: 'none'
                }}
              />
              <select
                value={effectiveSearchSection}
                onChange={(e) => setSearchTargetSection(e.target.value)}
                style={{
                  padding: '10px',
                  borderRadius: '5px',
                  border: `1px solid ${t.border}`,
                  backgroundColor: t.inputBg,
                  color: t.text,
                  outline: 'none'
                }}
              >
                {activeDeck.sections.map((s) => (
                  <option key={s} value={s}>
                    Add to: {s}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={isSearchingScryfall}
                style={{
                  padding: '10px 18px',
                  backgroundColor: '#e67e22',
                  color: 'white',
                  border: 'none',
                  borderRadius: '5px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                {isSearchingScryfall ? 'Searching...' : 'Search'}
              </button>
            </form>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                gap: '12px',
                paddingRight: '4px'
              }}
            >
              {scryfallResults.map((card) => {
                const img =
                  card.image_uris?.normal || card.card_faces?.[0]?.image_uris?.normal || ''
                return (
                  <div
                    key={card.id}
                    style={{
                      backgroundColor: t.element,
                      border: `1px solid ${t.border}`,
                      borderRadius: '8px',
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    {img && (
                      <img
                        src={img}
                        alt={card.name}
                        style={{
                          width: '100%',
                          aspectRatio: '488 / 680',
                          objectFit: 'cover',
                          borderRadius: '8px'
                        }}
                      />
                    )}
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 'bold',
                        color: t.text,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={card.name}
                    >
                      {card.name}
                    </div>
                    <button
                      onClick={() => handleAddSearchedCard(card.name)}
                      style={{
                        padding: '6px 10px',
                        backgroundColor: t.success,
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        fontWeight: 'bold',
                        fontSize: '12px',
                        cursor: 'pointer',
                        marginTop: 'auto'
                      }}
                    >
                      + Add Card
                    </button>
                  </div>
                )
              })}
              {!isSearchingScryfall && scryfallResults.length === 0 && (
                <div
                  style={{
                    gridColumn: '1 / -1',
                    textAlign: 'center',
                    color: t.subText,
                    padding: '30px 10px',
                    fontSize: '14px'
                  }}
                >
                  Enter a card name or Scryfall query to search and add cards directly to your deck.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
