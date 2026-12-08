# Label design

The authenticated, booth-scoped editor supports sticker dimensions, field positioning, typography, and a thermal-rendered sample preview. Vendors can save versioned designs after the owner applies the migration. The save action checks ownership, geometry, printer width, and sample overflow, then sets the booth printer's label size to the design size so printing no longer rescales it.

Saved designs print on live orders, scaled to the paired printer's label size. The designer shows a note when that size differs from the design, and, for a Feie printer, that it prints the standard label. The sample preview never sends a print job. The "Print test label" button saves a changed design first, then reuses `sendTestPrint` (so its 15-second cooldown and label-access check apply; a refused re-print shows as a neutral "Printer is busy, try again in Ns"); it is off (the tooltip gives the reason) when the booth has no printer or the printer is offline. While the printer is offline and the tab is visible the page asks the server again every 15 seconds, and the retry icon in the printer status pill does the same on demand. A change made during the save triggers one more save before sending, then asks the vendor to press again. When the saved design could not be used it says the default label printed, and a Feie printer is told it prints the standard label.

Without `?location` the page opens the first booth and shows a compact booth select in the toolbar when the vendor has several; a vendor with no active booth sees a "No booth to design for yet" empty state, while an unknown `?location` id is still a 404. New fields and logos are placed by `findFreeSpot` in `sticker-move.ts` so they do not overlap existing elements. The rendered preview is kept in a blob URL that is revoked on the next edit or render, and its request times out after 20 seconds.

## Moving fields

Each field on the preview is a focusable button named "Select <field>" and described by the arrow-key instructions. Dragging and the arrow keys (1 mm, Shift 10 mm) share `clampPosition` in `sticker-move.ts`, so both stay inside the printable margins.

## Resizing

The selected element shows eight handles (corners and edges) in a pointer-transparent frame next to its button, so they never take the body's move-drag. Dragging one runs `resizeBox` in `sticker-move.ts`: the opposite edge stays fixed, the moving edge stops at the printable margin and at a 2 mm minimum, and a logo keeps its aspect ratio on corner handles. A drag is clamped, never rejected, and is one Undo entry (the pre-drag template is stored on the first change). Alt or Ctrl with an arrow key resizes by 1 mm (Shift 10 mm), Right and Down growing; the sr-only hint describes it. Only corner handles lock a logo's aspect ratio; the edge handles and the arrow keys resize one axis freely. A text field never shrinks below one line of its font size (1.25 x, plus a small allowance), so a resize cannot produce a design that fails the save-time fit check; this is clamped silently. A box that starts outside the margins is pulled back inside them when a resize begins.

The panel's number inputs (`number-field.tsx`) keep the typed text as a draft. A value that clamping would not change is applied at once; anything else (empty, below the minimum, past the margins) waits for blur or Enter and is then clamped (`clampSize`, `clampPosition`) rather than refused. The message area under the settings has a fixed height so an error never makes the page taller.

## Editing and removing

The selected element gets a solid outline and a name tag on the sticker, and an "Editing: <name>" panel (`position-panel.tsx`) directly under the Fields list. It groups Position (X/Y from the top-left, mm), Size, and for fields Text (size, a Bold toggle, align left/centre/right buttons). A field can be removed three ways: the X on its chip in the Fields list (`field-chips.tsx`), Delete or Backspace on a focused canvas element, or Remove in the panel header. All three go through `removeElement`, so they land on the Undo history and a removed logo still discards its stored file. The last element cannot be removed; the controls are disabled with a title saying why. The same reason is exposed to screen readers through an `sr-only` description. After a removal the neighbouring element (the next one, or the previous when the last was removed) becomes selected and its canvas button takes focus (`element-focus.ts`); `element-name.ts` holds the display names and the blocked-removal reason, and `update-error.ts` the message for a rejected edit.

## Print preview

