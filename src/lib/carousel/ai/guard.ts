/**
 * Fact guard (HR-05 / CG-GEN-12):
 * Ensures AI-generated carousel copy does not invent statistics, percentages,
 * or numeric claims that cannot be traced back to the user's input.
 */

function parseNumberCandidates(raw: string): number[] {
	const out = new Set<number>();
	const add = (s: string) => {
		const n = Number(s);
		if (Number.isFinite(n)) out.add(n);
	};
	const hasDot = raw.includes('.');
	const hasComma = raw.includes(',');
	if (hasDot && hasComma) {
		if (raw.lastIndexOf('.') > raw.lastIndexOf(',')) add(raw.replace(/,/g, ''));
		else add(raw.replace(/\./g, '').replace(',', '.'));
	} else if (hasComma) {
		if (/^\d{1,3}(,\d{3})+$/.test(raw)) add(raw.replace(/,/g, ''));
		if (/^\d+,\d{1,3}$/.test(raw)) add(raw.replace(',', '.'));
	} else if (hasDot) {
		if (/^\d{1,3}(\.\d{3})+$/.test(raw)) add(raw.replace(/\./g, ''));
		if (/^\d+\.\d+$/.test(raw)) add(raw);
	} else {
		add(raw);
	}
	return [...out];
}

export function extractNumbers(text: string): number[] {
	const out: number[] = [];
	const matches = text.matchAll(/(\d[\d.,]*\d|\d)\s*(%)?/g);
	for (const m of matches) {
		for (const n of parseNumberCandidates(m[1])) {
			out.push(n);
		}
	}
	return out;
}

export interface FactCheckResult {
	ok: boolean;
	ungroundedNumbers: number[];
}

/**
 * Checks whether every number in `generatedText` is grounded in `sourceText`
 * (or is a small slide index 1..slideCount). Percentages are NEVER auto-allowed
 * unless explicitly present in `sourceText`.
 */
export function checkFactGrounding(params: {
	sourceText: string;
	generatedText: string;
	slideCount: number;
}): FactCheckResult {
	const { sourceText, generatedText, slideCount } = params;
	const allowed = new Set<number>(extractNumbers(sourceText));
	const ungrounded: number[] = [];

	const matches = generatedText.matchAll(/(\d[\d.,]*\d|\d)\s*(%)?/g);
	for (const m of matches) {
		const isPercent = Boolean(m[2]);
		const vals = parseNumberCandidates(m[1]);
		const grounded = vals.some((v) => {
			if (allowed.has(v)) return true;
			// Small integers 1..slideCount are allowed for slide numbering, unless they are percentages
			if (!isPercent && Number.isInteger(v) && v >= 1 && v <= slideCount) return true;
			return false;
		});
		if (!grounded && vals.length > 0) {
			ungrounded.push(vals[0]);
		}
	}

	return {
		ok: ungrounded.length === 0,
		ungroundedNumbers: [...new Set(ungrounded)]
	};
}
