import { describe, expect, it } from 'vitest';
import {
	activePillarsOnly,
	buildPerformanceRecommendations,
	scheduleCarousel
} from './praxis';

describe('Phase 3 Praxis Intelligence (CG-GEN-05, CG-GEN-13, CG-INT-02/03)', () => {
	it('filters out archived content pillars (CG-GEN-05)', () => {
		const active = activePillarsOnly([
			{ id: '1', name: 'Edukasi', status: 'active' },
			{ id: '2', name: 'Lama', status: 'archived' }
		]);
		expect(active).toHaveLength(1);
		expect(active[0].name).toBe('Edukasi');
	});

	it('rejects scheduling in the past and accepts future dates (CG-INT-02)', () => {
		const now = new Date('2026-11-29T00:00:00Z');
		const past = scheduleCarousel({
			existing: [],
			carouselId: 'car_1',
			carouselTitle: 'Test',
			scheduledFor: '2026-11-28T00:00:00Z',
			scheduledRevision: 1,
			now
		});
		expect(past.ok).toBe(false);

		const future = scheduleCarousel({
			existing: [],
			carouselId: 'car_1',
			carouselTitle: 'Test',
			scheduledFor: '2026-12-05T10:00:00Z',
			scheduledRevision: 2,
			now
		});
		expect(future.ok).toBe(true);
	});

	it('returns empty recommendations when no performance data exists and flags small samples (CG-GEN-13)', () => {
		expect(buildPerformanceRecommendations([])).toEqual([]);

		const recs = buildPerformanceRecommendations([
			{
				id: 'p1',
				carouselId: 'car_1',
				carouselTitle: '5 Kesalahan Skincare',
				publishedAt: '2026-11-25T00:00:00Z',
				reach: 1000,
				likes: 50,
				comments: 10,
				saves: 30,
				shares: 10
			}
		]);
		expect(recs).toHaveLength(1);
		expect(recs[0].sourceCarouselId).toBe('car_1');
		expect(recs[0].engagementRatePct).toBe(10);
		expect(recs[0].sampleWarning).toContain('Sampel kecil');
	});
});
