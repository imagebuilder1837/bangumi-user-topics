# Repository instructions

## Project constraints

- Preserve Bangumi's host DOM and runtime state.
- For UI styling, reuse applicable Bangumi-native CSS first. When custom CSS is necessary, notify the human about the gap and the styles being added.
- Userscript metadata and version fields require explicit per-field approval. See `docs/agents/metadata.md`.
- `src/index.user.js` is generated. Locate maintained sources through `docs/architecture.md`.
- Use Conventional Commits. Run `npm run check` on the final change state before committing.

## Documentation

Read and maintain relevant documentation as its knowledge is used or changed. Create files when actual knowledge exists:

- `README.md`: modify only when explicitly requested by the user.
- `docs/user/`: extended user documentation beyond `README.md`.
- `docs/product.md`: product positioning, mental model, design principles, and explicit non-goals.
- `docs/architecture.md`: overall architecture, module responsibilities, code entry points, and key runtime flows.
- `docs/development.md`: environment setup, build, and debug guide (omit pinned dependency versions).
- `docs/external/`: reusable investigated facts about external systems.

## Work Records

Change-specific decision records and multi-session execution progress live on the project's issue tracker. Modify it only when explicitly requested by the user or within an authorized skill workflow.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues via `gh`. See `docs/agents/issue-tracker.md`.

### Domain docs

Use the single-context layout: root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
