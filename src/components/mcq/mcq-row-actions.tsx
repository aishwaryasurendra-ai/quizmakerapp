"use client";

import { MoreVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Mcq } from "@/lib/services/mcqs";

type McqRowActionsProps = {
	mcq: Mcq;
	onEdit: (mcq: Mcq) => void;
	onPreview: (mcq: Mcq) => void;
	onDelete: (mcq: Mcq) => void;
};

export function McqRowActions({ mcq, onEdit, onPreview, onDelete }: McqRowActionsProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={`Actions for ${mcq.name}`}
				render={<Button variant="ghost" size="icon" />}
			>
				<MoreVertical />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem onClick={() => onEdit(mcq)}>Edit</DropdownMenuItem>
				<DropdownMenuItem onClick={() => onPreview(mcq)}>Preview</DropdownMenuItem>
				<DropdownMenuItem variant="destructive" onClick={() => onDelete(mcq)}>
					Delete
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
