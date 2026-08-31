"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ChoiceInput, ChoiceLabel, Mcq } from "@/lib/services/mcqs";

const CHOICE_LABELS: ChoiceLabel[] = ["A", "B", "C", "D"];

export type McqFormFields = {
	name: string;
	question: string;
	choices: ChoiceInput[];
};

type McqFormProps = {
	title: string;
	initial?: Mcq | null;
	pending?: boolean;
	error?: string | null;
	onSubmit: (fields: McqFormFields) => void;
};

const REQUIRED_MESSAGE =
	"Name, question, four choices, and exactly one correct answer are required.";

export function McqForm({ title, initial, pending = false, error, onSubmit }: McqFormProps) {
	const [clientError, setClientError] = useState<string | null>(null);
	const shownError = clientError ?? error;

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setClientError(null);

		const form = new FormData(event.currentTarget);
		const name = String(form.get("name") ?? "").trim();
		const question = String(form.get("question") ?? "").trim();
		const correct = String(form.get("correct") ?? "") as ChoiceLabel | "";
		const choices: ChoiceInput[] = CHOICE_LABELS.map((label) => ({
			label,
			body: String(form.get(`choice-${label}`) ?? "").trim(),
			isCorrect: label === correct,
		}));

		if (
			!name ||
			!question ||
			choices.some((choice) => !choice.body) ||
			choices.filter((choice) => choice.isCorrect).length !== 1
		) {
			setClientError(REQUIRED_MESSAGE);
			return;
		}

		onSubmit({ name, question, choices });
	}

	const initialCorrect = initial?.choices.find((choice) => choice.isCorrect)?.label;

	return (
		<form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
			<h1 className="text-2xl font-semibold">{title}</h1>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor="name">Name</FieldLabel>
					<Input id="name" name="name" defaultValue={initial?.name ?? ""} />
				</Field>
				<Field>
					<FieldLabel htmlFor="question">Question</FieldLabel>
					<textarea
						id="question"
						name="question"
						rows={4}
						defaultValue={initial?.question ?? ""}
						className="min-h-24 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
					/>
				</Field>
				{CHOICE_LABELS.map((label) => (
					<Field key={label}>
						<FieldLabel htmlFor={`choice-${label}`}>Choice {label}</FieldLabel>
						<Input
							id={`choice-${label}`}
							name={`choice-${label}`}
							defaultValue={initial?.choices.find((choice) => choice.label === label)?.body ?? ""}
						/>
					</Field>
				))}
				<FieldSet>
					<FieldLegend>Correct answer</FieldLegend>
					<div role="radiogroup" aria-label="Correct answer" className="flex flex-wrap gap-4">
						{CHOICE_LABELS.map((label) => (
							<FieldLabel key={label} className="flex items-center gap-2 font-normal">
								<input
									type="radio"
									name="correct"
									value={label}
									defaultChecked={initialCorrect === label}
								/>
								{label}
							</FieldLabel>
						))}
					</div>
				</FieldSet>
			</FieldGroup>
			{shownError ? <FieldError>{shownError}</FieldError> : null}
			<div className="flex flex-wrap gap-2">
				<Button type="submit" disabled={pending}>
					Save
				</Button>
				<Link href="/mcq" className={cn(buttonVariants({ variant: "outline" }))}>
					Cancel
				</Link>
			</div>
		</form>
	);
}
