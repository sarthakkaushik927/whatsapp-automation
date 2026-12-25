# CI and releases

- [Build and release](../.github/workflows/release.yml) verifies, packages and checks Windows x64 NSIS, macOS universal DMG and Linux x64 AppImage. It also produces an update archive for Windows and macOS.
- The workflow versions the package using the base major, minor and patch plus the workflow run number. After the matrix succeeds, the publish job confirms it is still building the head of `main`, uploads the assets to a draft, marks the release latest, then deletes every earlier release and its tag and deletes the run's temporary artifacts. Exactly one release exists at a time. Pull requests run checks and package without publishing.
- [Server smoke test](../.github/workflows/server.yml) builds the Docker image, serves the dashboard and exercises sign-in and authenticated RPC.
- [Stand-In website](https://sarthakkaushik927.github.io/whatsapp-automation/) is deployed from `site/` by the [Pages workflow](../.github/workflows/pages.yml) on every push to `main` that changes the site. It validates the assets and metadata first. Pages uses the "GitHub Actions" source.
- Pushes to `stand-in/verification` can run packaging, Docker and site checks without publishing desktop releases.

| Platform | Installer | Update asset |
| --- | --- | --- |
| Windows x64 | `StandIn-Setup-<version>.exe` | `StandIn-Windows-update.zip` |
| macOS universal | `StandIn-macOS-<version>.dmg` | `StandIn-macOS-update.zip` |
| Linux x64 | `StandIn-Linux-<version>.AppImage` | `StandIn-Linux-update.AppImage` |

Installers carry the version in their file name. Update files keep fixed names because installed apps look them up by name; renaming them would stop older installs from updating. The website's download buttons find the versioned installers through the GitHub releases API.

The app reads the latest stable release and downloads the matching asset only when its expected size and SHA-256 digest are available. The platform helper waits 20 seconds for the old process to exit and then stops it, moves the old package aside, launches the replacement, and waits for the dashboard’s readiness marker. It removes the old package on success. On failure it restores and restarts the old package and records the reason, which Settings shows. On Windows the app quits only after the helper has claimed the update plan; if that never happens, the app restarts itself instead.

An interrupted update leaves a `.standin-stage-*` folder beside the install. The app removes those folders 30 seconds after its dashboard first loads, because only then is the backup inside certain to be unnecessary. `assets/installer.nsh` removes them, and Setup's cached copy of itself, once Setup has put the new version in place. The app’s profile is stored outside the install location.

Workflows use the current major versions of the official actions (checkout v7, setup-node v7, upload-artifact v7, download-artifact v8, configure-pages v6, upload-pages-artifact v5, deploy-pages v5).

The platform matrix is fail-fast: if one platform fails, the other jobs are cancelled, since a release needs all three packages.
