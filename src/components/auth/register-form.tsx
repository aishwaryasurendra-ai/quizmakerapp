"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setCurrentUserId } from "@/lib/current-user";
import { hashPassword } from "@/lib/password-hash";

export function RegisterForm() {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setPending(true);

		const form = new FormData(event.currentTarget);
		const firstName = String(form.get("firstName") ?? "");
		const lastName = String(form.get("lastName") ?? "");
		const username = String(form.get("username") ?? "");
		const email = String(form.get("email") ?? "");
		const password = String(form.get("password") ?? "");

		try {
			const passwordHash = await hashPassword(password);
			const response = await fetch("/api/register", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					firstName,
					lastName,
					username,
					email,
					passwordHash,
				}),
			});
			const payload = (await response.json()) as { id?: string; error?: string };

			if (response.status === 201 && payload.id) {
				setCurrentUserId(payload.id);
				router.push("/mcq");
				return;
			}

			setError(payload.error ?? "Unable to register");
		} catch {
			setError("Unable to register");
		} finally {
			setPending(false);
		}
	}

	return (
		<form onSubmit={onSubmit} className="flex flex-col gap-4">
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor="firstName">First name</FieldLabel>
					<Input id="firstName" name="firstName" autoComplete="given-name" required />
				</Field>
				<Field>
					<FieldLabel htmlFor="lastName">Last name</FieldLabel>
					<Input id="lastName" name="lastName" autoComplete="family-name" required />
				</Field>
				<Field>
					<FieldLabel htmlFor="username">Username</FieldLabel>
					<Input id="username" name="username" autoComplete="username" required />
				</Field>
				<Field>
					<FieldLabel htmlFor="email">Email</FieldLabel>
					<Input id="email" name="email" type="email" autoComplete="email" required />
				</Field>
				<Field>
					<FieldLabel htmlFor="password">Password</FieldLabel>
					<Input
						id="password"
						name="password"
						type="password"
						autoComplete="new-password"
						required
					/>
				</Field>
			</FieldGroup>
			{error ? <FieldError>{error}</FieldError> : null}
			<Button type="submit" disabled={pending} className="w-full">
				Register
			</Button>
		</form>
	);
}
