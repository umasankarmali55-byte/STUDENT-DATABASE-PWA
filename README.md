# Student Database (PWA)

A school student database that installs like an app and works offline: dashboard, student list, **Move students**, reports with **rearrangeable print columns**, **multi-class and individual student selection**, **report ordering** (girls first, category-wise, by age and more), **automatic age** (years and months from DOB), Excel bulk upload/export, backup and restore. This package includes **sample data of 309 students**.

## 1. Publish on GitHub Pages (about 5 minutes)

1. On GitHub, click **New repository**. Name it `student-db`.
2. Click **uploading an existing file** and drag in **everything from this folder**: `index.html`, `sw.js`, `manifest.webmanifest`, `.nojekyll`, `.gitignore`, `README.md` and the `icons` folder. Click **Commit changes**.
3. Open **Settings → Pages**. Set **Source: Deploy from a branch**, **Branch: main**, **Folder: / (root)**, then **Save**.
4. After about a minute your app is live at `https://YOUR-USERNAME.github.io/student-db/`.

## 2. Install the app

Open your link and press the **Install app** button in the sidebar (bottom bar on a phone). If your browser does not show its own install box, the button opens step-by-step help for your device.

| Device | Steps |
|---|---|
| Windows / Mac | Chrome or Edge: click the install icon in the address bar, then **Install**. |
| Android | Chrome: tap **⋮**, then **Install app**, then **Install**. |
| iPhone / iPad | **Safari** only: tap **Share**, then **Add to Home Screen**, then **Add**. |

## Privacy: please read

- `index.html` contains the sample student records (names, parents, mobile numbers, IDs). In a **public** repository **anyone can read them**. Keep the repository **Private**, or replace the data before publishing. (GitHub Pages for private repositories needs a paid GitHub plan.)
- To start without data, open the app, go to **Data & backup**, back up if you need to, and clear the records, or ask for a data-free build.
- In the app, data is saved in each device's browser and is not sent to any server. Use **Data & backup → Backup** regularly.

## Updating

Edit `index.html`, upload it, and change `const V='sdb-pwa-v4'` in `sw.js` to `v5`, `v6` and so on. Installed apps update the next time they open online.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app, with the sample data |
| `manifest.webmanifest` | App name, icons, colours, shortcuts |
| `sw.js` | Offline cache (service worker) |
| `icons/` | App icons (including maskable and Apple touch icon) |
