import Link from "next/link";

import { LoginForm } from "@/components/auth/login-form";
import { BrandMark } from "@/components/brand-mark";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";

export default function LoginPage() {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center p-8">
			<BrandMark showTagline className="mb-6" />
			<Card className="shadow-lg shadow-primary/10 ring-primary/15">
				<CardHeader>
					<CardTitle className="text-xl font-semibold tracking-tight">Log in</CardTitle>
					<CardDescription>Use your username or email and password.</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
					<LoginForm />
					<p className="text-muted-foreground text-sm">
						Need an account?{" "}
						<Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
							Register
						</Link>
					</p>
				</CardContent>
			</Card>
		</main>
	);
}
