import { NextResponse } from "next/server";

import {
	ChoiceNotOnMcqError,
	IncorrectAnswerError,
	UnknownUserError,
} from "@/lib/services/attempts";
import {
	CHOICE_LABELS,
	McqNotFoundError,
	UnknownAuthorError,
	type ChoiceInput,
	type ChoiceLabel,
} from "@/lib/services/mcqs";

export function jsonError(status: number, error: string) {
	return NextResponse.json({ error }, { status });
}

export function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

export function isEmail(value: string): boolean {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function readJsonBody(request: Request): Promise<unknown> {
	try {
		return await request.json();
	} catch {
		return null;
	}
}

export type McqPayload = {
	name: string;
	question: string;
	choices: ChoiceInput[];
};

/**
 * Shared create/update payload. Authorship is checked only by the caller
 * that needs it — PUT must not accept `createdByUserId`.
 */
export function parseMcqPayload(body: unknown): McqPayload | null {
	if (!body || typeof body !== "object") {
		return null;
	}

	const { name, question, choices } = body as Record<string, unknown>;
	if (!isNonEmptyString(name) || !isNonEmptyString(question) || !Array.isArray(choices)) {
		return null;
	}

	if (choices.length !== CHOICE_LABELS.length) {
		return null;
	}

	const seen = new Set<ChoiceLabel>();
	const parsed: ChoiceInput[] = [];

	for (const choice of choices) {
		if (!choice || typeof choice !== "object") {
			return null;
		}

		const { label, body: choiceBody, isCorrect } = choice as Record<string, unknown>;
		if (typeof label !== "string" || !CHOICE_LABELS.includes(label as ChoiceLabel)) {
			return null;
		}

		const typedLabel = label as ChoiceLabel;
		if (seen.has(typedLabel) || !isNonEmptyString(choiceBody) || typeof isCorrect !== "boolean") {
			return null;
		}

		seen.add(typedLabel);
		parsed.push({
			label: typedLabel,
			body: choiceBody.trim(),
			isCorrect,
		});
	}

	if (seen.size !== CHOICE_LABELS.length) {
		return null;
	}

	if (parsed.filter((choice) => choice.isCorrect).length !== 1) {
		return null;
	}

	return {
		name: name.trim(),
		question: question.trim(),
		choices: parsed,
	};
}

export function mcqErrorResponse(error: unknown, fallback: string) {
	if (error instanceof McqNotFoundError) {
		return jsonError(404, "Question not found");
	}
	if (error instanceof UnknownAuthorError) {
		return jsonError(400, "Author does not exist");
	}
	return jsonError(500, fallback);
}

export function attemptErrorResponse(error: unknown, fallback: string) {
	if (error instanceof McqNotFoundError) {
		return jsonError(404, "Question not found");
	}
	if (error instanceof IncorrectAnswerError) {
		return jsonError(400, "Incorrect answer");
	}
	if (error instanceof UnknownUserError) {
		return jsonError(400, "User does not exist");
	}
	if (error instanceof ChoiceNotOnMcqError) {
		return jsonError(400, "Choice does not belong to this question");
	}
	return jsonError(500, fallback);
}
