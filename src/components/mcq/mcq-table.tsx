"use client";

import { McqRowActions } from "@/components/mcq/mcq-row-actions";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { Mcq } from "@/lib/services/mcqs";

type McqTableProps = {
	mcqs: Mcq[];
	onEdit: (mcq: Mcq) => void;
	onPreview: (mcq: Mcq) => void;
	onDelete: (mcq: Mcq) => void;
};

export function McqTable({ mcqs, onEdit, onPreview, onDelete }: McqTableProps) {
	return (
		<div className="overflow-hidden rounded-xl bg-card shadow-lg shadow-primary/10 ring-1 ring-primary/15">
			<Table>
				<TableHeader>
					<TableRow className="border-primary/10 bg-primary/5 hover:bg-primary/5">
						<TableHead className="px-4">Name</TableHead>
						<TableHead className="px-4">Question</TableHead>
						<TableHead className="w-16 px-4 text-right">Actions</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{mcqs.map((mcq) => (
						<TableRow key={mcq.id}>
							<TableCell className="max-w-48 px-4 font-medium whitespace-normal">
								{mcq.name}
							</TableCell>
							<TableCell
								className="max-w-xl px-4 whitespace-normal text-muted-foreground"
								title={mcq.question}
							>
								<span className="line-clamp-2">{mcq.question}</span>
							</TableCell>
							<TableCell className="px-4 text-right">
								<McqRowActions
									mcq={mcq}
									onEdit={onEdit}
									onPreview={onPreview}
									onDelete={onDelete}
								/>
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	);
}
