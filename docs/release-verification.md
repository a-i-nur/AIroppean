# MVP release verification

The release check covers the local-first Workspace, public examples and the unauthenticated API/MCP. Account creation and cloud synchronization remain unavailable.

## Automated checks

- The browser suite covers all four interface languages, responsive layouts, the installation prompt, device-specific guidance, guest persistence, offline app-shell reloads and browser capability fallbacks.
- The isolated runner checks cover opaque origins, network restrictions and rejected data-bridge requests.
- `apps/web/release.test.js` copies the starter prompt, reads the published workspace rules and creates a new compatible reading-notes app. It uses real browser-backed `FileSystemDirectoryHandle` objects in origin-private storage. The test saves a note, updates HTML, reloads offline, and verifies the unchanged JSON record, including an unknown field. It supplies the directory handle directly in place of automating the operating-system picker.
- API tests use a clean PostgreSQL database to check migration, repeatable seeding, catalog reads, public MCP tools and bundle validation.
- Legal-page checks cover footer links, mobile layout, clear placeholder labels and offline access.

Run the checks with the commands in [README.md](../README.md). For a deployed stack, set `SITE_URL` to the target origin when running the browser suite. `CHROME_BIN` can select an installed Chromium binary.

## Desktop handoff follow-up

The manual desktop walkthrough reported steps 1–3 as passing and paused at step 4, during the agent-to-folder handoff. Remaining desktop steps and phone checks have not been accepted by the tester.

The follow-up adds a generic `?workspace=1` flag to launch URLs while folder and app names remain in the fragment. Existing hash links continue to work. A link that loses its fragment still opens Workspace and provides folder-selection guidance. Its original app ID is unavailable in that case, so users may need to select their app after connecting the folder. Absolute paths are provided separately by the agent.

Local apps use the same collapsible folder tree as built-in examples. When a requested app is missing, the interface explains this instead of opening a different app. The pending request can be completed by selecting the correct folder or refreshing after its files are ready.

Automated checks cover these routes, the folder disclosure, missing-app recovery and keyboard interaction. They do not establish why the tester's original link failed, because that exact URL was unavailable during reproduction. The operating-system folder picker still requires manual verification.

## Manual and operator checks still required

- The system folder picker and installation on physical iOS/Android devices need manual verification. Capability fallbacks and mobile layouts are automated in Chromium, which does not establish full Safari/Firefox interoperability.
- [Impressum](https://airoppean.com/impressum.html) and [Datenschutzerklärung](https://airoppean.com/datenschutz.html) contain explicitly marked placeholders. Supply the actual operator identity and address, confirm hosting arrangements, log/backup retention and the mail delivery chain. Review the external-resource disclosure for `/api/docs` before finalizing the privacy notice.
- Publishing placeholder pages does not complete the legal-page acceptance criterion. Issues [#2](https://github.com/a-i-nur/AIroppean/issues/2) and [#12](https://github.com/a-i-nur/AIroppean/issues/12) remain open until the outstanding information and verification are complete.
