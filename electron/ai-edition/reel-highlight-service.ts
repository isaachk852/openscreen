import { buildReelHighlightPrompt } from "../../src/lib/ai-reels/prompt";
import { parseReelCandidatesResponse } from "../../src/lib/ai-reels/parser";
import type {
	ReelAnalysisInput,
	ReelCandidate,
} from "../../src/lib/ai-reels/types";
import {
	createOpenScreenChatModel,
	messageContentToText,
} from "./deep-agent/chat-model";
import type { LlmConfigStore } from "./llm-config-store";
import { PROVIDER_DEFINITIONS } from "./provider-registry";

export interface ReelHighlightAnalysisResult {
	success: boolean;
	candidates?: ReelCandidate[];
	error?: string;
}

export async function analyzeReelHighlights(
	input: ReelAnalysisInput,
	llmConfig: LlmConfigStore,
): Promise<ReelHighlightAnalysisResult> {
	if (input.segments.length === 0) {
		return { success: false, error: "No transcript is available to analyze." };
	}

	const config = llmConfig.getConfig();
	if (!config) {
		return {
			success: false,
			error: "No LLM provider configured. Open Settings → AI to configure.",
		};
	}

	const provider = PROVIDER_DEFINITIONS.find((entry) => entry.id === config.provider);
	if (!provider) {
		return { success: false, error: `Unknown provider: ${config.provider}` };
	}

	const credential = llmConfig.getCredential(provider.id, provider.envKeys);
	if (!credential && provider.authKind === "api-key" && provider.id !== "openai-compatible") {
		return {
			success: false,
			error: `No API key for ${provider.label}. Add one in Settings → AI.`,
		};
	}

	try {
		const model = await createOpenScreenChatModel({
			provider: config.provider,
			model: config.model,
			apiKey: credential?.value,
			baseUrl: config.baseUrl,
			// Highlight selection needs ranking rather than long chain-of-thought.
			// Respect an explicit user setting, otherwise keep the one-shot call light.
			reasoningEffort: config.reasoningEffort ?? "low",
		});
		const response = await model.invoke(buildReelHighlightPrompt(input));
		const text = messageContentToText(response.content);
		const candidates = parseReelCandidatesResponse(text);
		return { success: true, candidates };
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : "AI highlight analysis failed.",
		};
	}
}
