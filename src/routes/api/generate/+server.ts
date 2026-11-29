import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { OutlineSchema, SetupInputSchema } from '$lib/carousel/model/schema';
import {
	generateCopy,
	generateOutline,
	regenerateSection,
	regenerateSingleSlideCopy
} from '$lib/carousel/ai/pipeline';
import type { RequestHandler } from './$types';

const RequestSchema = z.discriminatedUnion('action', [
	z.object({
		action: z.literal('outline'),
		input: SetupInputSchema
	}),
	z.object({
		action: z.literal('copy'),
		input: SetupInputSchema,
		outline: OutlineSchema
	}),
	z.object({
		action: z.literal('regenerateSlide'),
		sourceText: z.string(),
		slideIndex: z.number().int().min(1),
		totalSlides: z.number().int().min(1),
		layoutId: z.enum(['cover', 'statement', 'list', 'quote', 'cta']),
		currentHeadline: z.string(),
		currentBody: z.string(),
		instruction: z.string().optional()
	}),
	z.object({
		action: z.literal('regenerateSection'),
		section: z.enum(['hook', 'cta', 'caption']),
		sourceText: z.string(),
		currentValue: z.string(),
		objective: z.enum(['education', 'awareness', 'engagement', 'leads', 'sales'])
	})
]);

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		const parsed = RequestSchema.parse(body);
		const apiKey = env.OPENROUTER_API_KEY?.trim() || undefined;
		const model = env.OPENROUTER_MODEL?.trim() || 'deepseek/deepseek-chat';

		if (parsed.action === 'outline') {
			const res = await generateOutline({ input: parsed.input, apiKey, model });
			return json(res);
		}
		if (parsed.action === 'copy') {
			const res = await generateCopy({
				input: parsed.input,
				outline: parsed.outline,
				apiKey,
				model
			});
			return json(res);
		}
		if (parsed.action === 'regenerateSection') {
			const res = await regenerateSection({ ...parsed, apiKey, model });
			return json(res);
		}
		const res = await regenerateSingleSlideCopy({
			...parsed,
			apiKey,
			model
		});
		return json(res);
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Invalid request';
		return json({ error: message }, { status: 400 });
	}
};
