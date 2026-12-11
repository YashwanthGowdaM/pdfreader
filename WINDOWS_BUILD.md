# Building Folio for Windows (.exe)

Folio is pre-configured with Electron (`electron/main.cjs`, `electron/preload.cjs`) and `electron-builder.yml`, including Windows **Open With** / double-click file associations for `.pdf`, `.docx`, `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.rtf`, `.html`, `.xml`, and `.log`.

## Option 1: Build directly on a Windows PC

1. Install [Node.js 22+](https://nodejs.org/).
2. Open PowerShell or Command Prompt in the project folder and run:
   ```powershell
   npm install --legacy-peer-deps
   npm install -D electron electron-builder --legacy-peer-deps
   npm run dist:win
   ```
3. Your installers will be generated inside the `release/` folder:
   - `Folio-Setup-0.0.0.exe` (Windows installer with Start Menu & Desktop shortcuts + file associations)
   - `Folio-Setup-0.0.0.exe` portable executable

To test the desktop window during development without building an installer:
```powershell
npm run build:electron
npx electron .
```

## Option 2: Build automatically with GitHub Actions

If you do not want to build locally, push this repository to GitHub and trigger the **Build Windows Application** workflow under the **Actions** tab (`.github/workflows/windows-build.yml`). Download the compiled `.exe` from the workflow artifacts.
