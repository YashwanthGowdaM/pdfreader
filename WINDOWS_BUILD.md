# Building & Releasing ReadMyFile for Windows (.exe)

ReadMyFile is pre-configured with Electron (`electron/main.cjs`, `electron/preload.cjs`) and `electron-builder.yml`, including the custom application icon (`electron/assets/icon.ico`) and Windows **Open With** / double-click file associations for `.pdf`, `.docx`, `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.rtf`, `.html`, `.xml`, and `.log`.

## Option 1: Automatic GitHub Releases on Push to `main`

Every push to `main` automatically builds `ReadMyFile-Setup-<version>.exe` and `ReadMyFile-Portable-<version>.exe`, creates the `v<version>` Git tag from `package.json` (`"version"`), and publishes both `.exe` installers to the **Releases** section of your GitHub repository.

- To publish a new version number (for example `1.0.1`), update `"version"` in `package.json` before pushing to `main`, or trigger **Actions → Build & Release Windows App → Run workflow** and enter the version number directly.

## Option 2: Build directly on a Windows PC

1. Install [Node.js 22+](https://nodejs.org/).
2. Open PowerShell or Command Prompt in the project folder and run:
   ```powershell
   npm install --legacy-peer-deps
   npm install -D electron electron-builder --legacy-peer-deps
   npm run dist:win
   ```
3. Your installers will be generated inside the `release/` folder:
   - `ReadMyFile-Setup-1.0.0.exe` (Windows installer with Start Menu & Desktop shortcuts + file associations)
   - `ReadMyFile-Portable-1.0.0.exe` (standalone portable executable)
