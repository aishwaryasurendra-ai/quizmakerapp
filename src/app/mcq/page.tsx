import { McqStub } from "@/components/auth/mcq-stub";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function McqPage() {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center p-8">
			<Card>
				<CardHeader>
					<CardTitle>Questions</CardTitle>
					<CardDescription>Multiple-choice authoring is coming next.</CardDescription>
				</CardHeader>
				<CardContent>
					<McqStub />
				</CardContent>
			</Card>
		</main>
	);
}
