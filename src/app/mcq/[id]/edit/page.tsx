import { McqEditPage } from "@/components/mcq/mcq-edit-page";

export default async function EditMcqPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;

	return (
		<main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center p-6 sm:p-8">
			<McqEditPage id={id} />
		</main>
	);
}
