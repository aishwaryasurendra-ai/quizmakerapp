"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { McqForm, type McqFormFields } from "@/components/mcq/mcq-form";
import type { Mcq } from "@/lib/services/mcqs";

type McqEditPageProps = {
	id: string;
};

export function McqEditPage({ id }: McqEditPageProps) {
	const router = useRouter();
	const [mcq, setMcq] = useState<Mcq | null>(null);
	const [missing, setMissing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		let cancelled = false;

		async function load() {
			try {
				const response = await fetch(`/api/mcqs/${id}`);
				if (response.status === 404) {
					if (!cancelled) {
						setMissing(true);
					}
					return;
				}
				if (!response.ok) {
					throw new Error("load failed");
				}
				const data = (await response.json()) as Mcq;
				if (!cancelled) {
					setMcq(data);
				}
			} catch {
				if (!cancelled) {
					setError("Unable to load question");
				}
			}
		}

		void load();
		return () => {
			cancelled = true;
		};
	}, [id]);

	async function onSubmit(fields: McqFormFields) {
		setError(null);
		setPending(true);
		try {
			const response = await fetch(`/api/mcqs/${id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(fields),
			});
			const payload = (await response.json()) as { error?: string };

			if (response.status === 200) {
				router.push("/mcq");
				return;
			}

			setError(payload.error ?? "Unable to update question");
		} catch {
			setError("Unable to update question");
		} finally {
			setPending(false);
		}
	}

	if (missing) {
		return (
			<div className="flex flex-col items-start gap-3 rounded-xl bg-card p-6 shadow-lg shadow-primary/10 ring-1 ring-primary/15">
				<h1 className="text-2xl font-semibold tracking-tight">Question not found</h1>
				<p className="text-muted-foreground">That question is no longer in the bank.</p>
				<Link href="/mcq" className="text-primary underline-offset-4 hover:underline">
					Back to questions
				</Link>
			</div>
		);
	}

	if (!mcq) {
		return error ? (
			<p role="alert" className="text-destructive">
				{error}
			</p>
		) : (
			<p className="text-muted-foreground">Loading question…</p>
		);
	}

	return (
		<McqForm
			title="Edit question"
			initial={mcq}
			pending={pending}
			error={error}
			onSubmit={onSubmit}
		/>
	);
}
