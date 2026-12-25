## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues on this repo, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Admin panel conventions

### Entity pickers

Every form field that picks an entity (customer, device, action, …) offers creating one from two places, and both behave the same. A picker used as a list filter (e.g. the owner filter on the devices page) only picks.

- **The picker**: `<Entity>Picker` wraps react-select's `CreatableSelect` and takes `onCreate(text)`. The create row sits last (`createOptionPosition="last"`), is built with `lib/createOption.ts`, rendered with `CreateOptionLabel`, and reads `New <entity> "{{text}}"`.
- **The field header**: the label on the left, a `Button variant="link" size="xs"` with a `Plus` icon reading `New <entity>` on the right; disabled whenever the picker is.
- **One dialog for both**: each path opens the same `<Entity>FormDialog`, the picker passing what was typed as its default (name, model, …) and the button an empty one. On save, the new entity becomes the picker's value. Render the dialog outside the `<form>`.

The devices field in `ServiceForm.tsx` is the reference implementation; copy its shape when adding a picker.

### Overlays

Dialogs, drawers, picker lists, selects, menus, the lightbox and toasts follow these. Fix a breach in the shared place (`components/ui/`, `selectMenuProps`), not per screen.

- **One layer at a time**: Escape, or a click or tap outside, closes only the topmost thing, and that tap does nothing else.
- **Typed text**: a click outside does not close a dialog or drawer holding typed, unsaved text.
- **Layers Radix doesn't know** (react-select lists, toasts, the lightbox): a dialog or drawer must not treat their Escape or pointer-down as its own dismissal. Teach both `dialog.tsx` and `sheet.tsx` about any new one.
- **Focus goes back**: closing returns it to what opened the overlay, or to a neighbour if that is gone. Dialogs here are controlled, without a `DialogTrigger`, so this is not automatic. A trigger whose action is running takes `aria-disabled`, not `disabled`.
- **Fits the room**: a list or menu is never taller than the space it has, and scrolls, also when reopened or after a resize (Radix: `--radix-*-content-available-height`). It closes if its trigger scrolls away or is hidden by a breakpoint.
- **Pickers** get menu behaviour from `selectMenuProps`: Tab picks nothing, and a multi-picker stays open after a pick, on touch too. The list is not portalled.
- **In a menu**, every control is a menu item; a plain button there can't be reached by keyboard.
- **One scrollbar**: the dialog body or drawer is the only scroller, with no scrolling box inside it. Text from the database wraps, even a single long word.
- **Toasts** never cover a dialog's buttons.
- **Tests** (Playwright) check what staff see, at desktop, short (1280×520) and phone (375px, touch) sizes: what is open, in view, focused and kept.
