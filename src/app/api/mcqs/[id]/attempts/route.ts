import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { attemptErrorResponse, isNonEmptyString, jsonError, readJsonBody } from "@/lib/http";
import { createAttempt } from "@/lib/services/attempts";

type RouteContext = {
	params: Promise<{ id: string }>;
};

export async function POST(request: Request, { params }: RouteContext) {
	const { id } = await params;
	const body = await readJsonBody(request);

	if (!body || typeof body !== "object") {
		return jsonError(400, "Invalid attempt details");
	}

	const { choiceId, userId } = body as Record<string, unknown>;
	if (!isNonEmptyString(choiceId) || !isNonEmptyString(userId)) {
		return jsonError(400, "Invalid attempt details");
	}

	try {
		const db = await getDb();
		const attempt = await createAttempt(db, {
			mcqId: id,
			userId: userId.trim(),
			choiceId: choiceId.trim(),
		});
		return NextResponse.json(attempt, { status: 201 });
	} catch (error) {
		return attemptErrorResponse(error, "Unable to record attempt");
	}
}
