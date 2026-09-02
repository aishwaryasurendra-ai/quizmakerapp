import { McqList } from "@/components/mcq/mcq-list";

export default function McqPage() {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col p-6 sm:p-8">
			<McqList />
		</main>
	);
}
