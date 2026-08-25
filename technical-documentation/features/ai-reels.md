# AI Reels

## Goal

Turn a long OpenScreen recording into shareable vertical clips with minimal manual editing.

## V1 workflow

1. Ensure a transcript exists using OpenScreen's existing on-device transcription pipeline.
2. Build timestamped transcript windows and send them to the configured BYOK AI provider.
3. Ask the model to return 3-5 candidate moments with start/end time, score, hook, reason and suggested title.
4. Validate the AI response before touching the timeline.
5. Let the user preview each candidate.
6. `Create Reel` creates a derived edit rather than destructively trimming the source project.
7. Default the derived edit to 9:16 and enable captions automatically.
8. Reuse the existing export pipeline.

## Highlight rubric

Prefer moments that:

- make sense without the rest of the video;
- have a strong first 1-3 seconds;
- contain a useful, surprising, opinionated, actionable or emotionally resonant idea;
- form a complete thought;
- land between 20 and 35 seconds, targeting roughly 30 seconds.

Avoid:

- setup-only passages;
- repeated points;
- filler and housekeeping;
- context-dependent references that are hard to understand standalone;
- CTAs without useful content.

## Candidate model

Each candidate must include:

- `startSec`
- `endSec`
- `score` from 0-100
- `hook`
- `reason`
- `title`
- `transcriptExcerpt`

## UI

Add a `Create Reels with AI` action in the editor.

States:

- Transcribing
- Finding highlights
- Ready

Candidate cards show:

- score
- duration
- transcript excerpt
- why the moment works
- Preview
- Create Reel

## Architecture constraints

- Reuse the existing transcript schema and on-device transcription.
- Reuse the existing captions renderer.
- Reuse the existing timeline clip model.
- Reuse the existing aspect ratio and export pipeline.
- Reuse the existing BYOK AI provider.
- Do not modify capture/native compositor unless vertical reframing later requires it.
- Do not destructively trim the source project.
- Validate model output before applying edits.
- Keep a deterministic local fallback candidate generator possible if AI is unavailable.

## V2

- Automatic screen + facecam reframing for 9:16.
- Highlight keywords in captions.
- Generate multiple hook/title variants.
- Batch export approved Reels.
- Creator profile that learns preferred highlight style.
