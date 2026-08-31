import { LogoutButton } from "@/components/auth/logout-button";

export function McqStub() {
	return (
		<div className="flex flex-col gap-4">
			<p className="text-muted-foreground">
				Question authoring is not built yet. This page is a placeholder for the next
				sprint.
			</p>
			<LogoutButton />
		</div>
	);
}
