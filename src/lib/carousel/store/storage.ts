import type { CarouselDoc } from '../model/document';
import { CarouselDocSchema } from '../model/schema';

const STORAGE_KEY = 'praxis_carousel_drafts_v1';

export function listDrafts(): CarouselDoc[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const valid: CarouselDoc[] = [];
		for (const item of parsed) {
			const res = CarouselDocSchema.safeParse(item);
			if (res.success) valid.push(res.data);
		}
		return valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	} catch {
		return [];
	}
}

export function loadDraft(id: string): CarouselDoc | null {
	return listDrafts().find((d) => d.id === id) ?? null;
}

export function saveDraft(doc: CarouselDoc): void {
	if (typeof localStorage === 'undefined') return;
	const existing = listDrafts().filter((d) => d.id !== doc.id);
	const next = [doc, ...existing].slice(0, 50);
	localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function deleteDraft(id: string): void {
	if (typeof localStorage === 'undefined') return;
	const next = listDrafts().filter((d) => d.id !== id);
	localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}
