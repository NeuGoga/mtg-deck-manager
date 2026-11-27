import { useState, useRef, useEffect } from 'react'
import { Deck } from '../types'
import DeckCard from './DeckCard'

let savedSearchFilter = ''
let savedCurrentPage = 0

interface HomeProps {
  decks: Deck[]
  theme: any
  onCreateDeck: () => void
  onOpenDeck: (deck: Deck) => void
  onOpenSettings: () => void
  onDeleteDeck: (id: number) => void
}

const ArrowButton = ({
  direction,
  onClick,
  isHidden,
  arrowWidth,
  fontSize,
  color
}: {
  direction: 'prev' | 'next'
  onClick: () => void
  isHidden: boolean
  arrowWidth: number
  fontSize: string
  color: string
}) => (
  <button
    onClick={onClick}
    aria-label={direction === 'prev' ? 'Previous page' : 'Next page'}
    style={{
      background: 'transparent',
      border: 'none',
      color,
      fontSize,
      cursor: 'pointer',
      width: `${arrowWidth}px`,
      padding: '10px 0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      transition: 'transform 0.2s',
      willChange: 'transform',
      transform: 'translateZ(0)',
      visibility: isHidden ? 'hidden' : 'visible'
    }}
    onMouseEnter={(e) => !isHidden && (e.currentTarget.style.transform = 'scale(1.2)')}
    onMouseLeave={(e) => !isHidden && (e.currentTarget.style.transform = 'scale(1)')}
  >
    {direction === 'prev' ? '◀' : '▶'}
  </button>
)

