import { jsonrepair } from 'jsonrepair';
import {
	GeneratedCopySchema,
	OutlineSchema,
	SlideCopySchema,
	type GeneratedCopy,
	type Outline,
	type SetupInput,
	type SlideCopy
} from '../model/schema';
import { checkFactGrounding } from './guard';

export type GenerationSource = 'ai' | 'fallback';

const OBJECTIVE_CTA: Record<SetupInput['objective'], string> = {
	education: 'Simpan postingan ini supaya gampang dibuka lagi saat butuh.',
	awareness: 'Bagikan ke teman yang juga butuh insight ini.',
	engagement: 'Tulis pendapat atau pengalamanmu di kolom komentar.',
	leads: 'Kirim DM untuk info lengkap dan konsultasi.',
	sales: 'Cek tautan di bio untuk mulai sekarang.'
};

async function callOpenRouter(params: {
	apiKey: string;
	model: string;
	system: string;
	user: string;
}): Promise<string> {
	const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${params.apiKey}`,
			'Content-Type': 'application/json',
			'HTTP-Referer': 'https://itspraxis.com',
			'X-Title': 'Praxis Carousel Generator'
		},
		body: JSON.stringify({
			model: params.model,
			temperature: 0.3,
			max_tokens: 1800,
			messages: [
				{ role: 'system', content: params.system },
				{ role: 'user', content: params.user }
			]
		})
	});
	if (!res.ok) {
		throw new Error(`OpenRouter HTTP ${res.status}`);
	}
	const data = (await res.json()) as {
		choices?: { message?: { content?: string } }[];
	};
	const content = data.choices?.[0]?.message?.content?.trim();
	if (!content) throw new Error('Empty model response');
	return content;
}

function parseJsonSafe(raw: string): unknown {
	const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
	try {
		return JSON.parse(cleaned);
	} catch {
		return JSON.parse(jsonrepair(cleaned));
	}
}

export function buildFallbackOutline(input: SetupInput): Outline {
	const cleanTopic = input.topic.trim().split(/\n+/)[0].slice(0, 90);
	const count = input.slideCount;
	const slides: Outline['slides'] = [];

	for (let i = 1; i <= count; i++) {
		if (i === 1) {
			slides.push({
				index: 1,
				role: 'cover',
				title: cleanTopic,
				intent: 'Menarik perhatian dan menjanjikan nilai utama carousel'
			});
		} else if (i === count) {
			slides.push({
				index: count,
				role: 'cta',
				title: 'Langkah selanjutnya',
				intent: `Mendorong aksi sesuai objective (${input.objective})`
			});
		} else {
			slides.push({
				index: i,
				role: i % 2 === 0 ? 'statement' : 'list',
				title: `Poin ${i - 1}: ${cleanTopic}`,
				intent: `Menjelaskan aspek praktis ke-${i - 1} untuk ${input.audience}`
			});
		}
	}

	return {
		carouselTitle: cleanTopic,
		angle: `Panduan praktis tentang ${cleanTopic} untuk ${input.audience}`,
		hook: `${cleanTopic} — hal penting yang sering terlewat`,
		slides,
		cta: OBJECTIVE_CTA[input.objective]
	};
}

export function buildFallbackCopy(input: SetupInput, outline: Outline): GeneratedCopy {
	const sourceLines = input.topic
		.split(/\n+/)
		.map((l) => l.trim())
		.filter(Boolean);

	const slides: SlideCopy[] = outline.slides.map((s, idx) => {
		if (s.role === 'cover') {
			return {
				index: s.index,
				layoutId: 'cover',
				label: 'COVER',
				headline: outline.hook,
				body: outline.angle
			};
		}
		if (s.role === 'cta') {
			return {
				index: s.index,
				layoutId: 'cta',
				label: 'CTA',
				headline: s.title,
				body: outline.cta
			};
		}
		const snippet = sourceLines[idx] ?? s.intent;
		return {
			index: s.index,
			layoutId: s.role,
			label: `${String(s.index).padStart(2, '0')} / ${String(outline.slides.length).padStart(2, '0')}`,
			headline: s.title,
			body: snippet
		};
	});

	return {
		slides,
		caption: input.includeCaption
			? `${outline.carouselTitle}\n\n${outline.angle}\n\n${outline.cta}`
			: undefined,
		hashtags: input.includeCaption ? ['#carousel', '#konten', '#praxis'] : undefined
	};
}

export async function generateOutline(params: {
	input: SetupInput;
	apiKey?: string;
	model?: string;
}): Promise<{ outline: Outline; source: GenerationSource; warning?: string }> {
	const { input, apiKey, model = 'deepseek/deepseek-chat' } = params;
	if (!apiKey) {
		return {
			outline: buildFallbackOutline(input),
			source: 'fallback',
			warning: 'OPENROUTER_API_KEY belum diset — menggunakan kerangka deterministik.'
		};
	}

	const system = [
		'Kamu adalah penulis strategi konten carousel Instagram berbahasa Indonesia.',
		'ATURAN KERAS (HR-05): JANGAN PERNAH mengarang angka, statistik, persentase, tahun riset, atau sumber yang tidak ada di input user.',
		'Keluarkan HANYA JSON valid tanpa markdown fence dengan schema:',
		'{ "carouselTitle": string, "angle": string, "hook": string, "slides": [{ "index": number, "role": "cover"|"statement"|"list"|"quote"|"cta", "title": string, "intent": string }], "cta": string }'
	].join('\n');

	const user = JSON.stringify({
		mode: input.mode,
		topicOrMaterial: input.topic,
		objective: input.objective,
		audience: input.audience,
		slideCount: input.slideCount
	});

	try {
		const raw = await callOpenRouter({ apiKey, model, system, user });
		const parsed = OutlineSchema.parse(parseJsonSafe(raw));
		const textToCheck = [
			parsed.carouselTitle,
			parsed.angle,
			parsed.hook,
			parsed.cta,
			...parsed.slides.map((s) => `${s.title} ${s.intent}`)
		].join(' ');
		const fact = checkFactGrounding({
			sourceText: input.topic,
			generatedText: textToCheck,
			slideCount: input.slideCount
		});
		if (!fact.ok) {
			return {
				outline: buildFallbackOutline(input),
				source: 'fallback',
				warning: `Output AI ditolak fact-guard (angka tidak ada di sumber: ${fact.ungroundedNumbers.join(', ')}).`
			};
		}
		return { outline: parsed, source: 'ai' };
	} catch {
		return {
			outline: buildFallbackOutline(input),
			source: 'fallback',
			warning: 'Gagal menghubungi AI — menggunakan kerangka deterministik.'
		};
	}
}

export async function generateCopy(params: {
	input: SetupInput;
	outline: Outline;
	apiKey?: string;
	model?: string;
}): Promise<{ copy: GeneratedCopy; source: GenerationSource; warning?: string }> {
	const { input, outline, apiKey, model = 'deepseek/deepseek-chat' } = params;
	if (!apiKey) {
		return {
			copy: buildFallbackCopy(input, outline),
			source: 'fallback',
			warning: 'OPENROUTER_API_KEY belum diset — menggunakan copy deterministik.'
		};
	}

	const system = [
		'Kamu adalah copywriter carousel Instagram berbahasa Indonesia.',
		'ATURAN KERAS (HR-05): JANGAN PERNAH mengarang angka, statistik, persentase, atau sumber di luar input user.',
		'Headline maksimal 8 kata; body maksimal 30 kata per slide.',
		'Keluarkan HANYA JSON valid tanpa markdown fence:',
		'{ "slides": [{ "index": number, "layoutId": "cover"|"statement"|"list"|"quote"|"cta", "label"?: string, "headline": string, "body": string }], "caption"?: string, "hashtags"?: string[] }'
	].join('\n');

	const user = JSON.stringify({
		sourceMaterial: input.topic,
		objective: input.objective,
		audience: input.audience,
		includeCaption: input.includeCaption,
		outline
	});

	try {
		const raw = await callOpenRouter({ apiKey, model, system, user });
		const parsed = GeneratedCopySchema.parse(parseJsonSafe(raw));
		const textToCheck = parsed.slides.map((s) => `${s.headline} ${s.body}`).join(' ');
		const fact = checkFactGrounding({
			sourceText: input.topic,
			generatedText: textToCheck,
			slideCount: outline.slides.length
		});
		if (!fact.ok) {
			return {
				copy: buildFallbackCopy(input, outline),
				source: 'fallback',
				warning: `Copy AI ditolak fact-guard (angka tidak ada di sumber: ${fact.ungroundedNumbers.join(', ')}).`
			};
		}
		return { copy: parsed, source: 'ai' };
	} catch {
		return {
			copy: buildFallbackCopy(input, outline),
			source: 'fallback',
			warning: 'Gagal menghasilkan copy AI — menggunakan copy deterministik.'
		};
	}
}

export async function regenerateSingleSlideCopy(params: {
	sourceText: string;
	slideIndex: number;
	totalSlides: number;
	layoutId: SlideCopy['layoutId'];
	currentHeadline: string;
	currentBody: string;
	instruction?: string;
	apiKey?: string;
	model?: string;
}): Promise<{ slide: SlideCopy; source: GenerationSource }> {
	const {
		sourceText,
		slideIndex,
		totalSlides,
		layoutId,
		currentHeadline,
		currentBody,
		instruction,
		apiKey,
		model = 'deepseek/deepseek-chat'
	} = params;

	const fallback: SlideCopy = {
		index: slideIndex,
		layoutId,
		label: `${String(slideIndex).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`,
		headline: instruction ? `${currentHeadline} (${instruction.slice(0, 24)})` : `${currentHeadline} — versi ringkas`,
		body: currentBody
	};

	if (!apiKey) return { slide: fallback, source: 'fallback' };

	const system = [
		'Tulis ulang HANYA SATU slide carousel Instagram berbahasa Indonesia.',
		'ATURAN KERAS (HR-05): Jangan mengarang angka, statistik, atau sumber.',
		'Keluarkan HANYA JSON valid: { "index": number, "layoutId": "cover"|"statement"|"list"|"quote"|"cta", "headline": string, "body": string }'
	].join('\n');

	try {
		const raw = await callOpenRouter({
			apiKey,
			model,
			system,
			user: JSON.stringify({ slideIndex, layoutId, currentHeadline, currentBody, instruction, sourceText })
		});
		const parsed = SlideCopySchema.parse(parseJsonSafe(raw));
		const fact = checkFactGrounding({
			sourceText: `${sourceText} ${currentHeadline} ${currentBody}`,
			generatedText: `${parsed.headline} ${parsed.body}`,
			slideCount: totalSlides
		});
		if (!fact.ok) return { slide: fallback, source: 'fallback' };
		return { slide: parsed, source: 'ai' };
	} catch {
		return { slide: fallback, source: 'fallback' };
	}
}

/** Per-section regenerate (CG-GEN-11): hook, cta, or caption only. */
export async function regenerateSection(params: {
	section: 'hook' | 'cta' | 'caption';
	sourceText: string;
	currentValue: string;
	objective: SetupInput['objective'];
	apiKey?: string;
	model?: string;
}): Promise<{ value: string; source: GenerationSource }> {
	const { section, sourceText, currentValue, objective, apiKey, model = 'deepseek/deepseek-chat' } = params;
	const fallbackValue =
		section === 'cta'
			? OBJECTIVE_CTA[objective]
			: section === 'hook'
				? `${sourceText.split(/\n+/)[0].slice(0, 70)} — jangan sampai terlewat`
				: `${currentValue}\n\n#carousel #konten #praxis`;

	if (!apiKey) return { value: fallbackValue, source: 'fallback' };

	const system = [
		`Tulis ulang HANYA bagian "${section}" untuk carousel Instagram berbahasa Indonesia.`,
		'ATURAN KERAS (HR-05): Jangan mengarang angka, statistik, atau sumber.',
		'Keluarkan HANYA JSON valid: { "value": string }'
	].join('\n');

	try {
		const raw = await callOpenRouter({
			apiKey,
			model,
			system,
			user: JSON.stringify({ section, sourceText, currentValue, objective })
		});
		const parsed = parseJsonSafe(raw) as { value?: string };
		if (!parsed?.value || typeof parsed.value !== 'string') {
			return { value: fallbackValue, source: 'fallback' };
		}
		const fact = checkFactGrounding({
			sourceText: `${sourceText} ${currentValue}`,
			generatedText: parsed.value,
			slideCount: 15
		});
		if (!fact.ok) return { value: fallbackValue, source: 'fallback' };
		return { value: parsed.value, source: 'ai' };
	} catch {
		return { value: fallbackValue, source: 'fallback' };
	}
}
