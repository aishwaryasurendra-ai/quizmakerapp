import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function HomeCta() {
	return (
		<div className="flex flex-col gap-3 sm:flex-row">
			<Link href="/register" className={cn(buttonVariants())}>
				Register
			</Link>
			<Link href="/login" className={cn(buttonVariants({ variant: "outline" }))}>
				Log in
			</Link>
		</div>
	);
}