export default function Home({
  decks,
  theme,
  onCreateDeck,
  onOpenDeck,
  onOpenSettings,
  onDeleteDeck
}: HomeProps) {
  const [searchFilter, setSearchFilter] = useState(savedSearchFilter)
  const [currentPage, setCurrentPage] = useState(savedCurrentPage)
  const [animDir, setAnimDir] = useState<'next' | 'prev' | null>(null)
  const [stageSize, setStageSize] = useState({ width: 1100, height: 600 })

  const stageRef = useRef<HTMLDivElement>(null)
  const lastScrollTime = useRef(0)

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const updateSize = () => {
      setStageSize({ width: el.clientWidth, height: el.clientHeight })
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const arrowWidth = stageSize.width < 640 ? 44 : 72
  const gap = stageSize.width < 640 ? 14 : 20
  const gridPadding = 16
  const availW = Math.max(220, stageSize.width - arrowWidth * 2 - gridPadding * 2)
  const availH = Math.max(240, stageSize.height - gridPadding * 2)

  // Dynamically pick columns (1..5) and rows (1..2) so deck boxes scale across screen sizes
  const maxColsByWidth = Math.max(1, Math.min(5, Math.floor((availW + gap) / (165 + gap))))
  const rows = availH >= 500 ? 2 : 1
  const maxCardWFromHeight = Math.floor(((availH - (rows - 1) * gap) / rows) * (180 / 260))
  const maxCardWFromWidth = Math.floor((availW - (maxColsByWidth - 1) * gap) / maxColsByWidth)
  const cardWidth = Math.max(140, Math.min(235, maxCardWFromWidth, maxCardWFromHeight))
  const cols = Math.max(
    1,
    Math.min(5, Math.floor((availW + gap) / (cardWidth + gap)))
  )
  const itemsPerPage = cols * rows
  const gridWidth = cols * cardWidth + (cols - 1) * gap

  const filteredDecks = decks.filter(
    (d) =>
      d.name.toLowerCase().includes(searchFilter.toLowerCase()) ||
      d.tags.some((tag) => tag.toLowerCase().includes(searchFilter.toLowerCase()))
  )

  const totalPages = Math.max(1, Math.ceil(filteredDecks.length / itemsPerPage))
  const safePage = Math.min(currentPage, totalPages - 1)

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setSearchFilter(val)
    savedSearchFilter = val
    setCurrentPage(0)
    savedCurrentPage = 0
  }

  const startIndex = safePage * itemsPerPage
  const visibleDecks = filteredDecks.slice(startIndex, startIndex + itemsPerPage)

  const changePage = (dir: 'next' | 'prev') => {
    setAnimDir(dir)
    setCurrentPage((p) => {
      const clamped = Math.min(p, totalPages - 1)
      const newP = dir === 'next' ? Math.min(totalPages - 1, clamped + 1) : Math.max(0, clamped - 1)
      savedCurrentPage = newP
      return newP
    })
  }

  const handleWheel = (e: React.WheelEvent) => {
    const now = Date.now()
    if (now - lastScrollTime.current < 400) return

    if (e.deltaY > 0 && safePage < totalPages - 1) {
      lastScrollTime.current = now
      changePage('next')
    } else if (e.deltaY < 0 && safePage > 0) {
      lastScrollTime.current = now
      changePage('prev')
    }
  }

  const animationStyles = `
    @keyframes slideInFromRight { 0% { opacity: 0; transform: translate3d(50px, 0, 0); } 100% { opacity: 1; transform: translate3d(0, 0, 0); } }
    @keyframes slideInFromLeft { 0% { opacity: 0; transform: translate3d(-50px, 0, 0); } 100% { opacity: 1; transform: translate3d(0, 0, 0); } }
  `

  return (
    <div
      onWheel={handleWheel}
      style={{
        flex: 1,
        minHeight: 0,
        width: '100%',
        padding: 'clamp(16px, 2.5vw, 30px)',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}
    >
      <style>{animationStyles}</style>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '15px',
          marginBottom: '16px',
          flexShrink: 0
        }}
      >
        <h1 style={{ margin: 0, color: theme.text, fontSize: 'clamp(22px, 2.5vw, 32px)' }}>
          My Collection
        </h1>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            placeholder="Search by name or tag..."
            value={searchFilter}
            onChange={handleSearchChange}
            style={{
              padding: '10px 15px',
              width: 'clamp(180px, 22vw, 260px)',
              borderRadius: '5px',
              border: `1px solid ${theme.border}`,
              backgroundColor: theme.inputBg,
              color: theme.text,
              outline: 'none'
            }}
          />
          <button
            onClick={onCreateDeck}
            style={{
              padding: '10px 20px',
              backgroundColor: theme.success,
              color: 'white',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
              fontWeight: 'bold',
              whiteSpace: 'nowrap'
            }}
          >
            + Create Deck
          </button>
          <button
            onClick={onOpenSettings}
            title="Settings"
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '50%',
              backgroundColor: theme.element,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              cursor: 'pointer',
              fontSize: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.2s',
              flexShrink: 0
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = theme.elementHover)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = theme.element)}
          >
            ⚙
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden'
        }}
      >
        <ArrowButton
          direction="prev"
          onClick={() => changePage('prev')}
          isHidden={safePage === 0}
          arrowWidth={arrowWidth}
          fontSize={stageSize.width < 640 ? '32px' : '48px'}
          color={theme.text}
        />

        <div
          key={safePage}
          style={{
            width: `${gridWidth + gridPadding * 2}px`,
            maxWidth: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            willChange: 'transform, opacity',
            animation:
              animDir === 'next'
                ? 'slideInFromRight 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)'
                : animDir === 'prev'
                  ? 'slideInFromLeft 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)'
                  : 'none'
          }}
        >
          {visibleDecks.length > 0 ? (
            <div
              style={{
                width: '100%',
                display: 'grid',
                gridTemplateColumns: `repeat(${cols}, ${cardWidth}px)`,
                justifyContent: 'center',
                gap: `${gap}px`,
                padding: `${gridPadding / 2}px`
              }}
            >
              {visibleDecks.map((deck) => (
                <DeckCard
                  key={deck.id}
                  deck={deck}
                  theme={theme}
                  onClick={() => onOpenDeck(deck)}
                  onDelete={onDeleteDeck}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                width: '100%',
                textAlign: 'center',
                color: theme.subText,
                fontSize: '20px',
                padding: '40px 0'
              }}
            >
              No decks found.
            </div>
          )}
        </div>

        <ArrowButton
          direction="next"
          onClick={() => changePage('next')}
          isHidden={safePage >= totalPages - 1}
          arrowWidth={arrowWidth}
          fontSize={stageSize.width < 640 ? '32px' : '48px'}
          color={theme.text}
        />
      </div>

      <div
        style={{
          textAlign: 'center',
          color: theme.subText,
          fontSize: '14px',
          paddingTop: '8px',
          flexShrink: 0
        }}
      >
        Page {safePage + 1} of {totalPages}
      </div>
    </div>
  )
}
