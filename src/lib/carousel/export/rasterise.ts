import { toPng } from 'html-to-image';
import { getDimensions, type Aspect } from '../model/document';

export type ExportImageFormat = 'png' | 'jpeg';

export interface RenderedSlideBlob {
	slideIndex: number;
	filename: string;
	blob: Blob;
	width: number;
	height: number;
}

async function waitAssetsReady(node: HTMLElement): Promise<void> {
	if (typeof document !== 'undefined' && document.fonts) {
		await document.fonts.ready;
	}
	const imgs = Array.from(node.querySelectorAll('img'));
	await Promise.all(
		imgs.map(async (img) => {
			if (!img.complete) {
				await new Promise<void>((resolve) => {
					img.addEventListener('load', () => resolve(), { once: true });
					img.addEventListener('error', () => resolve(), { once: true });
				});
			}
			if (typeof img.decode === 'function') {
				try {
					await img.decode();
				} catch {
					// Ignore decode error on already-rendered fallback
				}
			}
		})
	);
}

/**
 * Render an unscaled SlideView DOM node to an exact 1080×1350 or 1080×1080 Blob (HR-08).
 * Uses 2× rasterisation followed by exact canvas downsampling for crisp typography.
 */
export async function rasteriseSlideNode(params: {
	node: HTMLElement;
	aspect: Aspect;
	format: ExportImageFormat;
	slideIndex: number;
	backgroundColor?: string;
}): Promise<RenderedSlideBlob> {
	const { node, aspect, format, slideIndex, backgroundColor = '#09090b' } = params;
	const { width, height } = getDimensions(aspect);

	await waitAssetsReady(node);

	const dataUrl = await toPng(node, {
		width,
		height,
		pixelRatio: 2,
		backgroundColor,
		cacheBust: true
	});

	const img = new Image();
	img.src = dataUrl;
	await new Promise<void>((resolve, reject) => {
		img.onload = () => resolve();
		img.onerror = () => reject(new Error('Gagal memuat hasil raster slide'));
	});

	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas 2D context tidak tersedia');

	if (format === 'jpeg') {
		ctx.fillStyle = backgroundColor;
		ctx.fillRect(0, 0, width, height);
	}
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(img, 0, 0, width, height);

	const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
	const blob = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(new Error('Gagal membuat blob gambar'))),
			mime,
			format === 'jpeg' ? 0.94 : undefined
		);
	});

	const ext = format === 'jpeg' ? 'jpg' : 'png';
	const filename = `slide-${String(slideIndex + 1).padStart(2, '0')}.${ext}`;
	return { slideIndex, filename, blob, width: canvas.width, height: canvas.height };
}
