import { z } from "zod";

export const REEL_MIN_DURATION_SEC = 20;
export const REEL_TARGET_DURATION_SEC = 30;
export const REEL_MAX_DURATION_SEC = 35;

export const reelCandidateSchema = z
	.object({
		startSec: z.number().nonnegative(),
		endSec: z.number().nonnegative(),
		score: z.number().min(0).max(100),
		hook: z.string().min(1),
		reason: z.string().min(1),
		title: z.string().min(1),
		transcriptExcerpt: z.string().min(1),
	})
	.refine((candidate) => candidate.endSec > candidate.startSec, {
		message: "endSec must be greater than startSec",
		path: ["endSec"],
	});

export const reelCandidatesResponseSchema = z.object({
	candidates: z.array(reelCandidateSchema).min(1).max(8),
});

export type ReelCandidate = z.infer<typeof reelCandidateSchema>;
export type ReelCandidatesResponse = z.infer<typeof reelCandidatesResponseSchema>;

export interface ReelTranscriptSegment {
	startSec: number;
	endSec: number;
	text: string;
}

export interface ReelAnalysisInput {
	language: string;
	segments: ReelTranscriptSegment[];
	maxCandidates?: number;
	preferredDurationSec?: number;
}
