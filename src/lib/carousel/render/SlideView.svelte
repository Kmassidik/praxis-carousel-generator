<script lang="ts">
	import { getDimensions, type Aspect, type Slide, type SlideElement } from '../model/document';

	interface Props {
		slide: Slide;
		aspect: Aspect;
		scale?: number;
		selectedElementId?: string | null;
		interactive?: boolean;
		onSelectElement?: (id: string | null) => void;
	}

	let {
		slide,
		aspect,
		scale = 1,
		selectedElementId = null,
		interactive = false,
		onSelectElement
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

	function handleElementClick(e: MouseEvent, el: SlideElement) {
		if (!interactive) return;
		e.stopPropagation();
		onSelectElement?.(el.id);
	}

	function handleCanvasClick() {
		if (!interactive) return;
		onSelectElement?.(null);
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
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				onclick={(e) => handleElementClick(e, el)}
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
						? 'cursor-pointer outline-4 outline-indigo-400 outline-offset-4'
						: 'cursor-pointer hover:outline-2 hover:outline-indigo-400/50 hover:outline-offset-2'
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
			</div>
		{/each}
	</div>
</div>
