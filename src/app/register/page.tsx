import Link from "next/link";

import { RegisterForm } from "@/components/auth/register-form";
import { BrandMark } from "@/components/brand-mark";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";

export default function RegisterPage() {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center p-8">
			<BrandMark showTagline className="mb-6" />
			<Card className="shadow-lg shadow-primary/10 ring-primary/15">
				<CardHeader>
					<CardTitle className="text-xl font-semibold tracking-tight">Register</CardTitle>
					<CardDescription>Create a teacher account. Username may be your email.</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
					<RegisterForm />
					<p className="text-muted-foreground text-sm">
						Already have an account?{" "}
						<Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
							Log in
						</Link>
					</p>
				</CardContent>
			</Card>
		</main>
	);
}
