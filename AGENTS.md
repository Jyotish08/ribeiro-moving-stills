# Project rules

- Seed portfolio content lives in `src/data/artworks.ts` as typed `Artwork` records; `src/data/artworkStore.ts` merges it with creator entries, later-attached original memos and revisit notes saved in IndexedDB (`src/lib/db.ts`). Pages read pieces only through the store hooks (`useArtworks`, `useArtwork`, `useStoreReady`) so a future backend can replace the store without touching views.
- Store rules (merge, memo lock, revisit append, legacy localStorage migration, archive export/import) are pure functions in `artworkStore.ts`, covered by `src/data/artworkStore.test.ts`; Projects-page filters live in `src/data/filters.ts` with `filters.test.ts` (`bun run test`).
- Importing an archive or migrating old saves only adds missing items, never overwrites, so a backup can't clobber the original voice.
- Built-in covers are stored as `preset:<id>` refs and resolved at read time, because bundled asset URLs change between builds.
- `mediaPreview` is a discriminated union (image | video | interactive-ui); interactive UI pieces are React components registered by id in `MediaPreview.tsx`. A Web/UI piece's optional `liveUrl` is embedded by `LiveSiteFrame` with `mediaPreview` as the fallback, because many sites block iframes.
- The in-the-moment voice memo (`audioUrl` + `audioMeta`), later `revisitMemos`, and written `retrospectiveNotes` are separate fields shown in separate sections; the original memo can only be attached when missing, never replaced.
- Sample memo audio lives in `public/audio/`, sample video in `public/video/`.
- Creative lineage uses optional status, parentId and branchNote on the existing flat Artwork records; cycle-safe pure helpers in `lineage.ts` drive separate shelves and bounded comparisons, keeping archives backward-compatible without a canvas.
- New entry validation is shared by the form and store through `canCreateEntry`, so lightweight Sparks and complete pieces follow the same rules at both entry points.
- The app-level AudioQueueProvider owns queue playback and the audio element outside routes; navigation and shelf changes must not reset it.
- Quick capture adapts input to the existing Spark schema through `buildSparkInput` and saves through `addArtwork`, preserving the shared IndexedDB store and lineage rules.
- Home-screen installation is manifest-only with local icons; do not add offline caching or an app-shell service worker unless explicitly requested.
