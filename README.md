# MobileText

**A lightweight, offline-first document editor for Android.**

MobileText is a mobile document editor designed to make text creation and academic formatting more accessible on smartphones and tablets.

The project focuses on a clean interface, local data storage, and extensive customization, providing an alternative to traditional desktop-oriented document editors.

## Features

- Rich-text editing with formatting tools.
- Document management and local storage.
- Customizable interface themes and accent colors.
- Custom background images.
- Multiple font options.
- Adjustable toolbar positioning.
- Responsive interface for different screen sizes.
- Offline-first architecture.

## Technology Stack

- **React** — User interface.
- **TypeScript** — Application logic and type safety.
- **Vite** — Development and build tooling.
- **Capacitor** — Android integration.
- **Tiptap / ProseMirror** — Rich-text editing.
- **IndexedDB** — Local document storage.

## Getting Started

### Requirements

- Node.js
- npm
- Android Studio (for Android development)

### Installation

Clone the repository:

```bash
git clone https://github.com/adrenochroma/MobileText.git
cd MobileText
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

### Android

Build the web application:

```bash
npm run build
```

Synchronize the Android project:

```bash
npx cap sync android
```

Open the project in Android Studio:

```bash
npx cap open android
```

## Project Goals

MobileText aims to provide a practical and customizable writing environment for mobile devices, with particular attention to academic writing and offline accessibility.

The project is under active development.

## License

License information will be added.
