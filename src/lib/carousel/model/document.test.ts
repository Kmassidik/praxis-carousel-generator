import { describe, expect, it } from 'vitest';
import {
	changeAspect,
	deleteSlide,
	duplicateSlide,
	reorderSlide,
	replaceSlide,
	updateSlideElement
} from './document';
import { CarouselDocSchema } from './schema';
import { applyStyleSet, materialiseCarousel, materialiseSingleSlide } from './templates';

function sampleDoc() {
	return materialiseCarousel({
		outline: {
			carouselTitle: '5 Kesalahan Skincare Pagi',
			angle: 'Kebiasaan kecil yang bikin kulit kusam',
			hook: 'Skincare pagi kamu mungkin salah urutan',
			slides: [
				{ index: 1, role: 'cover', title: 'Cover', intent: 'Hook' },
				{ index: 2, role: 'statement', title: 'Kesalahan 1', intent: 'Detail 1' },
				{ index: 3, role: 'cta', title: 'Penutup', intent: 'CTA' }
			],
			cta: 'Simpan postingan ini untuk rutinitas besok pagi'
		},
		copy: {
			slides: [
				{ index: 1, layoutId: 'cover', headline: 'Skincare pagi kamu mungkin salah urutan', body: 'Geser untuk cek 5 hal yang sering terlewat.' },
				{ index: 2, layoutId: 'statement', headline: 'Skip sunscreen saat mendung', body: 'Sinar UV tetap menembus awan.' },
				{ index: 3, layoutId: 'cta', headline: 'Mau checklist lengkapnya?', body: 'Simpan & bagikan postingan ini.' }
			],
			caption: 'Cek urutan skincare pagimu.',
			hashtags: ['#skincare', '#tips']
		},
		aspect: '4:5',
		styleSetId: 'editorial-dark'
	});
}

describe('CarouselDoc invariants & slide isolation (HR-02, HR-03)', () => {
	it('produces a schema-valid CarouselDoc', () => {
		const doc = sampleDoc();
		expect(() => CarouselDocSchema.parse(doc)).not.toThrow();
		expect(doc.slides).toHaveLength(3);
	});

	it('editing one slide leaves all other slides byte-identical (HR-02)', () => {
		const doc = sampleDoc();
		const slide0Before = structuredClone(doc.slides[0]);
		const slide2Before = structuredClone(doc.slides[2]);
		const targetEl = doc.slides[1].elements.find((e) => e.type === 'text' && e.role === 'headline')!;

		const next = updateSlideElement(doc, doc.slides[1].id, targetEl.id, (el) =>
			el.type === 'text' ? { ...el, text: 'Headline baru' } : el
		);

		expect(next.slides[0]).toEqual(slide0Before);
		expect(next.slides[2]).toEqual(slide2Before);
		expect(next.slides[1].manuallyEdited).toBe(true);
		expect(next.revision).toBe(doc.revision + 1);
	});

	it('replacing one slide leaves manually edited slides intact (HR-03)', () => {
		const doc = sampleDoc();
		const targetEl = doc.slides[0].elements.find((e) => e.type === 'text')!;
		const edited = updateSlideElement(doc, doc.slides[0].id, targetEl.id, (el) =>
			el.type === 'text' ? { ...el, text: 'Manual edit' } : el
		);
		const slide0Snapshot = structuredClone(edited.slides[0]);

		const regenerated = materialiseSingleSlide({
			copy: { index: 2, layoutId: 'statement', headline: 'Regenerated', body: 'Fresh body' },
			order: 1,
			total: 3,
			aspect: edited.aspect,
			styleSetId: edited.styleSetId,
			slideId: edited.slides[1].id
		});
		const after = replaceSlide(edited, edited.slides[1].id, regenerated);

		expect(after.slides[0]).toEqual(slide0Snapshot);
		expect(after.slides[1].elements.some((e) => e.type === 'text' && e.text === 'Regenerated')).toBe(true);
	});

	it('supports duplicate, reorder, delete, aspect change, and style set switching', () => {
		const doc = sampleDoc();
		const duped = duplicateSlide(doc, doc.slides[1].id);
		expect(duped.slides).toHaveLength(4);

		const moved = reorderSlide(duped, duped.slides[2].id, 'up');
		expect(moved.slides[1].id).toBe(duped.slides[2].id);

		const deleted = deleteSlide(moved, moved.slides[3].id);
		expect(deleted.slides).toHaveLength(3);

		const square = changeAspect(deleted, '1:1');
		expect(square.aspect).toBe('1:1');

		const styled = applyStyleSet(square, 'clean-light');
		expect(styled.styleSetId).toBe('clean-light');
	});
});
