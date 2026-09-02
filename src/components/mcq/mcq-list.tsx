"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import { BrandMark } from "@/components/brand-mark";
import { DeleteMcqDialog } from "@/components/mcq/delete-mcq-dialog";
import { McqPreviewDialog } from "@/components/mcq/mcq-preview-dialog";
import { McqTable } from "@/components/mcq/mcq-table";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUserId } from "@/lib/current-user";
import { cn } from "@/lib/utils";
import type { Mcq } from "@/lib/services/mcqs";

export function McqList() {
	const router = useRouter();
	const [mcqs, setMcqs] = useState<Mcq[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [preview, setPreview] = useState<Mcq | null>(null);
	const [pendingDelete, setPendingDelete] = useState<Mcq | null>(null);
	const [deleting, setDeleting] = useState(false);

	useEffect(() => {
		let cancelled = false;

		async function load() {
			try {
				const response = await fetch("/api/mcqs");
				if (!response.ok) {
					throw new Error("load failed");
				}
				const data = (await response.json()) as { mcqs: Mcq[] };
				if (!cancelled) {
					setMcqs(data.mcqs);
				}
			} catch {
				if (!cancelled) {
					setError("Unable to load questions");
				}
			}
		}

		void load();
		return () => {
			cancelled = true;
		};
	}, []);

	function openPreview(mcq: Mcq) {
		if (!getCurrentUserId()) {
			router.replace("/login");
			return;
		}
		setPreview(mcq);
	}

	async function confirmDelete() {
		if (!pendingDelete) {
			return;
		}

		setDeleting(true);
		try {
			const response = await fetch(`/api/mcqs/${pendingDelete.id}`, { method: "DELETE" });
			if (!response.ok) {
				setError("Unable to delete question");
				return;
			}
			setMcqs((current) => (current ?? []).filter((mcq) => mcq.id !== pendingDelete.id));
			setPendingDelete(null);
		} catch {
			setError("Unable to delete question");
		} finally {
			setDeleting(false);
		}
	}

	const empty = mcqs !== null && mcqs.length === 0 && !error;

	return (
		<div className="flex flex-col gap-6">
			<header className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex items-center gap-3">
					<BrandMark />
					<span className="bg-border hidden h-8 w-px sm:block" />
					<div>
						<h1 className="text-2xl font-semibold tracking-tight">Questions</h1>
						<p className="text-muted-foreground text-sm">Your shared multiple-choice bank</p>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<Link href="/mcq/new" className={cn(buttonVariants())}>
						Create
					</Link>
					<LogoutButton />
				</div>
			</header>

			{error ? (
				<p role="alert" className="text-destructive">
					{error}
				</p>
			) : null}

			{mcqs === null && !error ? (
				<p className="text-muted-foreground">Loading questions…</p>
			) : null}

			{empty ? (
				<div className="flex flex-col items-start gap-4 rounded-xl bg-card p-6 shadow-lg shadow-primary/10 ring-1 ring-primary/15">
					<p className="text-muted-foreground">
						No questions yet. Create the first one for the bank.
					</p>
					<Link href="/mcq/new" className={cn(buttonVariants())}>
						Create
					</Link>
				</div>
			) : null}

			{mcqs && mcqs.length > 0 ? (
				<McqTable
					mcqs={mcqs}
					onEdit={(mcq) => router.push(`/mcq/${mcq.id}/edit`)}
					onPreview={openPreview}
					onDelete={setPendingDelete}
				/>
			) : null}

			<McqPreviewDialog
				mcq={preview}
				currentUserId={getCurrentUserId()}
				onClose={() => setPreview(null)}
			/>
			<DeleteMcqDialog
				mcq={pendingDelete}
				busy={deleting}
				onCancel={() => setPendingDelete(null)}
				onConfirm={() => {
					void confirmDelete();
				}}
			/>
		</div>
	);
}
