import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { RenderedSlideBlob } from './rasterise';

export function triggerDownload(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function buildZipBundle(slides: RenderedSlideBlob[]): Promise<Blob> {
	const zip = new JSZip();
	for (const s of slides) {
		zip.file(s.filename, s.blob);
	}
	return zip.generateAsync({ type: 'blob' });
}

export async function buildPdfBundle(slides: RenderedSlideBlob[]): Promise<Blob> {
	const pdf = await PDFDocument.create();
	for (const s of slides) {
		const bytes = new Uint8Array(await s.blob.arrayBuffer());
		const isJpeg = s.blob.type === 'image/jpeg' || s.filename.endsWith('.jpg');
		const embedded = isJpeg ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
		const page = pdf.addPage([s.width, s.height]);
		page.drawImage(embedded, {
			x: 0,
			y: 0,
			width: s.width,
			height: s.height
		});
	}
	const pdfBytes = await pdf.save();
	return new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
}
