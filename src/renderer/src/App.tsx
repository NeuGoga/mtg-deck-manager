import { useState, useEffect, useRef } from 'react'
import { Deck } from './types'
import { THEMES } from './theme'
import Home from './components/Home'
import DeckBuilder from './components/DeckBuilder'
import TitleBar from './components/TitleBar'

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<'home' | 'editor' | 'settings'>('home')
  const [decks, setDecks] = useState<Deck[]>([])
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null)
  const hasLoadedDecks = useRef(false)

  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark')
  const t = THEMES[themeMode]

  useEffect(() => {
    const init = async () => {
      const savedDecks = await (window as any).api.getDecks()
      setDecks(Array.isArray(savedDecks) ? savedDecks : [])
      hasLoadedDecks.current = true
      const savedTheme = localStorage.getItem('mtg-theme')
      if (savedTheme === 'light') setThemeMode('light')
    }
    init()
  }, [])

  useEffect(() => {
    localStorage.setItem('mtg-theme', themeMode)
  }, [themeMode])

  useEffect(() => {
    if (hasLoadedDecks.current) {
      ;(window as any).api.saveDecks(decks)
    }
  }, [decks])

  const createNewDeck = () => {
    const newDeck: Deck = {
      id: Date.now(),
      name: 'New Unnamed Deck',
      format: 'Modern',
      tags: [],
      sections: ['Mainboard', 'Sideboard'],
      cards: []
    }
    setDecks((prev) => [...prev, newDeck])
    setActiveDeck(newDeck)
    setCurrentScreen('editor')
  }

  const updateActiveDeck = (updates: Partial<Deck>) => {
    if (!activeDeck) return
    const updated = { ...activeDeck, ...updates }
    setActiveDeck(updated)
    setDecks((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
  }

  const deleteDeck = (id: number) => {
    setDecks((prev) => prev.filter((d) => d.id !== id))
    if (activeDeck?.id === id) {
      setActiveDeck(null)
      setCurrentScreen('home')
    }
  }

  const globalStyles = `
    html, body, #root {
      margin: 0;
      padding: 0;
      width: 100vw;
      height: 100vh;
      background: ${t.bg} !important;
      color: ${t.text} !important;
      overflow: hidden;
      font-family: Arial, sans-serif;
    }
    #root {
      display: flex;
      flex-direction: column;
    }
    * { box-sizing: border-box; }
    h1, h2, h3, h4, h5, h6, span, p, div { color: inherit; }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track { background: ${t.bg}; }
    ::-webkit-scrollbar-thumb { background: ${t.border}; border-radius: 5px; }
    ::-webkit-scrollbar-thumb:hover { background: ${t.subText}; }

    @keyframes fadeOutToast {
      0% { opacity: 0; transform: translateY(10px); }
      10% { opacity: 1; transform: translateY(0); }
      80% { opacity: 1; transform: translateY(0); }
      100% { opacity: 0; transform: translateY(-10px); }
    }
    @keyframes spin { 100% { transform: rotate(360deg); } }
    .spinner { animation: spin 1s linear infinite; }
  `

  if (currentScreen === 'settings') {
    return (
      <>
        <style>{globalStyles}</style>
        <TitleBar theme={t} />
        <div
          style={{
            flex: 1,
            minHeight: 0,
            width: '100%',
            padding: 'clamp(16px, 3vw, 30px)',
            color: t.text,
            backgroundColor: t.bg,
            overflowY: 'auto'
          }}
        >
          <button
            onClick={() => setCurrentScreen('home')}
            style={{
              padding: '8px 15px',
              marginBottom: '20px',
              cursor: 'pointer',
              backgroundColor: t.element,
              color: t.text,
              border: `1px solid ${t.border}`,
              borderRadius: '5px'
            }}
          >
            ← Back
          </button>
          <h1>Settings</h1>
          <div
            style={{
              backgroundColor: t.panel,
              padding: '20px',
              borderRadius: '10px',
              maxWidth: '420px',
              width: '100%',
              border: `1px solid ${t.border}`
            }}
          >
            <h3 style={{ marginTop: 0 }}>Appearance</h3>
            <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
              <button
                onClick={() => setThemeMode('dark')}
                style={{
                  flex: 1,
                  padding: '10px',
                  backgroundColor: themeMode === 'dark' ? t.primary : t.element,
                  color: themeMode === 'dark' ? 'white' : t.text,
                  border: `1px solid ${t.border}`,
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontWeight: 'bold'
                }}
              >
                Dark Mode
              </button>
              <button
                onClick={() => setThemeMode('light')}
                style={{
                  flex: 1,
                  padding: '10px',
                  backgroundColor: themeMode === 'light' ? t.primary : t.element,
                  color: themeMode === 'light' ? 'white' : t.text,
                  border: `1px solid ${t.border}`,
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontWeight: 'bold'
                }}
              >
                Light Mode
              </button>
            </div>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <style>{globalStyles}</style>
      <TitleBar theme={t} />

      {currentScreen === 'home' && (
        <Home
          decks={decks}
          theme={t}
          onCreateDeck={createNewDeck}
          onOpenDeck={(d) => {
            setActiveDeck(d)
            setCurrentScreen('editor')
          }}
          onOpenSettings={() => setCurrentScreen('settings')}
          onDeleteDeck={deleteDeck}
        />
      )}

      {currentScreen === 'editor' && activeDeck && (
        <DeckBuilder
          activeDeck={activeDeck}
          updateActiveDeck={updateActiveDeck}
          theme={t}
          onGoBack={() => setCurrentScreen('home')}
          onDeleteDeck={deleteDeck}
        />
      )}
    </>
  )
}
