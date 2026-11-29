# Praxis Carousel Generator

AI-assisted Instagram carousel generator & object-based slide editor built with SvelteKit 2, Svelte 5, Tailwind CSS v4, Zod, `html-to-image`, `jszip`, and `pdf-lib`.

## Key Features

- **Structured JSON Document (`CarouselDoc`)**: Every text, shape, and image remains an editable object (never flattened to raster until export).
- **Slide-Isolated Editing & Regeneration**: Editing or regenerating a single slide leaves all other slides untouched.
- **Deterministic Style Sets**: 3 built-in visual styles (`Editorial Dark`, `Clean Light`, `Bold Indigo`) across both `4:5` (`1080×1350`) and `1:1` (`1080×1080`).
- **AI Copy Pipeline + Fact Guard**: Generates hook, angle, outline (approval step), per-slide copy, CTA, and optional caption/hashtags via OpenRouter, with Zod + `jsonrepair` validation, numeric fact-grounding, and deterministic fallback when no API key is configured.
- **Browser-Only Exact-Size Export**: Preview all slides before exporting pixel-exact `1080×1350` or `1080×1080` PNG, JPG, ZIP, or PDF directly in the browser.
- **Autosave Drafts**: Automatic local draft persistence so work survives reloads.

## Run Locally (Docker)

```bash
docker build --target test -t praxis-carousel:test .
docker build -t praxis-carousel .
docker run -p 3000:3000 -e OPENROUTER_API_KEY=your_key praxis-carousel
```

## Run Locally (Bun)

```bash
bun install
bun run dev
```
