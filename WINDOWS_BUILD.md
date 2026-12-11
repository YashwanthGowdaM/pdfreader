# Building & Releasing Folio for Windows (.exe)

Folio is pre-configured with Electron (`electron/main.cjs`, `electron/preload.cjs`) and `electron-builder.yml`, including Windows **Open With** / double-click file associations for `.pdf`, `.docx`, `.txt`, `.md`, `.csv`, `.tsv`, `.json`, `.rtf`, `.html`, `.xml`, and `.log`.

## Option 1: Publish a Versioned GitHub Release (Recommended)

The workflow in `.github/workflows/windows-build.yml` builds both `Folio-Setup-<version>.exe` and `Folio-Portable-<version>.exe` and publishes them directly to the **Releases** section of your GitHub repository:

1. **Via Git tag:**
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
   Every `v*` tag automatically creates (or updates) a GitHub Release with both `.exe` files attached.

2. **Via GitHub Actions UI:**
   Open **Actions → Build & Release Windows App → Run workflow**, optionally enter a version number (such as `1.0.0`), keep **Publish .exe installers to GitHub Releases** checked, and click **Run workflow**.

*(Note: Normal commits to `main` build the `.exe` workflow artifacts without creating a Release.)*

## Option 2: Build directly on a Windows PC

1. Install [Node.js 22+](https://nodejs.org/).
2. Open PowerShell or Command Prompt in the project folder and run:
   ```powershell
   npm install --legacy-peer-deps
   npm install -D electron electron-builder --legacy-peer-deps
   npm run dist:win
   ```
3. Your installers will be generated inside the `release/` folder:
   - `Folio-Setup-1.0.0.exe` (Windows installer with Start Menu & Desktop shortcuts + file associations)
   - `Folio-Portable-1.0.0.exe` (standalone portable executable)
