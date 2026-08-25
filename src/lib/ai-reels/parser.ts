import {
	reelCandidatesResponseSchema,
	type ReelCandidate,
} from "./types";

function extractJsonObject(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) throw new Error("AI returned an empty response.");

	const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
	const candidate = fenced?.[1]?.trim() ?? trimmed;
	const firstBrace = candidate.indexOf("{");
	const lastBrace = candidate.lastIndexOf("}");
	if (firstBrace === -1 || lastBrace <= firstBrace) {
		throw new Error("AI response did not contain a JSON object.");
	}
	return candidate.slice(firstBrace, lastBrace + 1);
}

export function parseReelCandidatesResponse(raw: string): ReelCandidate[] {
	let decoded: unknown;
	try {
		decoded = JSON.parse(extractJsonObject(raw));
	} catch (error) {
		if (error instanceof SyntaxError) {
			throw new Error(`AI returned invalid JSON: ${error.message}`);
		}
		throw error;
	}

	const parsed = reelCandidatesResponseSchema.safeParse(decoded);
	if (!parsed.success) {
		throw new Error(`AI reel candidates failed validation: ${parsed.error.issues[0]?.message ?? "unknown error"}`);
	}

	return [...parsed.data.candidates].sort((a, b) => b.score - a.score);
}
