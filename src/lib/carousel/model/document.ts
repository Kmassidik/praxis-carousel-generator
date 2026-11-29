export type Aspect = '4:5' | '1:1';

export const ASPECT_DIMENSIONS: Record<Aspect, { width: number; height: number; label: string }> = {
	'4:5': { width: 1080, height: 1350, label: 'Instagram Portrait (1080×1350)' },
	'1:1': { width: 1080, height: 1080, label: 'Instagram Square (1080×1080)' }
};

export interface ElementBase {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	rotation?: number;
	z: number;
	locked?: boolean;
	opacity?: number;
}

export interface TextStyle {
	fontFamily: string;
	fontSize: number;
	lineHeight: number;
	fontWeight: 400 | 500 | 600 | 700 | 800;
	color: string;
	align: 'left' | 'center' | 'right';
	letterSpacing?: number;
}

export interface TextElement extends ElementBase {
	type: 'text';
	role: 'headline' | 'body' | 'label' | 'cta';
	text: string;
	style: TextStyle;
}

export interface ImageElement extends ElementBase {
	type: 'image';
	assetUrl: string;
	fit: 'cover' | 'contain';
	alt?: string;
	radius?: number;
}

export interface ShapeElement extends ElementBase {
	type: 'shape';
	shape: 'rect' | 'ellipse' | 'line';
	fill?: string;
	stroke?: { color: string; width: number };
	radius?: number;
}

export type SlideElement = TextElement | ImageElement | ShapeElement;

export interface SlideBackground {
	type: 'solid' | 'gradient' | 'image';
	color?: string;
	gradient?: [string, string];
	assetUrl?: string;
}

export interface Slide {
	id: string;
	order: number;
	layoutId: string;
	background: SlideBackground;
	elements: SlideElement[];
	notes?: string;
	manuallyEdited?: boolean;
}

export interface CarouselDoc {
	schemaVersion: 1;
	id: string;
	title: string;
	aspect: Aspect;
	styleSetId: string;
	brandKitId: string | null;
	slides: Slide[];
	hook?: string;
	angle?: string;
	caption?: string;
	hashtags?: string[];
	status: 'draft' | 'ready';
	updatedAt: string;
	revision: number;
}

export function uid(prefix = 'id'): string {
	const rand = Math.random().toString(36).slice(2, 9);
	return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function getDimensions(aspect: Aspect): { width: number; height: number } {
	const d = ASPECT_DIMENSIONS[aspect];
	return { width: d.width, height: d.height };
}

/**
 * Immutable slide-isolated element update (HR-02).
 * Only the targeted slide and element are cloned; all other slides keep their exact references and values.
 */
export function updateSlideElement(
	doc: CarouselDoc,
	slideId: string,
	elementId: string,
	updater: (el: SlideElement) => SlideElement
): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const targetSlide = doc.slides[idx];
	const elIdx = targetSlide.elements.findIndex((e) => e.id === elementId);
	if (elIdx === -1) return doc;

	const nextElements = [...targetSlide.elements];
	nextElements[elIdx] = updater(structuredClone(targetSlide.elements[elIdx]));

	const nextSlides = [...doc.slides];
	nextSlides[idx] = {
		...targetSlide,
		elements: nextElements,
		manuallyEdited: true
	};

	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function updateSlideBackground(
	doc: CarouselDoc,
	slideId: string,
	background: SlideBackground
): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const nextSlides = [...doc.slides];
	nextSlides[idx] = {
		...doc.slides[idx],
		background: structuredClone(background),
		manuallyEdited: true
	};
	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

/**
 * Replace a single slide (e.g. after AI regeneration) without touching any other slide (HR-03).
 */
export function replaceSlide(doc: CarouselDoc, slideId: string, nextSlide: Slide): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const nextSlides = [...doc.slides];
	nextSlides[idx] = { ...structuredClone(nextSlide), order: idx };
	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function addSlideElement(
	doc: CarouselDoc,
	slideId: string,
	element: SlideElement
): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const target = doc.slides[idx];
	const maxZ = target.elements.reduce((m, e) => Math.max(m, e.z), 0);
	const nextSlides = [...doc.slides];
	nextSlides[idx] = {
		...target,
		elements: [...target.elements, { ...structuredClone(element), z: maxZ + 1 }],
		manuallyEdited: true
	};
	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function removeSlideElement(
	doc: CarouselDoc,
	slideId: string,
	elementId: string
): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const target = doc.slides[idx];
	const nextSlides = [...doc.slides];
	nextSlides[idx] = {
		...target,
		elements: target.elements.filter((e) => e.id !== elementId),
		manuallyEdited: true
	};
	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function duplicateSlide(doc: CarouselDoc, slideId: string): CarouselDoc {
	if (doc.slides.length >= 20) return doc;
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const copy = structuredClone(doc.slides[idx]);
	copy.id = uid('slide');
	copy.elements = copy.elements.map((el) => ({ ...el, id: uid('el') }));
	const nextSlides = [...doc.slides];
	nextSlides.splice(idx + 1, 0, copy);
	return {
		...doc,
		slides: nextSlides.map((s, i) => ({ ...s, order: i })),
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function deleteSlide(doc: CarouselDoc, slideId: string): CarouselDoc {
	if (doc.slides.length <= 1) return doc;
	const nextSlides = doc.slides
		.filter((s) => s.id !== slideId)
		.map((s, i) => ({ ...s, order: i }));
	return {
		...doc,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function reorderSlide(doc: CarouselDoc, slideId: string, direction: 'up' | 'down'): CarouselDoc {
	const idx = doc.slides.findIndex((s) => s.id === slideId);
	if (idx === -1) return doc;
	const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
	if (targetIdx < 0 || targetIdx >= doc.slides.length) return doc;
	const nextSlides = [...doc.slides];
	const [moved] = nextSlides.splice(idx, 1);
	nextSlides.splice(targetIdx, 0, moved);
	return {
		...doc,
		slides: nextSlides.map((s, i) => ({ ...s, order: i })),
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function changeAspect(doc: CarouselDoc, aspect: Aspect): CarouselDoc {
	if (doc.aspect === aspect) return doc;
	const prev = getDimensions(doc.aspect);
	const next = getDimensions(aspect);
	const scaleY = next.height / prev.height;

	const nextSlides = doc.slides.map((s) => ({
		...s,
		elements: s.elements.map((el) => ({
			...el,
			y: Math.round(el.y * scaleY),
			h: Math.max(24, Math.round(el.h * scaleY))
		}))
	}));

	return {
		...doc,
		aspect,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}
