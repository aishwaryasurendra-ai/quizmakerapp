"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { Mcq } from "@/lib/services/mcqs";

type McqPreviewDialogProps = {
	mcq: Mcq | null;
	currentUserId?: string | null;
	onClose: () => void;
};

export function McqPreviewDialog({
	mcq,
	currentUserId = null,
	onClose,
}: McqPreviewDialogProps) {
	const isAuthor = mcq !== null && currentUserId === mcq.createdByUserId;

	return (
		<Dialog open={mcq !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
				<DialogHeader>
					<DialogTitle>{mcq?.name}</DialogTitle>
					<DialogDescription>{mcq?.question}</DialogDescription>
				</DialogHeader>
				{mcq && isAuthor ? (
					<ul className="flex flex-col gap-2">
						{mcq.choices.map((choice) => (
							<li key={choice.id} className="flex items-start justify-between gap-3">
								<span>
									{choice.label} {choice.body}
								</span>
								{choice.isCorrect ? <Badge>Correct</Badge> : null}
							</li>
						))}
					</ul>
				) : null}
				{mcq && !isAuthor ? (
					<McqAttemptForm
						key={mcq.id}
						mcq={mcq}
						userId={currentUserId}
						onClose={onClose}
					/>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

function McqAttemptForm({
	mcq,
	userId,
	onClose,
}: {
	mcq: Mcq;
	userId: string | null;
	onClose: () => void;
}) {
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	const selected = mcq.choices.find((choice) => choice.id === selectedId) ?? null;
	const canSubmit = Boolean(selected?.isCorrect) && !pending;

	function pick(choiceId: string) {
		const choice = mcq.choices.find((item) => item.id === choiceId);
		setSelectedId(choiceId);
		setError(choice && !choice.isCorrect ? "Incorrect answer" : null);
	}

	async function submit() {
		if (!userId || !selected?.isCorrect) {
			return;
		}

		setPending(true);
		try {
			const response = await fetch(`/api/mcqs/${mcq.id}/attempts`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ choiceId: selected.id, userId }),
			});
			if (response.status === 201) {
				onClose();
				return;
			}
			const payload = (await response.json()) as { error?: string };
			setError(payload.error ?? "Unable to record attempt");
		} catch {
			setError("Unable to record attempt");
		} finally {
			setPending(false);
		}
	}

	return (
		<div className="flex flex-col gap-3">
			<div role="radiogroup" aria-label="Answer" className="flex flex-col gap-2">
				{mcq.choices.map((choice) => (
					<label key={choice.id} className="flex items-start gap-2 font-normal">
						<input
							type="radio"
							name="attempt-choice"
							value={choice.id}
							checked={selectedId === choice.id}
							onChange={() => pick(choice.id)}
						/>
						{choice.label} {choice.body}
					</label>
				))}
			</div>
			{error ? <p role="alert">{error}</p> : null}
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button type="button" onClick={() => void submit()} disabled={!canSubmit}>
					Submit
				</Button>
			</DialogFooter>
		</div>
	);
}
