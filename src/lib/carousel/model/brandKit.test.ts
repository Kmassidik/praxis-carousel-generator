import { describe, expect, it } from 'vitest';
import {
	DEFAULT_BRAND_KIT,
	applyBrandKit,
	auditBrandContrast,
	contrastRatio
} from './brandKit';
import { materialiseCarousel, switchSlideLayout } from './templates';

function makeDoc() {
	return materialiseCarousel({
		outline: {
			carouselTitle: 'Test Brand Kit',
			angle: 'Angle',
			hook: 'Hook utama',
			slides: [
				{ index: 1, role: 'cover', title: 'Cover', intent: 'Hook' },
				{ index: 2, role: 'statement', title: 'Poin 1', intent: 'Isi 1' }
			],
			cta: 'Simpan'
		},
		copy: {
			slides: [
				{ index: 1, layoutId: 'cover', headline: 'Hook utama', body: 'Subjudul' },
				{ index: 2, layoutId: 'statement', headline: 'Poin 1', body: 'Detail poin 1' }
			]
		},
		aspect: '4:5',
		styleSetId: 'editorial-dark'
	});
}

describe('Brand Kit & WCAG contrast (CG-BRK-01..05)', () => {
	it('computes accurate WCAG contrast ratios and flags low contrast', () => {
		expect(contrastRatio('#ffffff', '#000000')).toBe(21);
		const bad = auditBrandContrast({
			...DEFAULT_BRAND_KIT,
			backgroundColor: '#ffffff',
			textColor: '#e4e4e7'
		});
		expect(bad.textPassAA).toBe(false);
		expect(bad.warning).toBeTruthy();
	});

	it('applies Brand Kit colors, fonts, and logo, and cleanly reverts when toggled off', () => {
		const doc = makeDoc();
		const withKit = applyBrandKit(doc, {
			...DEFAULT_BRAND_KIT,
			logoDataUrl: 'data:image/png;base64,iVBORw0KGgo='
		});
		expect(withKit.brandKitId).toBe(DEFAULT_BRAND_KIT.id);
		expect(withKit.slides[0].elements.some((e) => e.type === 'image' && e.alt === '__brand_logo__')).toBe(true);

		const withoutKit = applyBrandKit(withKit, null);
		expect(withoutKit.brandKitId).toBeNull();
		expect(withoutKit.slides[0].elements.some((e) => e.type === 'image' && e.alt === '__brand_logo__')).toBe(false);
	});

	it('switches layout variation for a single slide without touching other slides (CG-DSN-06)', () => {
		const doc = makeDoc();
		const slide0Before = structuredClone(doc.slides[0]);
		const switched = switchSlideLayout(doc, doc.slides[1].id, 'quote');
		expect(switched.slides[0]).toEqual(slide0Before);
		expect(switched.slides[1].layoutId).toBe('quote');
	});
});
