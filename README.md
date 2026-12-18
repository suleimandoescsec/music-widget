# Music Widget

An always-on-top Windows desktop player for SoundCloud and YouTube Music.

1. Download and run MusicWidget-Setup.exe from GitHub Releases.
2. Choose a service and open its player with Ctrl+Alt+S. Sign in through the service's own page if needed.
3. Close the player window to keep it running in the background. Ctrl+Alt+A shows or hides the overlay.

Audio goes through the standard Windows output and can be adjusted in the widget. Starting one service pauses the other. The app saves each service's local browser session on the current PC. This repository and its installer contain no browser profiles or sign-in data. If Google rejects embedded sign-in, the built-in YouTube Music player cannot access that account.

The Windows installer is unsigned. Build locally with Node.js on Windows using npm ci and npm run dist.

Interface inspired by the MIT-licensed Opaline Glass Player and uses Hugeicons, Lucide, and GSAP.
