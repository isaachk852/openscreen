import {
	REEL_MAX_DURATION_SEC,
	REEL_MIN_DURATION_SEC,
	REEL_TARGET_DURATION_SEC,
	type ReelAnalysisInput,
} from "./types";

function formatTimestamp(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const minutes = Math.floor(total / 60);
	const secs = total % 60;
	return `${minutes}:${secs.toString().padStart(2, "0")}`;
}

export function buildReelHighlightPrompt(input: ReelAnalysisInput): string {
	const maxCandidates = Math.max(1, Math.min(input.maxCandidates ?? 5, 8));
	const preferredDuration = Math.max(
		REEL_MIN_DURATION_SEC,
		Math.min(input.preferredDurationSec ?? REEL_TARGET_DURATION_SEC, REEL_MAX_DURATION_SEC),
	);
	const transcript = input.segments
		.filter((segment) => segment.text.trim().length > 0)
		.map(
			(segment) =>
				`[${formatTimestamp(segment.startSec)}-${formatTimestamp(segment.endSec)} | ${segment.startSec.toFixed(2)}-${segment.endSec.toFixed(2)}s] ${segment.text.trim()}`,
		)
		.join("\n");

	return `You are an expert short-form video editor. Find the strongest standalone moments in the timestamped transcript below and propose up to ${maxCandidates} clips for Reels/Shorts.

Selection rules:
- Each clip should make sense without requiring the rest of the video.
- Prefer a strong hook or intriguing statement in the first 1-3 seconds.
- Prioritize useful, surprising, opinionated, actionable, emotionally resonant, or highly shareable ideas.
- Preserve complete thought boundaries instead of cutting mid-sentence.
- Target about ${preferredDuration} seconds. Acceptable duration is ${REEL_MIN_DURATION_SEC}-${REEL_MAX_DURATION_SEC} seconds when needed for a complete idea.
- Avoid setup-only passages, repetition, filler, housekeeping, and context-dependent references.
- Avoid clips that are mostly a CTA unless the clip already contains substantial standalone value.
- Do not invent words or timestamps. Use only the supplied transcript.
- Rank candidates by likely shareability, not chronological order.

Return JSON only using exactly this shape:
{
  "candidates": [
    {
      "startSec": 0,
      "endSec": 30,
      "score": 0,
      "hook": "short description of the opening hook",
      "reason": "why this works as a standalone short",
      "title": "concise suggested Reel title",
      "transcriptExcerpt": "verbatim-ish excerpt from the supplied transcript"
    }
  ]
}

Language of the recording: ${input.language}.

Transcript:
${transcript}`;
}
