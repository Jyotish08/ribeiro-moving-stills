# Project rules

- Seed portfolio content lives in `src/data/artworks.ts` as typed `Artwork` records; `src/data/artworkStore.ts` merges it with creator entries and browser-recorded memos from localStorage. Pages read pieces only through the store hooks (`useArtworks`, `useArtwork`) so a future backend can replace the store without touching views.
- Built-in covers are stored as `preset:<id>` refs and resolved at read time, because bundled asset URLs change between builds.
- Store merge rules are covered by `src/data/artworkStore.test.ts` (`bun run test`).
- `mediaPreview` is a discriminated union (image | video | interactive-ui); interactive UI pieces are React components registered by id in `MediaPreview.tsx`.
- The in-the-moment voice memo (`audioUrl` + `audioMeta`) and later `retrospectiveNotes` are kept as separate fields and shown in separate sections, so hindsight never overwrites the original voice.
- Sample memo audio lives in `public/audio/`, sample video in `public/video/`.
