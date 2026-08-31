import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { isNonEmptyString, jsonError, readJsonBody } from "@/lib/http";
import {
	findUserByIdentifier,
	passwordHashesEqual,
	toPublicUserFromRecord,
} from "@/lib/services/users";

const INVALID_LOGIN = "Invalid username, email, or password";

export async function POST(request: Request) {
	const body = await readJsonBody(request);
	if (!body || typeof body !== "object") {
		return jsonError(400, "Invalid request body");
	}

	const { identifier, passwordHash } = body as Record<string, unknown>;

	if (!isNonEmptyString(identifier) || !isNonEmptyString(passwordHash)) {
		return jsonError(400, "Invalid login details");
	}

	try {
		const db = await getDb();
		const user = await findUserByIdentifier(db, identifier.trim());
		if (!user || !passwordHashesEqual(user.passwordHash, passwordHash)) {
			return jsonError(401, INVALID_LOGIN);
		}

		return NextResponse.json(toPublicUserFromRecord(user), { status: 200 });
	} catch {
		return jsonError(500, "Unable to log in");
	}
}
