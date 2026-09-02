import { cn } from "@/lib/utils";

type BrandMarkProps = {
	className?: string;
	showTagline?: boolean;
};

export function BrandMark({ className, showTagline = false }: BrandMarkProps) {
	return (
		<div className={cn("flex items-center gap-2.5", className)}>
			<span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-semibold tracking-tight text-primary-foreground shadow-sm shadow-primary/30">
				Q
			</span>
			<div className="leading-tight">
				<p className="text-sm font-semibold tracking-tight">Quiz Maker</p>
				{showTagline ? (
					<p className="text-muted-foreground text-xs">Question bank for teachers</p>
				) : null}
			</div>
		</div>
	);
}
