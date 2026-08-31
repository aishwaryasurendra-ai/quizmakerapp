"use client";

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

type DeleteMcqDialogProps = {
	mcq: Mcq | null;
	busy?: boolean;
	onCancel: () => void;
	onConfirm: () => void;
};

export function DeleteMcqDialog({ mcq, busy = false, onCancel, onConfirm }: DeleteMcqDialogProps) {
	return (
		<Dialog open={mcq !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
			<DialogContent showCloseButton={!busy}>
				<DialogHeader>
					<DialogTitle>Delete question</DialogTitle>
					<DialogDescription>
						Delete “{mcq?.name}”? Its four choices will be removed with it. This cannot be
						undone.
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
						Cancel
					</Button>
					<Button type="button" variant="destructive" onClick={onConfirm} disabled={busy}>
						Delete
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
