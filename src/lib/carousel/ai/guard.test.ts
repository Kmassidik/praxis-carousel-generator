import { describe, expect, it } from 'vitest';
import { checkFactGrounding } from './guard';
import { buildFallbackCopy, buildFallbackOutline } from './pipeline';

describe('AI Fact Guard (HR-05 / CG-GEN-12)', () => {
	it('rejects invented percentages and statistics not in source', () => {
		const res = checkFactGrounding({
			sourceText: 'Tips skincare pagi agar kulit tidak kusam',
			generatedText: 'Menurut riset 2024, 87% orang lupa memakai sunscreen setiap pagi.',
			slideCount: 7
		});
		expect(res.ok).toBe(false);
		expect(res.ungroundedNumbers).toContain(87);
		expect(res.ungroundedNumbers).toContain(2024);
	});

	it('allows numbers explicitly present in source input', () => {
		const res = checkFactGrounding({
			sourceText: 'Gunakan SPF 50 minimal 15 menit sebelum keluar rumah.',
			generatedText: 'Pakai SPF 50 sekitar 15 menit sebelum beraktivitas.',
			slideCount: 5
		});
		expect(res.ok).toBe(true);
		expect(res.ungroundedNumbers).toEqual([]);
	});

	it('allows slide index numbers 1..slideCount when not percentages', () => {
		const res = checkFactGrounding({
			sourceText: 'Cara menulis hook yang kuat',
			generatedText: 'Slide 3 dari 5: fokus pada satu ide utama.',
			slideCount: 5
		});
		expect(res.ok).toBe(true);
	});

	it('fallback outline & copy never invent ungrounded numbers', () => {
		const input = {
			mode: 'topic' as const,
			topic: 'Kesalahan umum saat membuat konten Instagram',
			objective: 'education' as const,
			audience: 'Creator pemula',
			slideCount: 5,
			aspect: '4:5' as const,
			styleSetId: 'editorial-dark',
			includeCaption: true
		};
		const outline = buildFallbackOutline(input);
		const copy = buildFallbackCopy(input, outline);
		const allText = copy.slides.map((s) => `${s.headline} ${s.body}`).join(' ');
		const fact = checkFactGrounding({
			sourceText: input.topic,
			generatedText: allText,
			slideCount: input.slideCount
		});
		expect(fact.ok).toBe(true);
		expect(copy.slides).toHaveLength(5);
	});
});
