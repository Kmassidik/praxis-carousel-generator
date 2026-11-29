import { env } from '$env/dynamic/private';
import { env as pubEnv } from '$env/dynamic/public';

export interface SupabaseConfig {
	url: string;
	serviceKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
	const url = (pubEnv.PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
	const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
	if (!url || !serviceKey || url.includes('placeholder') || serviceKey.startsWith('replace_me')) {
		return null;
	}
	return { url, serviceKey };
}

export async function supabaseRest<T>(params: {
	cfg: SupabaseConfig;
	path: string;
	method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	body?: unknown;
	prefer?: string;
}): Promise<{ ok: boolean; status: number; data: T | null }> {
	const { cfg, path, method = 'GET', body, prefer } = params;
	const headers: Record<string, string> = {
		apikey: cfg.serviceKey,
		Authorization: `Bearer ${cfg.serviceKey}`,
		'Content-Type': 'application/json'
	};
	if (prefer) headers['Prefer'] = prefer;

	const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined
	});

	if (!res.ok) {
		return { ok: false, status: res.status, data: null };
	}
	const text = await res.text();
	return {
		ok: true,
		status: res.status,
		data: text ? (JSON.parse(text) as T) : null
	};
}
