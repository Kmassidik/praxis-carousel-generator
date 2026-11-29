import { uid } from './document';

export interface ContentPillar {
	id: string;
	name: string;
	status: 'active' | 'archived';
}

export interface CalendarEntry {
	id: string;
	carouselId: string;
	carouselTitle: string;
	scheduledFor: string; // ISO date
	scheduledRevision: number;
}

export interface PerformanceLog {
	id: string;
	carouselId: string;
	carouselTitle: string;
	publishedAt: string;
	reach: number;
	likes: number;
	comments: number;
	saves: number;
	shares: number;
}

export interface PerformanceRecommendation {
	sourceCarouselId: string;
	sourceTitle: string;
	engagementRatePct: number;
	suggestion: string;
	sampleWarning: string | null;
}

const PILLARS_KEY = 'praxis_carousel_pillars_v1';
const CALENDAR_KEY = 'praxis_carousel_calendar_v1';
const PERF_KEY = 'praxis_carousel_performance_v1';

export const DEFAULT_PILLARS: ContentPillar[] = [
	{ id: 'pil_edu', name: 'Edukasi & Tutorial', status: 'active' },
	{ id: 'pil_case', name: 'Studi Kasus & Bukti', status: 'active' },
	{ id: 'pil_myth', name: 'Mitos vs Fakta', status: 'active' }
];

export function activePillarsOnly(pillars: ContentPillar[]): ContentPillar[] {
	return pillars.filter((p) => p.status === 'active');
}

export function loadPillars(): ContentPillar[] {
	if (typeof localStorage === 'undefined') return DEFAULT_PILLARS;
	try {
		const raw = localStorage.getItem(PILLARS_KEY);
		if (!raw) return DEFAULT_PILLARS;
		return JSON.parse(raw) as ContentPillar[];
	} catch {
		return DEFAULT_PILLARS;
	}
}

export function savePillars(pillars: ContentPillar[]): void {
	if (typeof localStorage === 'undefined') return;
	localStorage.setItem(PILLARS_KEY, JSON.stringify(pillars));
}

export function scheduleCarousel(params: {
	existing: CalendarEntry[];
	carouselId: string;
	carouselTitle: string;
	scheduledFor: string;
	scheduledRevision: number;
	now?: Date;
}): { ok: true; entries: CalendarEntry[] } | { ok: false; error: string } {
	const target = new Date(params.scheduledFor);
	const now = params.now ?? new Date();
	if (Number.isNaN(target.getTime())) {
		return { ok: false, error: 'Tanggal jadwal tidak valid.' };
	}
	if (target.getTime() < now.getTime()) {
		return { ok: false, error: 'Tanggal jadwal tidak boleh di masa lalu (CG-INT-02).' };
	}
	const entry: CalendarEntry = {
		id: uid('cal'),
		carouselId: params.carouselId,
		carouselTitle: params.carouselTitle,
		scheduledFor: target.toISOString(),
		scheduledRevision: params.scheduledRevision
	};
	return { ok: true, entries: [entry, ...params.existing] };
}

export function loadCalendar(): CalendarEntry[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(CALENDAR_KEY);
		return raw ? (JSON.parse(raw) as CalendarEntry[]) : [];
	} catch {
		return [];
	}
}

export function saveCalendar(entries: CalendarEntry[]): void {
	if (typeof localStorage === 'undefined') return;
	localStorage.setItem(CALENDAR_KEY, JSON.stringify(entries));
}

export function loadPerformanceLogs(): PerformanceLog[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(PERF_KEY);
		return raw ? (JSON.parse(raw) as PerformanceLog[]) : [];
	} catch {
		return [];
	}
}

export function savePerformanceLogs(logs: PerformanceLog[]): void {
	if (typeof localStorage === 'undefined') return;
	localStorage.setItem(PERF_KEY, JSON.stringify(logs));
}

/**
 * Data-grounded recommendations (CG-GEN-13, HR-05):
 * Returns empty list when no performance logs exist; never invents metrics.
 */
export function buildPerformanceRecommendations(logs: PerformanceLog[]): PerformanceRecommendation[] {
	const valid = logs.filter((l) => l.reach > 0);
	if (valid.length === 0) return [];

	const sampleWarning =
		valid.length < 3
			? `Sampel kecil (${valid.length} carousel) — gunakan sebagai indikasi awal.`
			: null;

	return [...valid]
		.map((l) => {
			const eng = l.likes + l.comments + l.saves + l.shares;
			const er = Number(((eng / l.reach) * 100).toFixed(2));
			return {
				sourceCarouselId: l.carouselId,
				sourceTitle: l.carouselTitle,
				engagementRatePct: er,
				suggestion: `Buat seri lanjutan atau sudut baru dari "${l.carouselTitle}" (ER ${er}%, ${l.saves} saves).`,
				sampleWarning
			};
		})
		.sort((a, b) => b.engagementRatePct - a.engagementRatePct)
		.slice(0, 3);
}
