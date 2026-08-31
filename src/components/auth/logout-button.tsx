"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { clearCurrentUserId } from "@/lib/current-user";

export function LogoutButton() {
	const router = useRouter();

	async function onClick() {
		clearCurrentUserId();
		await fetch("/api/logout", { method: "POST" });
		router.push("/login");
	}

	return (
		<Button type="button" variant="outline" onClick={onClick}>
			Log out
		</Button>
	);
}
