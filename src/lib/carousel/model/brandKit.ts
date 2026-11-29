import { uid, type CarouselDoc, type Slide } from './document';
import { applyStyleSet } from './templates';

export interface BrandKit {
	id: string;
	name: string;
	primaryColor: string;
	secondaryColor: string;
	accentColor: string;
	backgroundColor: string;
	textColor: string;
	displayFont: string;
	bodyFont: string;
	logoDataUrl?: string;
	guidelines?: string;
}

const BRAND_KIT_KEY = 'praxis_carousel_brand_kits_v1';

export const DEFAULT_BRAND_KIT: BrandKit = {
	id: 'bk_default',
	name: 'Praxis Default Brand',
	primaryColor: '#4f46e5',
	secondaryColor: '#1e1b4b',
	accentColor: '#fbbf24',
	backgroundColor: '#0f172a',
	textColor: '#f8fafc',
	displayFont: 'Plus Jakarta Sans',
	bodyFont: 'Plus Jakarta Sans',
	guidelines: 'Gunakan nada lugas, hindari klaim tanpa data.'
};

function hexToRgb(hex: string): [number, number, number] {
	const clean = hex.replace('#', '').trim();
	const full =
		clean.length === 3
			? clean
					.split('')
					.map((c) => c + c)
					.join('')
			: clean.padEnd(6, '0').slice(0, 6);
	const num = parseInt(full, 16);
	return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
	const [r, g, b] = hexToRgb(hex).map((v) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two hex colors (1..21). */
export function contrastRatio(hexA: string, hexB: string): number {
	const l1 = relativeLuminance(hexA);
	const l2 = relativeLuminance(hexB);
	const lighter = Math.max(l1, l2);
	const darker = Math.min(l1, l2);
	return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export interface ContrastAudit {
	textOnBg: number;
	accentOnBg: number;
	textPassAA: boolean;
	accentPassAA: boolean;
	warning: string | null;
}

export function auditBrandContrast(kit: BrandKit): ContrastAudit {
	const textOnBg = contrastRatio(kit.textColor, kit.backgroundColor);
	const accentOnBg = contrastRatio(kit.accentColor, kit.backgroundColor);
	const textPassAA = textOnBg >= 4.5;
	const accentPassAA = accentOnBg >= 3.0;
	let warning: string | null = null;
	if (!textPassAA) {
		warning = `Kontras teks (${textOnBg}:1) di bawah WCAG AA (4.5:1). Pertimbangkan warna teks lebih terang/gelap.`;
	} else if (!accentPassAA) {
		warning = `Kontras warna aksen (${accentOnBg}:1) rendah terhadap background.`;
	}
	return { textOnBg, accentOnBg, textPassAA, accentPassAA, warning };
}

/** Apply Brand Kit colors, typography, and optional logo to every slide (CG-BRK-01..05). */
export function applyBrandKit(doc: CarouselDoc, kit: BrandKit | null): CarouselDoc {
	if (!kit) {
		const reverted = applyStyleSet(doc, doc.styleSetId);
		return {
			...reverted,
			brandKitId: null,
			slides: reverted.slides.map((s) => ({
				...s,
				elements: s.elements.filter((e) => !(e.type === 'image' && e.alt === '__brand_logo__'))
			}))
		};
	}

	const nextSlides: Slide[] = doc.slides.map((slide) => {
		const withoutOldLogo = slide.elements.filter(
			(e) => !(e.type === 'image' && e.alt === '__brand_logo__')
		);
		const updated = withoutOldLogo.map((el) => {
			if (el.type === 'text') {
				const fontFamily = el.role === 'headline' ? kit.displayFont : kit.bodyFont;
				const color =
					el.role === 'headline'
						? kit.textColor
						: el.role === 'cta' || (el.role === 'label' && el.y < 200)
							? kit.accentColor
							: kit.textColor;
				return {
					...el,
					style: { ...el.style, fontFamily, color }
				};
			}
			if (el.type === 'shape') {
				return {
					...el,
					fill: el.h <= 16 ? kit.accentColor : kit.secondaryColor
				};
			}
			return el;
		});

		if (kit.logoDataUrl) {
			updated.push({
				id: uid('el'),
				type: 'image',
				assetUrl: kit.logoDataUrl,
				fit: 'contain',
				alt: '__brand_logo__',
				x: 80,
				y: doc.aspect === '1:1' ? 960 : 1230,
				w: 160,
				h: 64,
				z: 20
			});
		}

		return {
			...slide,
			background:
				slide.layoutId === 'cover'
					? { type: 'gradient', gradient: [kit.backgroundColor, kit.secondaryColor] }
					: { type: 'solid', color: kit.backgroundColor },
			elements: updated
		};
	});

	return {
		...doc,
		brandKitId: kit.id,
		slides: nextSlides,
		updatedAt: new Date().toISOString(),
		revision: doc.revision + 1
	};
}

export function loadBrandKits(): BrandKit[] {
	if (typeof localStorage === 'undefined') return [DEFAULT_BRAND_KIT];
	try {
		const raw = localStorage.getItem(BRAND_KIT_KEY);
		if (!raw) return [DEFAULT_BRAND_KIT];
		const parsed = JSON.parse(raw) as BrandKit[];
		return parsed.length > 0 ? parsed : [DEFAULT_BRAND_KIT];
	} catch {
		return [DEFAULT_BRAND_KIT];
	}
}

export function saveBrandKit(kit: BrandKit): BrandKit[] {
	const list = loadBrandKits().filter((k) => k.id !== kit.id);
	const next = [kit, ...list];
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(BRAND_KIT_KEY, JSON.stringify(next));
	}
	return next;
}
