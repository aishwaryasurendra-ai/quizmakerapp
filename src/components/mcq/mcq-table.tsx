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
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>Name</TableHead>
					<TableHead>Question</TableHead>
					<TableHead className="w-16">Actions</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{mcqs.map((mcq) => (
					<TableRow key={mcq.id}>
						<TableCell className="font-medium">{mcq.name}</TableCell>
						<TableCell className="max-w-md truncate" title={mcq.question}>
							{mcq.question}
						</TableCell>
						<TableCell>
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
	);
}
