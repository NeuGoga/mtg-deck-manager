# MTG Deck Manager

A Magic: The Gathering deck builder and collection manager built with React, TypeScript, Vite, and Electron, powered by the Scryfall API.

## Features

- **Collection Browser**: Paginated, responsive deck grid with search by deck name or tag, custom cover art, and Dark / Light themes.
- **Deck Builder**:
  - Defaults to grouping cards by **Card Type**, with instant switching to **Categories (Sections)** or **Mana Value**, plus sorting by mana value, name, or USD price.
  - **Stacks (Visual)** and **List (Text)** view modes with full-aspect-ratio Scryfall card rendering and hover expansion.
  - Drag-and-drop cards between custom sections when viewing by Categories, inline quantity editing, and a detailed card modal.
  - **Card Search**: Live Scryfall search modal to find and add cards directly into any section.
  - **Import & Export**: Import standard text decklists (with section headers and optional set codes) or compressed Deck Codes, and export decks as plain text lists or shareable Deck Codes.
  - **Format Legality & Stats**: Automatic legality validation (Standard, Pioneer, Modern, Legacy, Vintage, Commander, Pauper), Mana Curve, Color Devotion, Hypergeometric Draw Probability, and Quantity Distribution charts.
- **Dual Runtime Support**: Runs directly in a web browser via Vite (`localStorage` + Scryfall API) or as a desktop application via Electron (local JSON + image caching in `Documents/mtg-deck-manager`).

## Project Setup

### Install

```bash
npm install
```

### Development

Run the web preview on port `3000`:

```bash
npm run dev
```

Run the Electron desktop app in development mode:

```bash
npm run dev:electron
```

### Build

Build the web app:

```bash
npm run build
```

Build the Electron desktop bundles:

```bash
# Build Electron app output
npm run build:electron

# For Windows
npm run build:win

# For macOS
npm run build:mac

# For Linux
npm run build:linux
```

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)
