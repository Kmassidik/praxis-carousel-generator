<script lang="ts">
	import { getDimensions, type Aspect, type Slide, type SlideElement } from '../model/document';

	interface Props {
		slide: Slide;
		aspect: Aspect;
		scale?: number;
		selectedElementId?: string | null;
		interactive?: boolean;
		onSelectElement?: (id: string | null) => void;
		onMoveElement?: (id: string, x: number, y: number) => void;
		onResizeElement?: (id: string, w: number, h: number) => void;
	}

	let {
		slide,
		aspect,
		scale = 1,
		selectedElementId = null,
		interactive = false,
		onSelectElement,
		onMoveElement,
		onResizeElement
	}: Props = $props();

	let dims = $derived(getDimensions(aspect));

	let bgStyle = $derived.by(() => {
		const bg = slide.background;
		if (bg.type === 'gradient' && bg.gradient) {
			return `background: linear-gradient(145deg, ${bg.gradient[0]} 0%, ${bg.gradient[1]} 100%);`;
		}
		if (bg.type === 'image' && bg.assetUrl) {
			return `background-image: url(${bg.assetUrl}); background-size: cover; background-position: center; background-color: ${bg.color ?? '#09090b'};`;
		}
		return `background-color: ${bg.color ?? '#09090b'};`;
	});

	let sortedElements = $derived([...slide.elements].sort((a, b) => a.z - b.z));

	function startDrag(e: PointerEvent, el: SlideElement) {
		if (!interactive || el.locked) return;
		e.stopPropagation();
		onSelectElement?.(el.id);
		const startX = e.clientX;
		const startY = e.clientY;
		const origX = el.x;
		const origY = el.y;

		const onMove = (ev: PointerEvent) => {
			const dx = (ev.clientX - startX) / scale;
			const dy = (ev.clientY - startY) / scale;
			const snapX = Math.round((origX + dx) / 8) * 8;
			const snapY = Math.round((origY + dy) / 8) * 8;
			onMoveElement?.(el.id, snapX, snapY);
		};
		const onUp = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
		};
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
	}

	function startResize(e: PointerEvent, el: SlideElement) {
		if (!interactive || el.locked) return;
		e.stopPropagation();
		const startX = e.clientX;
		const startY = e.clientY;
		const origW = el.w;
		const origH = el.h;

		const onMove = (ev: PointerEvent) => {
			const dw = (ev.clientX - startX) / scale;
			const dh = (ev.clientY - startY) / scale;
			const nextW = Math.max(48, Math.round((origW + dw) / 8) * 8);
			const nextH = Math.max(32, Math.round((origH + dh) / 8) * 8);
			onResizeElement?.(el.id, nextW, nextH);
		};
		const onUp = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
		};
		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
	}

	function handleCanvasClick() {
		if (!interactive) return;
		onSelectElement?.(null);
	}

	/** Heuristic overflow check (CG-DSN-03): flags text likely exceeding its box. */
	function isTextOverflowing(el: SlideElement): boolean {
		if (el.type !== 'text') return false;
		const charsPerLine = Math.max(8, Math.floor(el.w / (el.style.fontSize * 0.56)));
		const estimatedLines = Math.ceil(el.text.length / charsPerLine) + (el.text.split('\n').length - 1);
		const neededH = estimatedLines * el.style.fontSize * el.style.lineHeight;
		return neededH > el.h * 1.15;
	}
</script>

<div
	class="relative overflow-hidden select-none"
	style="width: {dims.width * scale}px; height: {dims.height * scale}px;"
>
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		data-slide-canvas={slide.id}
		onclick={handleCanvasClick}
		style="width: {dims.width}px; height: {dims.height}px; transform: scale({scale}); transform-origin: top left; {bgStyle}"
		class="relative overflow-hidden"
	>
		{#each sortedElements as el (el.id)}
			{@const isSelected = interactive && selectedElementId === el.id}
			{@const overflowing = interactive && isTextOverflowing(el)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				onpointerdown={(e) => startDrag(e, el)}
				onclick={(e) => e.stopPropagation()}
				style="
					position: absolute;
					left: {el.x}px;
					top: {el.y}px;
					width: {el.w}px;
					height: {el.h}px;
					z-index: {el.z};
					opacity: {el.opacity ?? 1};
					transform: {el.rotation ? `rotate(${el.rotation}deg)` : 'none'};
				"
				class={interactive
					? isSelected
						? 'cursor-move outline-4 outline-indigo-400 outline-offset-4'
						: 'cursor-move hover:outline-2 hover:outline-indigo-400/50 hover:outline-offset-2'
					: ''}
			>
				{#if el.type === 'text'}
					<div
						style="
							width: 100%;
							height: 100%;
							font-family: '{el.style.fontFamily}', system-ui, sans-serif;
							font-size: {el.style.fontSize}px;
							line-height: {el.style.lineHeight};
							font-weight: {el.style.fontWeight};
							color: {el.style.color};
							text-align: {el.style.align};
							letter-spacing: {el.style.letterSpacing ?? 0}px;
							white-space: pre-wrap;
							word-break: break-word;
						"
					>
						{el.text}
					</div>
				{:else if el.type === 'shape'}
					<div
						style="
							width: 100%;
							height: 100%;
							background-color: {el.fill ?? 'transparent'};
							border-radius: {el.shape === 'ellipse' ? '9999px' : `${el.radius ?? 0}px`};
							border: {el.stroke ? `${el.stroke.width}px solid ${el.stroke.color}` : 'none'};
						"
					></div>
				{:else if el.type === 'image'}
					<img
						src={el.assetUrl}
						alt={el.alt ?? ''}
						crossorigin="anonymous"
						style="
							width: 100%;
							height: 100%;
							object-fit: {el.fit};
							border-radius: {el.radius ?? 0}px;
							display: block;
						"
					/>
				{/if}

				{#if overflowing}
					<div
						style="position: absolute; top: -28px; right: 0; font-size: 18px; padding: 2px 8px;"
						class="bg-amber-500 text-zinc-950 font-semibold rounded pointer-events-none"
					>
						Teks melebihi area
					</div>
				{/if}

				{#if isSelected}
					<!-- Bottom-right resize handle (CG-EDT-06) -->
					<div
						onpointerdown={(e) => startResize(e, el)}
						style="position: absolute; right: -14px; bottom: -14px; width: 28px; height: 28px;"
						class="bg-indigo-400 border-4 border-zinc-950 rounded-full cursor-nwse-resize"
					></div>
				{/if}
			</div>
		{/each}
	</div>
</div>
