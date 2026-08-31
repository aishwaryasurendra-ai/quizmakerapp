import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { jsonError, mcqErrorResponse, parseMcqPayload, readJsonBody } from "@/lib/http";
import { deleteMcq, getMcq, updateMcq } from "@/lib/services/mcqs";

type RouteContext = {
	params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
	const { id } = await params;

	try {
		const db = await getDb();
		const mcq = await getMcq(db, id);
		if (!mcq) {
			return jsonError(404, "Question not found");
		}
		return NextResponse.json(mcq, { status: 200 });
	} catch (error) {
		return mcqErrorResponse(error, "Unable to load question");
	}
}

export async function PUT(request: Request, { params }: RouteContext) {
	const { id } = await params;
	const payload = parseMcqPayload(await readJsonBody(request));

	if (!payload) {
		return jsonError(400, "Invalid question details");
	}

	try {
		const db = await getDb();
		const updated = await updateMcq(db, id, payload);
		return NextResponse.json(updated, { status: 200 });
	} catch (error) {
		return mcqErrorResponse(error, "Unable to update question");
	}
}

export async function DELETE(_request: Request, { params }: RouteContext) {
	const { id } = await params;

	try {
		const db = await getDb();
		await deleteMcq(db, id);
		return NextResponse.json({ ok: true }, { status: 200 });
	} catch (error) {
		return mcqErrorResponse(error, "Unable to delete question");
	}
}
