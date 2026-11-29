import {
	getDimensions,
	uid,
	type Aspect,
	type CarouselDoc,
	type Slide,
	type SlideElement
} from './document';
import type { GeneratedCopy, Outline, SlideCopy } from './schema';

export type LayoutId = 'cover' | 'statement' | 'list' | 'quote' | 'cta';

export interface StyleSet {
	id: string;
	name: string;
	description: string;
	palette: {
		bg: string;
		bgAlt: string;
		ink: string;
		accent: string;
		muted: string;
		card: string;
	};
	fonts: {
		display: string;
		body: string;
		mono: string;
	};
}

export const STYLE_SETS: StyleSet[] = [
	{
		id: 'editorial-dark',
		name: 'Editorial Dark',
		description: 'Kontras tinggi, tipografi tajam untuk konten edukasi & insight.',
		palette: {
			bg: '#09090b',
			bgAlt: '#18181b',
			ink: '#fafafa',
			accent: '#818cf8',
			muted: '#a1a1aa',
			card: '#18181b'
		},
		fonts: {
			display: 'Plus Jakarta Sans',
			body: 'Plus Jakarta Sans',
			mono: 'IBM Plex Mono'
		}
	},
	{
		id: 'clean-light',
		name: 'Clean Light',
		description: 'Minimalis terang dengan ruang napas lega untuk brand modern.',
		palette: {
			bg: '#fafafa',
			bgAlt: '#f4f4f5',
			ink: '#09090b',
			accent: '#4f46e5',
			muted: '#52525b',
			card: '#ffffff'
		},
		fonts: {
			display: 'Playfair Display',
			body: 'Plus Jakarta Sans',
			mono: 'IBM Plex Mono'
		}
	},
	{
		id: 'bold-indigo',
		name: 'Bold Indigo',
		description: 'Enerjik dan berani untuk hook kuat, studi kasus, dan CTA.',
		palette: {
			bg: '#1e1b4b',
			bgAlt: '#312e81',
			ink: '#ffffff',
			accent: '#fbbf24',
			muted: '#c7d2fe',
			card: '#2e2a6e'
		},
		fonts: {
			display: 'Plus Jakarta Sans',
			body: 'Plus Jakarta Sans',
			mono: 'IBM Plex Mono'
		}
	}
];

export function getStyleSet(id: string): StyleSet {
	return STYLE_SETS.find((s) => s.id === id) ?? STYLE_SETS[0];
}

