"use client";

import { Badge } from "@/components/ui/badge";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { Mcq } from "@/lib/services/mcqs";

type McqPreviewDialogProps = {
	mcq: Mcq | null;
	onClose: () => void;
};

export function McqPreviewDialog({ mcq, onClose }: McqPreviewDialogProps) {
	return (
		<Dialog open={mcq !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
				<DialogHeader>
					<DialogTitle>{mcq?.name}</DialogTitle>
					<DialogDescription>{mcq?.question}</DialogDescription>
				</DialogHeader>
				{mcq ? (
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
			</DialogContent>
		</Dialog>
	);
}
