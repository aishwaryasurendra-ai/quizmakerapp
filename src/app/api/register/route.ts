import { NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { isEmail, isNonEmptyString, jsonError, readJsonBody } from "@/lib/http";
import { DuplicateUserError, createUser } from "@/lib/services/users";

export async function POST(request: Request) {
	const body = await readJsonBody(request);
	if (!body || typeof body !== "object") {
		return jsonError(400, "Invalid request body");
	}

	const { firstName, lastName, username, email, passwordHash } = body as Record<
		string,
		unknown
	>;

	if (
		!isNonEmptyString(firstName) ||
		!isNonEmptyString(lastName) ||
		!isNonEmptyString(username) ||
		!isNonEmptyString(email) ||
		!isEmail(email) ||
		!isNonEmptyString(passwordHash)
	) {
		return jsonError(400, "Invalid registration details");
	}

	try {
		const db = await getDb();
		const user = await createUser(db, {
			firstName: firstName.trim(),
			lastName: lastName.trim(),
			username: username.trim(),
			email: email.trim(),
			passwordHash,
		});
		return NextResponse.json(user, { status: 201 });
	} catch (error) {
		if (error instanceof DuplicateUserError) {
			return jsonError(409, "Username or email already taken");
		}
		return jsonError(500, "Unable to register");
	}
}
