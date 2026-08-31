import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import {
	isNonEmptyString,
	jsonError,
	mcqErrorResponse,
	parseMcqPayload,
	readJsonBody,
} from "@/lib/http";
import { createMcq, listMcqs } from "@/lib/services/mcqs";

export async function GET() {
	try {
		const db = await getDb();
		const mcqs = await listMcqs(db);
		return NextResponse.json({ mcqs }, { status: 200 });
	} catch (error) {
		return mcqErrorResponse(error, "Unable to list questions");
	}
}

export async function POST(request: Request) {
	const body = await readJsonBody(request);
	const payload = parseMcqPayload(body);

	if (!payload || !body || typeof body !== "object") {
		return jsonError(400, "Invalid question details");
	}

	const { createdByUserId } = body as Record<string, unknown>;
	if (!isNonEmptyString(createdByUserId)) {
		return jsonError(400, "Invalid question details");
	}

	try {
		const db = await getDb();
		const created = await createMcq(db, {
			...payload,
			createdByUserId: createdByUserId.trim(),
		});
		return NextResponse.json(created, { status: 201 });
	} catch (error) {
		return mcqErrorResponse(error, "Unable to create question");
	}
}
