---
name: release
description: Cut a SemVer release of Spent It for Git and TestFlight. Use when cutting a release, bumping version or iOS buildNumber, creating a hotfix from a release tag, or preparing a TestFlight archive.
---

Repeatable release playbook for **Spent It** using trunk-based `main`, Semantic Versioning, annotated Git tags, and Xcode TestFlight uploads.

## Branching & Versioning Rules

- **`main` is always releasable.** Develop features on short-lived branches (`feat/...`, `fix/...`) and merge when `npm run typecheck && npm test` are green.
- **Hotfix branch (only when `main` holds unreleased work):** Branch `hotfix/<major>.<minor>.x` from the shipped `v<major>.<minor>.<patch>` tag, apply the fix, run this playbook from that branch, then merge or cherry-pick back to `main`.
- **SemVer (`MAJOR.MINOR.PATCH`):** Keep `version` identical in `app.config.ts` and `package.json`.
  - Patch (`1.0.x`): bug fixes, matcher/prompt tweaks, UI polish.
  - Minor (`1.x.0`): backward-compatible new capabilities.
  - Major (`2.0.0`): major milestones (e.g., splits, learned examples).
- **iOS `buildNumber`:** Strictly increase `ios.buildNumber` by 1 in `app.config.ts` for every new TestFlight upload (Apple rejects reused or lower build numbers even across versions).

## Release Steps

### 1. Preflight

1. Confirm the active branch is `main` (or `hotfix/...`) with a clean working tree (`git status --short`).
2. Confirm `GoogleService-Info.plist` is ignored and not staged (`git check-ignore GoogleService-Info.plist`).
3. Run `npm run typecheck && npm test`.

**Done when:** working tree is clean, secrets are untracked, and typecheck + all Vitest tests pass.

### 2. Bump Version, Build Number, and Changelog

1. Read the latest tag (`git describe --tags --abbrev=0 2>/dev/null`) and inspect commits since that tag (`git log <last-tag>..HEAD --oneline`).
2. Update `version` and increment `ios.buildNumber` in `app.config.ts`, and keep `APP_VERSION` / `IOS_BUILD_NUMBER` in `src/app/version.ts` identical.
3. Update `version` in `package.json` to match `app.config.ts`.
4. Prepend a new dated section `## [X.Y.Z] (Build N) — YYYY-MM-DD` to `CHANGELOG.md` grouping user-visible changes under `Added`, `Changed`, and `Fixed`.

**Done when:** `app.config.ts`, `package.json`, and `CHANGELOG.md` all report the exact target `X.Y.Z` and incremented build number `N`.

### 3. Verify & Sync Native iOS Project

Run this step whenever `version`, `ios.buildNumber`, icons, entitlements, or native Swift/plugin files changed (skip only for a docs-only re-tag):

1. Re-run `npm run typecheck && npm test`.
2. Regenerate `ios/` and install pods (`expo prebuild` clears `ios/Pods`, so `pod install` is always required immediately after):
   ```bash
   EXPO_NO_TELEMETRY=1 HOME=/tmp npx expo prebuild --platform ios --no-install
   cd ios && pod install
   ```
3. Verify generated iOS release invariants:
   - `ios/SpentIt/Info.plist` has matching `CFBundleShortVersionString` (`X.Y.Z`), `CFBundleVersion` (`N`), and `ITSAppUsesNonExemptEncryption = false`.
   - `ios/SpentIt/SpentIt.entitlements` includes both `group.com.joemcconnell.spentit` and `com.apple.developer.devicecheck.appattest-environment = production`.
   - `ios/SpentIt/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png` is `1024x1024` with `hasAlpha: no` (`sips -g pixelWidth -g pixelHeight -g hasAlpha ...`).

**Done when:** tests are green, `ios/SpentIt.xcworkspace` exists, and all three iOS invariants pass.

### 4. Commit, Tag, and Push

1. Stage only tracked release files (`app.config.ts`, `package.json`, `CHANGELOG.md`, and any updated release docs) and commit:
   ```bash
   git commit -m "chore(release): vX.Y.Z (build N)"
   ```
2. Create an annotated Git tag on the release commit:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z (build N)"
   ```
3. Push branch and tags to `origin`:
   ```bash
   git push origin HEAD --tags
   ```
4. If `gh` is authenticated and the user wants a GitHub Release, create one from the matching `CHANGELOG.md` section (`gh release create vX.Y.Z --title "vX.Y.Z (Build N)" --notes "..."`).

**Done when:** `origin` has both the release commit and the `vX.Y.Z` annotated tag.

### 5. TestFlight Handoff (Human Steps)

Present these exact steps to the user:

1. Open the workspace (always `.xcworkspace`, never `.xcodeproj`):
   ```bash
   open ios/SpentIt.xcworkspace
   ```
2. Select destination **Any iOS Device (arm64)** → **Product → Archive**.
3. In **Organizer**, click **Distribute App → TestFlight & App Store → Distribute** (yellow `Upload Symbols Failed` warnings for prebuilt `React`/`ReactNativeDependencies`/`hermesvm` frameworks are expected and harmless).
4. Once Apple finishes processing build `N`, confirm it is available to the Internal Testing group in App Store Connect and install via the TestFlight app.
