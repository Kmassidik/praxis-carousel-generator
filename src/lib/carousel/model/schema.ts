import { z } from 'zod';

export const AspectSchema = z.enum(['4:5', '1:1']);

export const ElementBaseSchema = z.object({
	id: z.string().min(1),
	x: z.number().finite(),
	y: z.number().finite(),
	w: z.number().finite().positive(),
	h: z.number().finite().positive(),
	rotation: z.number().finite().optional(),
	z: z.number().int(),
	locked: z.boolean().optional(),
	opacity: z.number().min(0).max(1).optional()
});

export const TextElementSchema = ElementBaseSchema.extend({
	type: z.literal('text'),
	role: z.enum(['headline', 'body', 'label', 'cta']),
	text: z.string(),
	style: z.object({
		fontFamily: z.string().min(1),
		fontSize: z.number().finite().positive(),
		lineHeight: z.number().finite().positive(),
		fontWeight: z.union([
			z.literal(400),
			z.literal(500),
			z.literal(600),
			z.literal(700),
			z.literal(800)
		]),
		color: z.string().min(1),
		align: z.enum(['left', 'center', 'right']),
		letterSpacing: z.number().finite().optional()
	})
});

export const ImageElementSchema = ElementBaseSchema.extend({
	type: z.literal('image'),
	assetUrl: z.string().min(1),
	fit: z.enum(['cover', 'contain']),
	alt: z.string().optional(),
	radius: z.number().finite().min(0).optional()
});

export const ShapeElementSchema = ElementBaseSchema.extend({
	type: z.literal('shape'),
	shape: z.enum(['rect', 'ellipse', 'line']),
	fill: z.string().optional(),
	stroke: z
		.object({
			color: z.string(),
			width: z.number().finite().nonnegative()
		})
		.optional(),
	radius: z.number().finite().min(0).optional()
});

export const SlideElementSchema = z.discriminatedUnion('type', [
	TextElementSchema,
	ImageElementSchema,
	ShapeElementSchema
]);

export const SlideBackgroundSchema = z.object({
	type: z.enum(['solid', 'gradient', 'image']),
	color: z.string().optional(),
	gradient: z.tuple([z.string(), z.string()]).optional(),
	assetUrl: z.string().optional()
});

export const SlideSchema = z.object({
	id: z.string().min(1),
	order: z.number().int().nonnegative(),
	layoutId: z.string().min(1),
	background: SlideBackgroundSchema,
	elements: z.array(SlideElementSchema),
	notes: z.string().optional(),
	manuallyEdited: z.boolean().optional()
});

export const CarouselDocSchema = z.object({
	schemaVersion: z.literal(1),
	id: z.string().min(1),
	title: z.string().min(1),
	aspect: AspectSchema,
	styleSetId: z.string().min(1),
	brandKitId: z.string().nullable(),
	slides: z.array(SlideSchema).min(1).max(20),
	hook: z.string().optional(),
	angle: z.string().optional(),
	caption: z.string().optional(),
	hashtags: z.array(z.string()).optional(),
	status: z.enum(['draft', 'ready']),
	updatedAt: z.string(),
	revision: z.number().int().positive()
});

export const SetupInputSchema = z.object({
	mode: z.enum(['topic', 'brief', 'content']),
	topic: z.string().trim().min(2, 'Topik/materi wajib diisi').max(15000),
	objective: z.enum(['education', 'awareness', 'engagement', 'leads', 'sales']),
	audience: z.string().trim().max(300).default('Umum'),
	slideCount: z.number().int().min(3).max(15).default(7),
	aspect: AspectSchema.default('4:5'),
	styleSetId: z.string().default('editorial-dark'),
	includeCaption: z.boolean().default(true)
});

export type SetupInput = z.infer<typeof SetupInputSchema>;

export const OutlineSlideSchema = z.object({
	index: z.number().int().min(1),
	role: z.enum(['cover', 'statement', 'list', 'quote', 'cta']),
	title: z.string().min(1),
	intent: z.string().min(1)
});

export const OutlineSchema = z.object({
	carouselTitle: z.string().min(1),
	angle: z.string().min(1),
	hook: z.string().min(1),
	slides: z.array(OutlineSlideSchema).min(1).max(20),
	cta: z.string().min(1)
});

export type Outline = z.infer<typeof OutlineSchema>;

export const SlideCopySchema = z.object({
	index: z.number().int().min(1),
	layoutId: z.enum(['cover', 'statement', 'list', 'quote', 'cta']),
	label: z.string().optional(),
	headline: z.string().min(1),
	body: z.string().min(1)
});

export const GeneratedCopySchema = z.object({
	slides: z.array(SlideCopySchema).min(1).max(20),
	caption: z.string().optional(),
	hashtags: z.array(z.string()).optional()
});

export type SlideCopy = z.infer<typeof SlideCopySchema>;
export type GeneratedCopy = z.infer<typeof GeneratedCopySchema>;
