# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] - 2026-12-11

### Added

- Add contextual `?` help in the list and preview. Help shows the keys for the highlighted item and preserves the selection.
- Add `npm run preview` for installed-Pi picker previews. Test terminal dimensions, current-source loading, and missing Pi setup.

- Add a bundled Code review snippet. It reports only critical bugs and major inconsistencies, judged against the intent of the change, in non-verbose English.

### Changed

- Move source labels from list rows to Preview. Wrap long source paths in Preview.
- Keep the footer on one line. Use shorter hints at narrow widths. Help lists the full set of keys.
- Rewrite the bundled Ask questions snippet. It resolves material uncertainty without a general confirmation step before edits and preserves required approvals. It also tells the agent what to do when no user can answer.
- Inspect PR templates before drafting a title and description. Favor suitable agent-specific templates and present options only when the best choice is unclear.

## [0.5.4] - 2026-12-02

### Added

- Agent guidance directs configuration changes to the installed README and preserves existing approval requirements.

## [0.5.3] - 2026-12-01

### Changed

- Add a required-check CI gate that permits documentation-only pull requests without tests or version bumps.

## [0.5.2] - 2026-12-01

### Fixed

- Let the Ask questions snippet do read-only work without confirmation. The snippet still requires a summary and explicit confirmation before changes to files or state. Before this fix, the snippet requested confirmation before read-only investigation, including with the Diagnose, don't fix snippet.

## [0.5.1] - 2026-11-29

### Fixed

- Use `ask_user_question` in the Ask questions snippet when it is available. Otherwise, ask questions and request confirmation in the conversation. Still require explicit confirmation. Do not treat cancellation, silence, or a reply that does not approve the summary as confirmation.

## [0.5.0] - 2026-11-21

### Added

- Add an `order` list to the global and trusted project `prompt-snippets.json` layers. The list controls the snippet sequence in the menu and the injected instructions block.
- Add reorder mode to the snippet selector. Press `r` to enter, Enter to grab, Up or Down to move, Enter to save to `.pi/prompt-snippets.json`, and Esc to cancel a move. Esc in reorder mode returns to selection.

### Changed

- Sort snippets by the configured order list. Unlisted snippets follow by name and then ID. The bundled sequence remains the default order.
- Save the full current order to the project settings file. Hide reorder mode when the project is not trusted. A failed save warns and reverts the move.
- Show the snippet source and path in preview. The preview no longer shows an order value.

### Removed

- Remove the `order` frontmatter field from bundled snippets. The extension ignores `order` in custom snippets, so existing files remain valid.

## [0.4.2] - 2026-11-20

### Fixed

- Test skill discovery and menu updates through a real Pi reload. The previous reload test disabled on-demand skills, so no test covered the menu section or an added skill. The earlier report of a missing section came from JavaScript helpers that Pi kept cached across a reload. Version 0.4.0 changed those helpers to TypeScript, and a reload now picks up helper and skill changes without a restart.

## [0.4.1] - 2026-11-18

### Changed

- Require Ask questions to use `ask_user_question` and explain answer trade-offs. Request the user's confirmation in the same turn as the summary. Do not treat cancellation as confirmation.

## [0.4.0] - 2026-11-10

### Changed

- Replace prepend and append groups with one instructions list, sorted by order, name, and ID.
- Label the menu and widget Instructions. Use `request_instructions` tags for the injected snippet block.
- Wrap list navigation in both directions, including on-demand skills. Up moves from the first item to the last. Down returns from the last item to the first.
- Append selected snippet bodies after the request in XML-style sections. Preserve the request text and choose alternate delimiters when either section contains matching tags.
- Remove `placement` from bundled snippets. Ignore the field in existing custom snippets without changing their files.
- Replace confidence thresholds in Ask questions and Verify, don't assume with checks for consequential uncertainty. Keep explicit confirmation in Ask questions.
- Use STE100-inspired wording in these two snippets, with one instruction per sentence.

### Fixed

- Use TypeScript runtime helpers so `/reload` refreshes imported logic instead of retaining cached JavaScript helpers in Pi 1.5.0.
- Test an upgrade from JavaScript helpers and repeated changes to direct and transitive helpers through Pi's loader in one process.

## [0.3.0] - 2026-11-09

### Added

- Add an on-demand skills section to the snippet menu for loaded skills with `disable-model-invocation: true`.
- Preview skill instructions and source paths. Insert a selected skill command into the editor without sending it.
- Preserve the draft as skill arguments and apply snippet checkbox changes. Refuse insertion when the draft starts with a slash command.
- Add `showOnDemandSkills` to global and trusted project settings. It defaults to `true` and refreshes when the menu opens. Disabling it hides the skills section and skips skill discovery.

### Fixed

- Keep skill commands intact when snippets modify their arguments, so Pi can expand the selected skill.
- Leave non-interactive input unchanged without consuming selected snippets.
- Warn about invalid or unreadable settings files and preserve lower-layer settings instead of failing extension loading.

## [0.2.0] - 2026-10-21

### Changed

- Align the snippet picker with Code Block Copy: use circular selection markers, number-key toggles for the first nine items, and non-wrapping navigation.
- Enter applies the highlighted snippet when none are checked and also works from preview.
- Left/Right open and close preview alongside the existing Tab controls, and the picker fits smaller terminals.

## [0.1.1] - 2026-10-16

### Changed

- Merges to `main` that bump the version are tagged `v<version>` automatically after CI passes, and pull requests that trigger CI must bump the version with a matching changelog section.

## [0.1.0] - 2026-10-07

### Added

- Initial standalone Pi package.
- Toggle menu, opened with `Ctrl+\` or `/snippets`, for selecting snippets to prepend or append to the next message.
- Layered snippet discovery: bundled defaults, global snippets in the Pi agent directory, and project snippets in `.pi/prompt-snippets/`.
- Field-by-field overrides by snippet ID, with `enabled: false` to remove a lower-layer snippet.
- Project snippets load only when Pi grants project trust.
- Configurable or disabled shortcut through `prompt-snippets.json` in the Pi agent directory.
- Protection against applying snippets twice when the extension is loaded more than once.
- Automated tests and open source project documentation.

[Unreleased]: https://github.com/datfinesoul/pi-prompt-snippets/compare/v0.4.2...HEAD
[0.4.0]: https://github.com/datfinesoul/pi-prompt-snippets/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/datfinesoul/pi-prompt-snippets/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/datfinesoul/pi-prompt-snippets/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/datfinesoul/pi-prompt-snippets/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/datfinesoul/pi-prompt-snippets/releases/tag/v0.1.0
