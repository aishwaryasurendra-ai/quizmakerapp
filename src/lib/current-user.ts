const STORAGE_KEY = "quizmaker.currentUserId";

function storage(): Storage | null {
	if (typeof window === "undefined") {
		return null;
	}
	return window.localStorage;
}

export function getCurrentUserId(): string | null {
	const value = storage()?.getItem(STORAGE_KEY);
	return value && value.trim().length > 0 ? value : null;
}

export function setCurrentUserId(id: string): void {
	storage()?.setItem(STORAGE_KEY, id);
}

export function clearCurrentUserId(): void {
	storage()?.removeItem(STORAGE_KEY);
}