export function materialiseSingleSlide(params: {
	copy: SlideCopy;
	order: number;
	total: number;
	aspect: Aspect;
	styleSetId: string;
	slideId?: string;
}): Slide {
	const { copy, order, total, aspect, styleSetId, slideId } = params;
	const style = getStyleSet(styleSetId);
	const { width, height } = getDimensions(aspect);
	const padX = 80;
	const contentW = width - padX * 2;
	const isSquare = aspect === '1:1';
	const elements: SlideElement[] = [];

	// Subtle top accent bar
	elements.push({
		id: uid('el'),
		type: 'shape',
		shape: 'rect',
		x: padX,
		y: 72,
		w: 72,
		h: 8,
		z: 1,
		fill: style.palette.accent,
		radius: 4
	});

	// Slide counter / label
	elements.push({
		id: uid('el'),
		type: 'text',
		role: 'label',
		x: padX,
		y: 100,
		w: contentW,
		h: 40,
		z: 2,
		text: copy.label?.trim() || `${String(order + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
		style: {
			fontFamily: style.fonts.mono,
			fontSize: 24,
			lineHeight: 1.2,
			fontWeight: 600,
			color: style.palette.accent,
			align: copy.layoutId === 'cta' ? 'center' : 'left',
			letterSpacing: 1.5
		}
	});

	if (copy.layoutId === 'cover') {
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'headline',
			x: padX,
			y: isSquare ? 240 : 320,
			w: contentW,
			h: isSquare ? 360 : 440,
			z: 3,
			text: copy.headline,
			style: {
				fontFamily: style.fonts.display,
				fontSize: isSquare ? 74 : 84,
				lineHeight: 1.12,
				fontWeight: 800,
				color: style.palette.ink,
				align: 'left'
			}
		});
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'body',
			x: padX,
			y: isSquare ? 640 : 810,
			w: contentW,
			h: 220,
			z: 4,
			text: copy.body,
			style: {
				fontFamily: style.fonts.body,
				fontSize: 34,
				lineHeight: 1.45,
				fontWeight: 400,
				color: style.palette.muted,
				align: 'left'
			}
		});
	} else if (copy.layoutId === 'cta') {
		elements.push({
			id: uid('el'),
			type: 'shape',
			shape: 'rect',
			x: padX,
			y: isSquare ? 220 : 280,
			w: contentW,
			h: isSquare ? 640 : 760,
			z: 2,
			fill: style.palette.card,
			radius: 32
		});
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'headline',
			x: padX + 56,
			y: isSquare ? 300 : 380,
			w: contentW - 112,
			h: 240,
			z: 3,
			text: copy.headline,
			style: {
				fontFamily: style.fonts.display,
				fontSize: isSquare ? 62 : 70,
				lineHeight: 1.15,
				fontWeight: 800,
				color: style.palette.ink,
				align: 'center'
			}
		});
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'cta',
			x: padX + 56,
			y: isSquare ? 580 : 680,
			w: contentW - 112,
			h: 220,
			z: 4,
			text: copy.body,
			style: {
				fontFamily: style.fonts.body,
				fontSize: 34,
				lineHeight: 1.45,
				fontWeight: 600,
				color: style.palette.accent,
				align: 'center'
			}
		});
	} else {
		// statement / list / quote
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'headline',
			x: padX,
			y: isSquare ? 200 : 250,
			w: contentW,
			h: isSquare ? 240 : 280,
			z: 3,
			text: copy.headline,
			style: {
				fontFamily: style.fonts.display,
				fontSize: isSquare ? 58 : 66,
				lineHeight: 1.18,
				fontWeight: 700,
				color: style.palette.ink,
				align: 'left'
			}
		});
		elements.push({
			id: uid('el'),
			type: 'text',
			role: 'body',
			x: padX,
			y: isSquare ? 470 : 570,
			w: contentW,
			h: isSquare ? 420 : 540,
			z: 4,
			text: copy.body,
			style: {
				fontFamily: style.fonts.body,
				fontSize: 34,
				lineHeight: 1.5,
				fontWeight: 400,
				color: style.palette.muted,
				align: 'left'
			}
		});
	}

	// Footer swipe hint
	elements.push({
		id: uid('el'),
		type: 'text',
		role: 'label',
		x: padX,
		y: height - 104,
		w: contentW,
		h: 40,
		z: 5,
		text: order === total - 1 ? 'Simpan & bagikan' : 'Geser →',
		style: {
			fontFamily: style.fonts.mono,
			fontSize: 22,
			lineHeight: 1.2,
			fontWeight: 500,
			color: style.palette.muted,
			align: 'right'
		}
	});

	return {
		id: slideId ?? uid('slide'),
		order,
		layoutId: copy.layoutId,
		background:
			copy.layoutId === 'cover'
				? { type: 'gradient', gradient: [style.palette.bg, style.palette.bgAlt] }
				: { type: 'solid', color: style.palette.bg },
		elements
	};
}

export function materialiseCarousel(params: {
	outline: Outline;
	copy: GeneratedCopy;
	aspect: Aspect;
	styleSetId: string;
}): CarouselDoc {
	const { outline, copy, aspect, styleSetId } = params;
	const slides = copy.slides.map((c, idx) =>
		materialiseSingleSlide({
			copy: c,
			order: idx,
			total: copy.slides.length,
			aspect,
			styleSetId
		})
	);

	return {
		schemaVersion: 1,
		id: uid('car'),
		title: outline.carouselTitle,
		aspect,
		styleSetId,
		brandKitId: null,
		slides,
		hook: outline.hook,
		angle: outline.angle,
		caption: copy.caption,
		hashtags: copy.hashtags,
		status: 'draft',
		updatedAt: new Date().toISOString(),
		revision: 1
	};
}

/**
 * Apply a new style set across all slides while preserving all text and positions (CG-DSN-02).
 */
export function applyStyleSet(doc: CarouselDoc, styleSetId: string): CarouselDoc {
	const style = getStyleSet(styleSetId);
	const nextSlides: Slide[] = doc.slides.map((slide) => ({
		...slide,
		background:
			slide.layoutId === 'cover'
				? { type: 'gradient', gradient: [style.palette.bg, style.palette.bgAlt] }
				: { type: 'solid', color: style.palette.bg },
		elements: slide.elements.map((el) => {
			if (el.type === 'text') {
				const fontFamily =
					el.role === 'headline'
						? style.fonts.display
						: el.role === 'label'
							? style.fonts.mono
							: style.fonts.body;
				const color =
					el.role === 'headline'
						? style.palette.ink
						: el.role === 'cta' || (el.role === 'label' && el.y < 200)
							? style.palette.accent
							: style.palette.muted;
				return {
					...el,
					style: {
						...el.style,
						fontFamily,
						color
					}
				};
			}
			if (el.type === 'shape') {
				return {
					...el,
					fill: el.h <= 16 ? style.palette.accent : style.palette.card
				};
			}
			return el;
		})
	}));

	return {
		...doc,
		styleSetId: style.id,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

/**
 * Switch layout variation for a single slide while keeping its text copy and leaving all other slides untouched (CG-DSN-06, HR-02).
 */
export function switchSlideLayout(doc: CarouselDoc, slideId: string, layoutId: LayoutId): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const current = doc.slides[idx];
	const headlineEl = current.elements.find((e) => e.type === 'text' && e.role === 'headline');
	const bodyEl = current.elements.find((e) => e.type === 'text' && (e.role === 'body' || e.role === 'cta'));
	const labelEl = current.elements.find((e) => e.type === 'text' && e.role === 'label' && e.y < 200);

	const rebuilt = materialiseSingleSlide({
		copy: {
			index: idx + 1,
			layoutId,
			label: labelEl?.type === 'text' ? labelEl.text : undefined,
			headline: headlineEl?.type === 'text' ? headlineEl.text : doc.title,
			body: bodyEl?.type === 'text' ? bodyEl.text : ''
		},
		order: idx,
		total: doc.slides.length,
		aspect: doc.aspect,
		styleSetId: doc.styleSetId,
		slideId: current.id
	});

	const nextSlides = [...doc.slides];
	nextSlides[idx] = rebuilt;

	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}
