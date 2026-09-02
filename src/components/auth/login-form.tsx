"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setCurrentUserId } from "@/lib/current-user";
import { hashPassword } from "@/lib/password-hash";

export function LoginForm() {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);

		const form = new FormData(event.currentTarget);
		const identifier = String(form.get("identifier") ?? "");
		const password = String(form.get("password") ?? "");

		try {
			const passwordHash = await hashPassword(password);
			const response = await fetch("/api/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					identifier,
					passwordHash,
				}),
			});
			const payload = (await response.json()) as { id?: string; error?: string };

			if (response.status === 200 && payload.id) {
				setCurrentUserId(payload.id);
				router.push("/mcq");
				return;
			}

			setError(payload.error ?? "Unable to log in");
		} catch {
			setError("Unable to log in");
		} finally {
			setPending(false);
		}
	}

	return (
		<form onSubmit={onSubmit} className="flex flex-col gap-4">
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor="identifier">Username or email</FieldLabel>
					<Input id="identifier" name="identifier" autoComplete="username" required />
				</Field>
				<Field>
					<FieldLabel htmlFor="password">Password</FieldLabel>
					<Input
						id="password"
						name="password"
						type="password"
						autoComplete="current-password"
						required
					/>
				</Field>
			</FieldGroup>
			{error ? <FieldError>{error}</FieldError> : null}
			<Button type="submit" disabled={pending} className="w-full">
				Log in
			</Button>
		</form>
	);
}
