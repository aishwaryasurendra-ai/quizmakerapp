"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { McqForm, type McqFormFields } from "@/components/mcq/mcq-form";
import { getCurrentUserId } from "@/lib/current-user";

export function McqNewPage() {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		if (!getCurrentUserId()) {
			router.replace("/login");
		}
	}, [router]);

	async function onSubmit(fields: McqFormFields) {
		const createdByUserId = getCurrentUserId();
		if (!createdByUserId) {
			router.replace("/login");
			return;
		}

		setError(null);
		setPending(true);
		try {
			const response = await fetch("/api/mcqs", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: fields.name,
					question: fields.question,
					createdByUserId,
					choices: fields.choices,
				}),
			});
			const payload = (await response.json()) as { error?: string };

			if (response.status === 201) {
				router.push("/mcq");
				return;
			}

			setError(payload.error ?? "Unable to create question");
		} catch {
			setError("Unable to create question");
		} finally {
			setPending(false);
		}
	}

	return (
		<McqForm title="Create question" pending={pending} error={error} onSubmit={onSubmit} />
	);
}
