# Project rules

- Portfolio content lives in `src/data/artworks.ts` as typed `Artwork` records; pages read only through its helpers (`artworksByDate`, `getArtworkById`, `getCoverImage`) so a future backend can replace the seed array without touching views.
- `mediaPreview` is a discriminated union (image | video | interactive-ui); interactive UI pieces are React components registered by id in `MediaPreview.tsx`.
- The in-the-moment voice memo (`audioUrl` + `audioMeta`) and later `retrospectiveNotes` are kept as separate fields and shown in separate sections, so hindsight never overwrites the original voice.
- Sample memo audio lives in `public/audio/`, sample video in `public/video/`.
