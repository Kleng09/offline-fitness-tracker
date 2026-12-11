# Lift Log

A small, static workout tracker. It has no account, backend, analytics, or paid service. Exercises, sessions, and sets live in this browser's IndexedDB database through Dexie. Make JSON exports regularly: clearing browser/site data or removing the app can erase the local database.

## Files

- `index.html` — app screen and CDN library references
- `styles.css` — responsive, dark mobile-first styles
- `app.js` — workout flow, chart, IndexedDB, backup and restore
- `manifest.json` — installable app metadata
- `sw.js` — app shell and CDN library caching for offline use
- `icon.svg` — app icon

## Host free on GitHub Pages

1. Sign in to GitHub and create a new public repository, for example `lift-log`.
2. Upload all six app files (including `README.md`) to the repository's root and commit them to the `main` branch.
3. Open the repository's **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
5. Wait for GitHub Pages to publish. Open the URL shown there, usually `https://YOUR-USERNAME.github.io/lift-log/`.
6. Keep that URL open with an internet connection for the first visit. The service worker caches the app files and the Dexie and Chart.js CDN scripts for later offline use. Wait until the page finishes loading before going offline.

GitHub Pages is a free static host. The source and workouts do not go through an app backend; the browser requests the two open-source JavaScript libraries from jsDelivr the first time and the service worker caches them. Each browser/device has its own local database. Export a JSON backup to transfer or protect your records.

## Install on iPhone or iPad

1. Open the published HTTPS URL in Safari and allow the first online load to finish.
2. Tap **Share** (the square with the up arrow).
3. Choose **Add to Home Screen**. Edit the name if desired, then tap **Add**.
4. Launch **Lift Log** from the home screen. Open it online once before relying on offline use.

## Install on Android

1. Open the published HTTPS URL in Chrome and allow the first online load to finish.
2. Open Chrome's menu (⋮) and tap **Install app** or **Add to Home screen**.
3. Confirm, then launch **Lift Log** from the home screen. Open it online once before relying on offline use.

## Use and backups

- Tap **Start workout**. It creates today's session once; later taps resume that session.
- Choose or add an exercise, set how many sets you plan to do, then fill each set's own weight, reps, optional RPE (1–10, including decimals), and optional extra note. Prior values from the last workout are shown as a starting point for set 1.
- Tap **Save set** after each set. You can record optional body weight and drop set count, change the set count, edit saved values, or delete an individual set. Today’s saved workout is grouped in the order exercises were first performed, with an **Edit** button for each entry.
- The chart can show estimated strength (load, reps, and RPE), external weight, total reps, average RPE, or drop set count by workout session.
- Rename an exercise to fix its name. Deleting an exercise asks for confirmation and also deletes all of its logged sets and chart history.
- Tap **Export JSON** for a backup. A reminder appears when no export exists or the last export was more than seven days ago.
- Choose **Import JSON** and select a Lift Log backup. Import merges by record ID, exercise name, and session date, then remaps set links to matched records.
- Use **Clear all workout data** to remove every saved workout and session while keeping the exercise library.

The weight unit is currently kilograms. Use the same device/browser profile for consistent local data; private browsing and clearing site data can remove it.
