import { useMemo, useState } from "react";
import { toast } from "sonner";
import { buildReelHighlightPrompt } from "@/lib/ai-reels/prompt";
import { parseReelCandidatesResponse } from "@/lib/ai-reels/parser";
import type { ReelCandidate } from "@/lib/ai-reels/types";
import { replaceTimeline } from "@/lib/ai-edition/document/timeline";
import { useProjectStore } from "@/lib/ai-edition/store/projectStore";
import { useTranscriptionStore } from "@/lib/ai-edition/store/transcriptionStore";
import { nativeBridgeClient } from "@/native";

function formatTime(seconds: number) {
	const total = Math.max(0, Math.round(seconds));
	const mins = Math.floor(total / 60);
	const secs = total % 60;
	return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function candidateDuration(candidate: ReelCandidate) {
	return Math.max(0, candidate.endSec - candidate.startSec);
}

function bestTranscript(document: NonNullable<ReturnType<typeof useProjectStore.getState>["document"]>) {
	return [...document.transcripts]
		.filter((t) => t.segments.some((s) => s.kind === "speech" && s.text.trim()))
		.sort((a, b) => {
			const aChars = a.segments.reduce((sum, s) => sum + s.text.length, 0);
			const bChars = b.segments.reduce((sum, s) => sum + s.text.length, 0);
			return bChars - aChars;
		})[0];
}

export function AiReelsLauncher() {
	const document = useProjectStore((s) => s.document);
	const loadProject = useProjectStore((s) => s.loadProject);
	const setCurrentTime = useProjectStore((s) => s.setCurrentTime);
	const setPlaying = useProjectStore((s) => s.setPlaying);
	const requestTimelineTranscripts = useTranscriptionStore((s) => s.requestTimelineTranscripts);
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [candidates, setCandidates] = useState<ReelCandidate[]>([]);
	const [creatingIndex, setCreatingIndex] = useState<number | null>(null);

	const canAnalyze = Boolean(document?.assets.length);
	const title = document?.project.title ?? "Video";
	const hasTranscript = useMemo(
		() => Boolean(document && bestTranscript(document)),
		[document],
	);

	const analyze = async () => {
		if (!document) return;
		setBusy(true);
		try {
			if (!bestTranscript(useProjectStore.getState().document ?? document)) {
				toast.info("Creating captions locally first...");
				await requestTimelineTranscripts();
			}

			const latest = useProjectStore.getState().document;
			if (!latest) throw new Error("Project is no longer available.");
			const transcript = bestTranscript(latest);
			if (!transcript) {
				throw new Error("No speech transcript is available for this project.");
			}

			const snapshot = await nativeBridgeClient.aiEdition.llmGetSnapshot();
			if (!snapshot.config) {
				throw new Error("No AI provider configured. Open Settings > AI and add an API key first.");
			}

			const segments = transcript.segments
				.filter((segment) => segment.kind === "speech" && segment.text.trim())
				.map((segment) => ({
					startSec: segment.startSec,
					endSec: segment.endSec,
					text: segment.text.trim(),
				}));

			const prompt = buildReelHighlightPrompt({
				language: transcript.language || "auto",
				segments,
				maxCandidates: 5,
				preferredDurationSec: 30,
			});

			const session = await nativeBridgeClient.aiEdition.chatCreateSession(
				latest.project.id,
				"AI Reels analysis",
			);
			const result = await nativeBridgeClient.aiEdition.chatRun(
				latest.project.id,
				session.id,
				`${prompt}\n\nImportant: do not use editing tools. Return only the requested JSON.`,
			);
			if (!result.success || !result.assistantMessage?.content) {
				throw new Error(result.error || "AI did not return reel candidates.");
			}

			const next = parseReelCandidatesResponse(result.assistantMessage.content)
				.filter((candidate) => candidate.endSec <= Math.max(...segments.map((s) => s.endSec), 0) + 1)
				.slice(0, 5);
			if (next.length === 0) throw new Error("AI returned no usable reel candidates.");
			setCandidates(next);
			toast.success(`Found ${next.length} shareable moments`);
		} catch (error) {
			toast.error("Could not create AI Reel suggestions", {
				description: error instanceof Error ? error.message : String(error),
			});
		} finally {
			setBusy(false);
		}
	};

	const preview = (candidate: ReelCandidate) => {
		setCurrentTime(candidate.startSec);
		setPlaying(true);
		toast.info(`Previewing ${formatTime(candidate.startSec)}-${formatTime(candidate.endSec)}`);
	};

	const createReel = async (candidate: ReelCandidate, index: number) => {
		const source = useProjectStore.getState().document;
		if (!source) return;
		setCreatingIndex(index);
		try {
			const created = await nativeBridgeClient.aiEdition.create(
				`${source.project.title} - Reel ${index + 1}`,
			);
			if (!created.success || !created.document) throw new Error(created.error || "Could not create project");
			const shell = created.document as typeof source;
			let reel = replaceTimeline(
				{ ...source, project: shell.project },
				[{ startSec: candidate.startSec, endSec: candidate.endSec }],
				"AI-selected Reel highlight",
				"agent",
				{ preserveTrims: false },
			);
			const duration = candidateDuration(candidate);
			reel = {
				...reel,
				legacyEditor: {
					...(reel.legacyEditor ?? {}),
					aspectRatio: "9:16",
				},
				timeline: {
					...reel.timeline,
					captionRanges: [{ startSec: 0, endSec: duration, reason: "AI Reel captions" }],
				},
			};
			const saved = await nativeBridgeClient.aiEdition.save(reel);
			if (!saved.success) throw new Error(saved.error || "Could not save Reel project");
			await loadProject(shell.project.id);
			setCurrentTime(0);
			setPlaying(false);
			setOpen(false);
			toast.success("Reel created as a separate 9:16 project", {
				description: `${Math.round(duration)}s clip with captions enabled. Your original project was not changed.`,
			});
		} catch (error) {
			toast.error("Could not create Reel", {
				description: error instanceof Error ? error.message : String(error),
			});
		} finally {
			setCreatingIndex(null);
		}
	};

	if (!document) return null;

	return (
		<>
			<button
				type="button"
				onClick={() => setOpen(true)}
				disabled={!canAnalyze}
				style={{
					position: "fixed",
					right: 20,
					bottom: 20,
					zIndex: 1200,
					border: "1px solid rgba(255,255,255,.15)",
					borderRadius: 999,
					padding: "10px 16px",
					background: "var(--brand, #6d5dfc)",
					color: "white",
					fontWeight: 700,
					boxShadow: "0 10px 30px rgba(0,0,0,.28)",
					cursor: canAnalyze ? "pointer" : "not-allowed",
				}}
			>
				✨ Create Reels with AI
			</button>

			{open ? (
				<div
					role="dialog"
					aria-modal="true"
					style={{
						position: "fixed",
						inset: 0,
						zIndex: 1500,
						background: "rgba(0,0,0,.58)",
						display: "grid",
						placeItems: "center",
						padding: 24,
					}}
					onMouseDown={(e) => {
						if (e.currentTarget === e.target) setOpen(false);
					}}
				>
					<div style={{ width: "min(760px, 96vw)", maxHeight: "86vh", overflow: "auto", background: "var(--bg, #111)", color: "var(--fg, #fff)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 18, padding: 22, boxShadow: "0 24px 80px rgba(0,0,0,.45)" }}>
						<div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
							<div>
								<h2 style={{ margin: 0, fontSize: 22 }}>Create Reels with AI</h2>
								<p style={{ margin: "7px 0 0", opacity: .68, fontSize: 13 }}>{title} · finds 20-35 second standalone moments and creates a separate 9:16 edit.</p>
							</div>
							<button type="button" onClick={() => setOpen(false)} style={{ border: 0, background: "transparent", color: "inherit", fontSize: 22, cursor: "pointer" }}>×</button>
						</div>

						<div style={{ marginTop: 18, display: "flex", gap: 10, alignItems: "center" }}>
							<button type="button" onClick={() => void analyze()} disabled={busy} style={{ border: 0, borderRadius: 10, padding: "10px 14px", fontWeight: 700, cursor: busy ? "wait" : "pointer", background: "var(--brand, #6d5dfc)", color: "white" }}>
								{busy ? (hasTranscript ? "Finding highlights..." : "Transcribing + finding highlights...") : candidates.length ? "Analyze again" : "Find shareable moments"}
							</button>
							<span style={{ fontSize: 12, opacity: .58 }}>Uses local transcription + your configured AI provider.</span>
						</div>

						{candidates.length ? (
							<div style={{ display: "grid", gap: 12, marginTop: 18 }}>
								{candidates.map((candidate, index) => (
									<div key={`${candidate.startSec}-${candidate.endSec}`} style={{ border: "1px solid rgba(255,255,255,.11)", borderRadius: 14, padding: 15, background: "rgba(255,255,255,.035)" }}>
										<div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
											<div style={{ fontWeight: 800 }}>{candidate.score}/100 · {Math.round(candidateDuration(candidate))}s · {formatTime(candidate.startSec)}-{formatTime(candidate.endSec)}</div>
											<div style={{ fontSize: 12, opacity: .62 }}>#{index + 1}</div>
										</div>
										<div style={{ marginTop: 7, fontSize: 16, fontWeight: 750 }}>{candidate.title}</div>
										<div style={{ marginTop: 7, fontSize: 13, lineHeight: 1.5, opacity: .86 }}>{candidate.transcriptExcerpt}</div>
										<div style={{ marginTop: 8, fontSize: 12, opacity: .6 }}>Why it works: {candidate.reason}</div>
										<div style={{ display: "flex", gap: 8, marginTop: 12 }}>
											<button type="button" onClick={() => preview(candidate)} style={{ borderRadius: 9, padding: "8px 11px", border: "1px solid rgba(255,255,255,.14)", background: "transparent", color: "inherit", cursor: "pointer" }}>Preview</button>
											<button type="button" disabled={creatingIndex !== null} onClick={() => void createReel(candidate, index)} style={{ borderRadius: 9, padding: "8px 11px", border: 0, background: "var(--brand, #6d5dfc)", color: "white", fontWeight: 700, cursor: creatingIndex !== null ? "wait" : "pointer" }}>
												{creatingIndex === index ? "Creating..." : "Create 9:16 Reel"}
											</button>
										</div>
									</div>
								))}
							</div>
						) : null}
					</div>
				</div>
			) : null}
		</>
	);
}
