import { McqList } from "@/components/mcq/mcq-list";

export default function McqPage() {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col p-8">
			<McqList />
		</main>
	);
}
