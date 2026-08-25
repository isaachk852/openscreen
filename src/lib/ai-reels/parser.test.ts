import { describe, expect, it } from "vitest";
import { parseReelCandidatesResponse } from "./parser";

describe("parseReelCandidatesResponse", () => {
	it("parses fenced JSON and sorts candidates by score", () => {
		const result = parseReelCandidatesResponse(`\n\`\`\`json\n{
  "candidates": [
    {
      "startSec": 10,
      "endSec": 38,
      "score": 82,
      "hook": "Second best",
      "reason": "Useful standalone point",
      "title": "Second",
      "transcriptExcerpt": "A useful point"
    },
    {
      "startSec": 50,
      "endSec": 80,
      "score": 95,
      "hook": "Best hook",
      "reason": "Strong hook and complete idea",
      "title": "Best",
      "transcriptExcerpt": "The strongest idea"
    }
  ]
}\n\`\`\`\n`);

		expect(result).toHaveLength(2);
		expect(result[0]?.score).toBe(95);
		expect(result[1]?.score).toBe(82);
	});

	it("rejects malformed candidate ranges", () => {
		expect(() =>
			parseReelCandidatesResponse(
				JSON.stringify({
					candidates: [
						{
							startSec: 30,
							endSec: 20,
							score: 90,
							hook: "Hook",
							reason: "Reason",
							title: "Title",
							transcriptExcerpt: "Excerpt",
						},
					],
				}),
			),
		).toThrow(/validation/i);
	});

	it("rejects non-JSON model output", () => {
		expect(() => parseReelCandidatesResponse("Here are some good moments."))
			.toThrow(/JSON object/i);
	});
});