"Render print preview" opens a dialog (`preview-dialog.tsx`, built on the shared `Dialog` from `@merqo/ui/primitives`) that shows the rendering state, the image, any render error and a Close button. Its own Close button is the only one (the dialog's corner X is hidden), and closing clears the error so it cannot reappear under the page controls. Re-opening re-renders. Any edit bumps `previewVersion`, drops the image and closes the dialog.

## Logos

A vendor can upload one PNG or JPEG logo (512 KB and 1024 by 1024 pixels at most) and place it as a `logo` element. `uploadStickerLogo` decides the type from magic bytes, reads the pixel size from the PNG or JPEG header (`logo-image.ts`), and stores the file with the service role at `<vendor_id>/<booth_id>/<uuid>.<png|jpg>` in the private `sticker-logos` bucket. The template holds only that storage path. The page signs short-lived URLs with the vendor session so bucket RLS decides what is visible. `removeStickerLogo` deletes the file unless a saved version still uses it and returns `kept` so the client knows whether it survived, and `saveStickerDesign` refuses logos outside the vendor and booth folder or missing from storage.

Logos are drawn into the print preview and live labels as dithered 1-bit images. The preview only loads logos from the signed-in vendor's own folder.

The page header (the shared `@merqo/ui` `PageHeader`) sets the "Printers" eyebrow and links back to Printers.
The designer page carries the tab title "Label design", matching its heading.

A failed save shows its message through the shared `@merqo/ui` `FormError`.

`loading.tsx` is the route's skeleton, built from the shared `Skeleton`, using the page's `max-w-6xl` cap so the layout does not jump when data arrives; the shared skeleton pulses only when motion is allowed.

A booth with no saved design starts from `startTemplateFor(printer)` (`src/lib/sticker-start.ts`): the 50x30 landscape preset, the default fitted to other sizes, or the plain default for Feie or no printer. Reset preview returns to that same start. The canvas mirrors the renderer's small-text rule (`needsBoldFace`, `src/lib/print-legibility.ts`) using the printer's dpi and the contain-scale; it cannot mirror fit-mode shrinking. The Render preview route renders at scale 1, so text that is only bolded by scale-to-fit shows regular there.

A compact chip under the size inputs ("Printer label is 50×30 mm · Match", only on a mismatch and never for Feie; its title explains the scaling) offers Match, which calls `fitTemplateToSize` from `src/lib/sticker-fit.ts` through the designer's `update()` so undo and saved status keep working. A Width or Length change never fails on field extents: `fitElementsToSize` (same file) first slides any element that would leave the printable area back inside, and only shrinks one that is bigger than the area (text font capped to its box height), all as a single Undo entry. Sizes outside 20 to 200 by 20 to 500 mm, or margins that leave no area, are still refused with a message that names the cause.

## Layout and zoom

The page header (title row, right side; wraps under the title on phones) shows the booth (a select when the vendor has several, otherwise the name, truncated with a tooltip), a dot, and the printer status pill (`designer-header-status.tsx`; online, offline with a "Check again" icon that also polls every 15 s, or no printer). One toolbar sits above the editor and holds editing actions only: Label size (Width and Length with mm beside each narrow `tabular-nums` input, each with its allowed range underneath: the printer model's width range from `printer-catalog.ts`, else the schema bounds, and always 20-500 mm for Length; a value outside it turns red as it is typed), Undo and Reset, Preview, Print test and the primary Save pinned right. Below `sm` it is two rows (size, then actions; Preview and Print test are icon-only with tooltips); from `sm` it is one row of groups split by dividers that wraps rather than clips, so nothing overflows horizontally at any width. The buttons keep their long accessible names ("Render print preview", "Print test label", "Save design"). Under the toolbar one reserved helper line (`min-h-5`) holds the Feie standard-label note, the offline print blocker, print results, the "Design saved" note and logo upload errors, so none of them shifts the editor. The canvas area is the focus, with the field list, the selected field's properties and an "Add field" card in a 20 rem column on the right; the card always shows (it also holds the Logo button) and lists only fields not yet on the label. The sticker is sized to fit the canvas area by both width and height, so no allowed size needs scrolling at Fit.

The Logo button (`logo-button.tsx`, in the "Add field" card as "+ Logo") opens the file picker directly when there is no logo (the format hint is its tooltip) and a small panel with the hint, Replace and Remove once there is one (focus moves into the panel, and returns to the button on Escape, Replace or Remove; Tab out closes it). Image files can be dropped on the button. Its accessible name is "Upload logo" or "Replace logo". It reuses `uploadLogo` and `discardLogo` from `logo-panel.tsx`.

The zoom control floats at the bottom centre of the canvas card. The card's wrapper uses `lg:self-start` so it is as tall as the canvas, not stretched to the taller sidebar, which keeps the control against the canvas with no gap below.

`canvas-zoom.ts` sizes the label: at Fit (100%) it is the largest label that fits the preview area in both directions with 32 px padding, so a tall 50x60 label is fully visible; the area uses `m-auto` centring on a scrolling flex box so a zoomed-in label scrolls without clipping its top or left. Zoom is a multiple of Fit from 25% to 400%, driven by the pill controls (Zoom out, Zoom in, Fit to screen) and Ctrl or Cmd with the wheel. Dragging and resize handles derive mm per pixel from the canvas's rendered width (`use-canvas-drag.ts`, `use-resize-drag.ts`), so they track the cursor at any zoom.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

Undo keeps the current selection when that element still exists in the restored template, and falls back to the first element only when it does not. A typed number edit is one Undo entry however many keystrokes it took: `NumberField` tells `onCommit` whether it already reported during the current focus session, and the designer's `update()` folds those continuing reports into the entry the first one pushed. A blur or Enter with an unchanged value adds nothing. The Width and Length inputs (`sticker-size.tsx`) commit only on blur or Enter, so typing a size is one Undo entry that restores both the old size and the pre-fit element positions; changing the other dimension is a separate entry.

The Queue position field (`queue_position`, shown as "Queue #n") is no longer offered by `add-field-buttons.tsx`, but stays a valid type (`sticker-content.ts` example and name), so saved designs that contain it still render, select and delete; the save action accepts it (`actions.ts`). A design without it still gets a small queue line on live orders when there is room, see `withQueueFallback` in `src/lib/README.md`.

## Custom text elements

The template schema now has a `text` element kind and optional `hidden`/`locked` flags (see `src/lib/README.md`). The designer only labels a `text` element with its own text; the layers and text editing UI is not built yet.
