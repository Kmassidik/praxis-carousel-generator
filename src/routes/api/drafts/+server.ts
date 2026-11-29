import { json } from '@sveltejs/kit';
import { CarouselDocSchema } from '$lib/carousel/model/schema';
import { getSupabaseConfig, supabaseRest } from '$lib/server/supabase';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const cfg = getSupabaseConfig();
	if (!cfg) {
		return json({ configured: false, drafts: [] });
	}
	const res = await supabaseRest<Array<{ document: unknown }>>({
		cfg,
		path: 'carousel_documents?deleted_at=is.null&order=updated_at.desc&limit=50'
	});
	if (!res.ok) {
		return json({ configured: true, error: `Supabase HTTP ${res.status}`, drafts: [] }, { status: 502 });
	}
	return json({
		configured: true,
		drafts: (res.data ?? []).map((r) => r.document)
	});
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const payload = await request.json();
		const doc = CarouselDocSchema.parse(payload.document);
		const cfg = getSupabaseConfig();
		if (!cfg) {
			return json({ configured: false, saved: false, revision: doc.revision });
		}

		// Optimistic concurrency check (409 on stale revision)
		const existing = await supabaseRest<Array<{ revision: number }>>({
			cfg,
			path: `carousel_documents?id=eq.${encodeURIComponent(doc.id)}&select=revision`
		});
		const serverRev = existing.data?.[0]?.revision;
		if (typeof serverRev === 'number' && doc.revision <= serverRev) {
			return json(
				{ error: 'Conflict: newer revision exists on server', serverRevision: serverRev },
				{ status: 409 }
			);
		}

		const saveRes = await supabaseRest({
			cfg,
			path: 'carousel_documents',
			method: 'POST',
			prefer: 'resolution=merge-duplicates',
			body: {
				id: doc.id,
				agency_id: payload.agencyId ?? '00000000-0000-0000-0000-000000000000',
				brand_id: payload.brandId ?? '00000000-0000-0000-0000-000000000000',
				created_by: payload.userId ?? '00000000-0000-0000-0000-000000000000',
				title: doc.title,
				aspect: doc.aspect,
				style_set_id: doc.styleSetId,
				document: doc,
				status: doc.status,
				revision: doc.revision,
				updated_at: doc.updatedAt
			}
		});

		if (!saveRes.ok) {
			return json({ error: `Supabase save failed (${saveRes.status})` }, { status: 502 });
		}
		return json({ configured: true, saved: true, revision: doc.revision });
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Invalid payload';
		return json({ error: message }, { status: 400 });
	}
};
