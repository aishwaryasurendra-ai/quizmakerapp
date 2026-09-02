"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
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
	return (
		<Dialog open={mcq !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
				<DialogHeader className="pr-8">
					<DialogTitle>{mcq?.name}</DialogTitle>
					<DialogDescription className="text-pretty leading-relaxed">
						{mcq?.question}
					</DialogDescription>
				</DialogHeader>
				{mcq ? (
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

function ChoiceMark({ label }: { label: string }) {
	return (
		<span
			aria-hidden="true"
			className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary"
		>
			{label}
		</span>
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
	const [feedback, setFeedback] = useState<"incorrect" | "correct" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState(false);

	const selected = mcq.choices.find((choice) => choice.id === selectedId) ?? null;
	const canSubmit = Boolean(selected?.isCorrect) && !pending;

	function pick(choiceId: string) {
		const choice = mcq.choices.find((item) => item.id === choiceId);
		setSelectedId(choiceId);
		setError(null);
		if (!choice) {
			setFeedback(null);
			return;
		}
		setFeedback(choice.isCorrect ? "correct" : "incorrect");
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
			setFeedback(null);
			setError(payload.error ?? "Unable to record attempt");
		} catch {
			setFeedback(null);
			setError("Unable to record attempt");
		} finally {
			setPending(false);
		}
	}

	return (
		<>
			<div role="radiogroup" aria-label="Answer" className="flex flex-col gap-2">
				{mcq.choices.map((choice) => (
					<label
						key={choice.id}
						className={cn(
							"flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm transition-colors",
							"hover:bg-primary/5 has-[:checked]:border-primary has-[:checked]:bg-primary/10",
						)}
					>
						<input
							type="radio"
							name="attempt-choice"
							value={choice.id}
							checked={selectedId === choice.id}
							onChange={() => pick(choice.id)}
							aria-label={`${choice.label} ${choice.body}`}
							className="size-4 shrink-0 accent-primary"
						/>
						<ChoiceMark label={choice.label} />
						<span className="min-w-0 flex-1 leading-snug">{choice.body}</span>
					</label>
				))}
			</div>
			{feedback === "incorrect" ? (
				<p role="alert" className="text-sm text-destructive">
					Incorrect Answer
				</p>
			) : null}
			{feedback === "correct" ? (
				<p role="status" className="text-sm font-medium text-primary">
					Correct Answer
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			) : null}
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button type="button" onClick={() => void submit()} disabled={!canSubmit}>
					Submit
				</Button>
			</DialogFooter>
		</>
	);
}
