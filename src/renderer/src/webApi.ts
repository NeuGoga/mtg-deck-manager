import { CardData, Deck } from './types'

const DECKS_STORAGE_KEY = 'mtg-deck-manager:decks'
const CARDS_STORAGE_KEY = 'mtg-deck-manager:cards-db'

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms))

function readCardsDb(): Record<string, CardData> {
  try {
    const raw = localStorage.getItem(CARDS_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function writeCardsDb(db: Record<string, CardData>): void {
  try {
    localStorage.setItem(CARDS_STORAGE_KEY, JSON.stringify(db))
  } catch (err) {
    console.warn('Failed to persist cards cache in localStorage:', err)
  }
}

export function isElectronEnv(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).electron)
}

export function initWebApiFallback(): void {
  if (typeof window === 'undefined' || (window as any).api) return

  const webApi = {
    getCardImage: async (_cardId: string, imageUrl: string): Promise<string | null> => {
      return imageUrl || null
    },

    getCardData: async (
      cardName: string,
      forceUpdate = false
    ): Promise<{ success: boolean; data?: CardData; error?: string }> => {
      const db = readCardsDb()
      const lowerSearch = cardName.toLowerCase()

      const cachedKey = Object.keys(db).find((k) => {
        const lowerK = k.toLowerCase()
        return lowerK === lowerSearch || lowerK.startsWith(`${lowerSearch} //`)
      })

      if (cachedKey && db[cachedKey].cmc !== undefined && !forceUpdate) {
        return { success: true, data: db[cachedKey] }
      }

      try {
        const response = await fetch(
          `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cardName)}`,
          {
            headers: {
              Accept: 'application/json'
            }
          }
        )

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        const scryfallData = await response.json()
        const cardToSave: CardData = {
          id: scryfallData.id,
          scryfall_id: scryfallData.id,
          name: scryfallData.name,
          mana_cost: scryfallData.mana_cost || scryfallData.card_faces?.[0]?.mana_cost || '',
          cmc: scryfallData.cmc || 0,
          type_line: scryfallData.type_line || '',
          prices: scryfallData.prices || { usd: null },
          legalities: scryfallData.legalities || {},
          imageUrl:
            scryfallData.image_uris?.normal ||
            scryfallData.card_faces?.[0]?.image_uris?.normal ||
            '',
          colors: scryfallData.colors || scryfallData.card_faces?.[0]?.colors || [],
          produced_mana: scryfallData.produced_mana || [],
          color_identity: scryfallData.color_identity || [],
          rarity: scryfallData.rarity || 'common',
          power: scryfallData.power || scryfallData.card_faces?.[0]?.power,
          toughness: scryfallData.toughness || scryfallData.card_faces?.[0]?.toughness,
          oracle_text:
            scryfallData.oracle_text ||
            scryfallData.card_faces?.map((f: any) => f.oracle_text).filter(Boolean).join('\n') ||
            ''
        }

        db[scryfallData.name] = cardToSave
        writeCardsDb(db)

        await delay(100)
        return { success: true, data: cardToSave }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Failed to fetch card' }
      }
    },

    getDecks: async (): Promise<Deck[]> => {
      try {
        const raw = localStorage.getItem(DECKS_STORAGE_KEY)
        return raw ? JSON.parse(raw) : []
      } catch {
        return []
      }
    },

    saveDecks: async (decks: Deck[]): Promise<boolean> => {
      try {
        localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(decks))
        return true
      } catch {
        return false
      }
    },

    hydrateCards: async (identifiers: string[]): Promise<Record<string, CardData>> => {
      const db = readCardsDb()
      const hydrated: Record<string, CardData> = {}
      const dbValues = Object.values(db)

      identifiers.forEach((identifier) => {
        const card = dbValues.find(
          (c) => c.id === identifier || c.name.toLowerCase() === identifier.toLowerCase()
        )
        if (card) hydrated[identifier] = card
      })

      return hydrated
    },

    minimizeWindow: () => {},
    maximizeWindow: () => {},
    closeWindow: () => {}
  }

  ;(window as any).api = webApi
}
