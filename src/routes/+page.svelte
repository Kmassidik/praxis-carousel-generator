<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		ASPECT_DIMENSIONS,
		addSlideElement,
		changeAspect,
		deleteSlide,
		duplicateSlide,
		getDimensions,
		removeSlideElement,
		reorderSlide,
		replaceSlide,
		uid,
		updateSlideBackground,
		updateSlideElement,
		type Aspect,
		type CarouselDoc,
		type SlideElement
	} from '$lib/carousel/model/document';
	import type { Outline, SetupInput, SlideCopy } from '$lib/carousel/model/schema';
	import {
		STYLE_SETS,
		applyStyleSet,
		materialiseCarousel,
		materialiseSingleSlide
	} from '$lib/carousel/model/templates';
	import SlideView from '$lib/carousel/render/SlideView.svelte';
	import { rasteriseSlideNode, type ExportImageFormat } from '$lib/carousel/export/rasterise';
	import { buildPdfBundle, buildZipBundle, triggerDownload } from '$lib/carousel/export/bundle';
	import { deleteDraft, listDrafts, saveDraft } from '$lib/carousel/store/storage';

	type ViewMode = 'setup' | 'outline' | 'editor';

	let view = $state<ViewMode>('setup');
	let drafts = $state<CarouselDoc[]>([]);

	// Step 1: Setup state
	let mode = $state<SetupInput['mode']>('topic');
	let topic = $state('');
	let objective = $state<SetupInput['objective']>('education');
	let audience = $state('Content creator & pemilik brand');
	let slideCount = $state(7);
	let aspect = $state<Aspect>('4:5');
	let styleSetId = $state('editorial-dark');
	let includeCaption = $state(true);

	// Step 2: Outline state
	let outline = $state<Outline | null>(null);
	let generationWarning = $state<string | null>(null);
	let busy = $state(false);

	// Step 3-4: Editor state
	let doc = $state<CarouselDoc | null>(null);
	let activeSlideId = $state<string | null>(null);
	let selectedElementId = $state<string | null>(null);
	let historyPast = $state<CarouselDoc[]>([]);
	let historyFuture = $state<CarouselDoc[]>([]);
	let saveStatus = $state('Tersimpan');

	// Step 5: Preview & Export modal
	let showExportModal = $state(false);
	let exportFormat = $state<'png' | 'jpg' | 'zip' | 'pdf'>('zip');
	let exporting = $state(false);
	let exportProgress = $state('');
	let exportStageRef = $state<HTMLDivElement | null>(null);

	let activeSlide = $derived(
		doc ? (doc.slides.find((s) => s.id === activeSlideId) ?? doc.slides[0] ?? null) : null
	);
	let selectedElement = $derived(
		activeSlide && selectedElementId
			? (activeSlide.elements.find((e) => e.id === selectedElementId) ?? null)
			: null
	);

	onMount(() => {
		drafts = listDrafts();
	});

	function commitDoc(next: CarouselDoc) {
		if (doc) {
			historyPast = [...historyPast.slice(-49), structuredClone(doc)];
			historyFuture = [];
		}
		doc = next;
		saveStatus = 'Menyimpan...';
		saveDraft(next);
		drafts = listDrafts();
		saveStatus = `Tersimpan (rev ${next.revision})`;
	}

	function undo() {
		if (!doc || historyPast.length === 0) return;
		const prev = historyPast[historyPast.length - 1];
		historyPast = historyPast.slice(0, -1);
		historyFuture = [structuredClone(doc), ...historyFuture.slice(0, 49)];
		doc = prev;
		saveDraft(prev);
		drafts = listDrafts();
	}

	function redo() {
		if (!doc || historyFuture.length === 0) return;
		const next = historyFuture[0];
		historyFuture = historyFuture.slice(1);
		historyPast = [...historyPast.slice(-49), structuredClone(doc)];
		doc = next;
		saveDraft(next);
		drafts = listDrafts();
	}

	function openDraft(d: CarouselDoc) {
		doc = structuredClone(d);
		activeSlideId = d.slides[0]?.id ?? null;
		selectedElementId = null;
		historyPast = [];
		historyFuture = [];
		view = 'editor';
	}

	function removeDraft(id: string) {
		deleteDraft(id);
		drafts = listDrafts();
	}

	async function handleGenerateOutline() {
		if (topic.trim().length < 2) return;
		busy = true;
		generationWarning = null;
		try {
			const res = await fetch('/api/generate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'outline',
					input: { mode, topic, objective, audience, slideCount, aspect, styleSetId, includeCaption }
				})
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || 'Gagal membuat outline');
			outline = data.outline;
			generationWarning = data.warning ?? null;
			view = 'outline';
		} catch (e) {
			generationWarning = e instanceof Error ? e.message : 'Terjadi kesalahan';
		} finally {
			busy = false;
		}
	}

	async function handleGenerateCarousel() {
		if (!outline) return;
		busy = true;
		generationWarning = null;
		try {
			const res = await fetch('/api/generate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'copy',
					input: { mode, topic, objective, audience, slideCount, aspect, styleSetId, includeCaption },
					outline
				})
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || 'Gagal membuat copy');
			generationWarning = data.warning ?? null;
			const created = materialiseCarousel({
				outline,
				copy: data.copy,
				aspect,
				styleSetId
			});
			historyPast = [];
			historyFuture = [];
			doc = created;
			activeSlideId = created.slides[0]?.id ?? null;
			selectedElementId = null;
			saveDraft(created);
			drafts = listDrafts();
			view = 'editor';
		} catch (e) {
			generationWarning = e instanceof Error ? e.message : 'Terjadi kesalahan';
		} finally {
			busy = false;
		}
	}

	async function handleRegenerateActiveSlide() {
		if (!doc || !activeSlide) return;
		if (activeSlide.manuallyEdited) {
			const ok = confirm(
				`Slide ${activeSlide.order + 1} punya perubahan manual. Regenerate hanya slide ini? (Slide lain tidak berubah)`
			);
			if (!ok) return;
		}
		busy = true;
		try {
			const headlineEl = activeSlide.elements.find((e) => e.type === 'text' && e.role === 'headline');
			const bodyEl = activeSlide.elements.find(
				(e) => e.type === 'text' && (e.role === 'body' || e.role === 'cta')
			);
			const res = await fetch('/api/generate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: 'regenerateSlide',
					sourceText: topic || doc.title,
					slideIndex: activeSlide.order + 1,
					totalSlides: doc.slides.length,
					layoutId: activeSlide.layoutId as SlideCopy['layoutId'],
					currentHeadline: headlineEl?.type === 'text' ? headlineEl.text : doc.title,
					currentBody: bodyEl?.type === 'text' ? bodyEl.text : ''
				})
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || 'Gagal regenerate slide');
			const freshSlide = materialiseSingleSlide({
				copy: data.slide,
				order: activeSlide.order,
				total: doc.slides.length,
				aspect: doc.aspect,
				styleSetId: doc.styleSetId,
				slideId: activeSlide.id
			});
			commitDoc(replaceSlide(doc, activeSlide.id, freshSlide));
			selectedElementId = null;
		} finally {
			busy = false;
		}
	}

	function patchSelected(updater: (el: SlideElement) => SlideElement) {
		if (!doc || !activeSlide || !selectedElementId) return;
		commitDoc(updateSlideElement(doc, activeSlide.id, selectedElementId, updater));
	}

	function handleAddText() {
		if (!doc || !activeSlide) return;
		const id = uid('el');
		commitDoc(
			addSlideElement(doc, activeSlide.id, {
				id,
				type: 'text',
				role: 'body',
				x: 100,
				y: 500,
				w: 880,
				h: 160,
				z: 10,
				text: 'Teks baru — klik untuk edit',
				style: {
					fontFamily: 'Plus Jakarta Sans',
					fontSize: 36,
					lineHeight: 1.4,
					fontWeight: 500,
					color: '#ffffff',
					align: 'left'
				}
			})
		);
		selectedElementId = id;
	}

	function handleUploadImage(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file || !doc || !activeSlide) return;
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result !== 'string' || !doc || !activeSlide) return;
			const id = uid('el');
			commitDoc(
				addSlideElement(doc, activeSlide.id, {
					id,
					type: 'image',
					assetUrl: reader.result,
					fit: 'cover',
					x: 140,
					y: 420,
					w: 800,
					h: 480,
					z: 10,
					radius: 20,
					alt: file.name
				})
			);
			selectedElementId = id;
		};
		reader.readAsDataURL(file);
		input.value = '';
	}

	async function runExport() {
		if (!doc || !exportStageRef) return;
		exporting = true;
		exportProgress = 'Menyiapkan kanvas 1080px...';
		await tick();

		try {
			const nodes = Array.from(
				exportStageRef.querySelectorAll<HTMLElement>('[data-slide-canvas]')
			);
			const imgFmt: ExportImageFormat = exportFormat === 'jpg' || exportFormat === 'pdf' ? 'jpeg' : 'png';
			const rendered = [];

			for (let i = 0; i < nodes.length; i++) {
				exportProgress = `Merender slide ${i + 1} / ${nodes.length}...`;
				const slide = doc.slides[i];
				const bgColor = slide.background.color ?? slide.background.gradient?.[0] ?? '#09090b';
				const item = await rasteriseSlideNode({
					node: nodes[i],
					aspect: doc.aspect,
					format: imgFmt,
					slideIndex: i,
					backgroundColor: bgColor
				});
				rendered.push(item);
			}

			const slug = doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carousel';

			if (exportFormat === 'png' || exportFormat === 'jpg') {
				const activeIdx = activeSlide ? activeSlide.order : 0;
				const target = rendered[activeIdx] ?? rendered[0];
				triggerDownload(target.blob, `${slug}-${target.filename}`);
			} else if (exportFormat === 'zip') {
				exportProgress = 'Mengemas ZIP...';
				const zipBlob = await buildZipBundle(rendered);
				triggerDownload(zipBlob, `${slug}-${doc.aspect.replace(':', 'x')}.zip`);
			} else if (exportFormat === 'pdf') {
				exportProgress = 'Menyusun PDF...';
				const pdfBlob = await buildPdfBundle(rendered);
				triggerDownload(pdfBlob, `${slug}-${doc.aspect.replace(':', 'x')}.pdf`);
			}
			exportProgress = `Selesai (${rendered[0]?.width}×${rendered[0]?.height} px)`;
		} catch (err) {
			exportProgress = err instanceof Error ? `Gagal: ${err.message}` : 'Gagal export';
		} finally {
			exporting = false;
		}
	}
</script>

<div class="min-h-screen flex flex-col bg-zinc-950 text-zinc-100">
	<!-- Top bar -->
	<header class="h-14 border-b border-zinc-800 px-4 flex items-center justify-between bg-zinc-950/90 backdrop-blur sticky top-0 z-30">
		<div class="flex items-center gap-3">
			<button
				type="button"
				onclick={() => (view = 'setup')}
				class="font-bold tracking-tight text-sm px-2.5 py-1 rounded-md bg-indigo-600 text-white"
			>
				Praxis Carousel
			</button>
			{#if doc && view === 'editor'}
				<input
					type="text"
					value={doc.title}
					oninput={(e) => doc && commitDoc({ ...doc, title: e.currentTarget.value })}
					class="bg-transparent border border-transparent hover:border-zinc-700 focus:border-indigo-500 rounded px-2 py-1 text-sm font-medium outline-none w-64"
				/>
				<span class="text-xs text-zinc-400">{saveStatus}</span>
			{/if}
		</div>

		<div class="flex items-center gap-2">
			{#if view === 'editor' && doc}
				<button
					type="button"
					onclick={undo}
					disabled={historyPast.length === 0}
					class="px-2.5 py-1.5 text-xs rounded border border-zinc-800 hover:bg-zinc-800 disabled:opacity-40"
				>
					Undo
				</button>
				<button
					type="button"
					onclick={redo}
					disabled={historyFuture.length === 0}
					class="px-2.5 py-1.5 text-xs rounded border border-zinc-800 hover:bg-zinc-800 disabled:opacity-40"
				>
					Redo
				</button>
				<button
					type="button"
					onclick={() => (showExportModal = true)}
					class="px-3.5 py-1.5 text-xs font-semibold rounded bg-indigo-500 hover:bg-indigo-400 text-white"
				>
					Preview & Export
				</button>
			{/if}
		</div>
	</header>

	{#if generationWarning}
		<div class="bg-amber-950/60 border-b border-amber-700/50 px-4 py-2 text-xs text-amber-200 flex items-center justify-between">
			<span>{generationWarning}</span>
			<button type="button" onclick={() => (generationWarning = null)} class="underline">Tutup</button>
		</div>
	{/if}

	<!-- STEP 1: SETUP & DRAFTS -->
	{#if view === 'setup'}
		<main class="max-w-5xl w-full mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
			<section class="lg:col-span-2 bg-zinc-900/70 border border-zinc-800 rounded-xl p-6 space-y-5">
				<div>
					<h1 class="text-xl font-bold">Buat Carousel Baru</h1>
					<p class="text-sm text-zinc-400 mt-1">
						Masukkan topik, brief, atau materi yang sudah ada. AI menyusun storyline & desain konsisten yang tetap bisa diedit per objek.
					</p>
				</div>

				<div class="flex gap-2">
					{#each [
						{ id: 'topic', label: 'Dari Topik' },
						{ id: 'brief', label: 'Dari Brief' },
						{ id: 'content', label: 'Dari Materi / Artikel' }
					] as tab}
						<button
							type="button"
							onclick={() => (mode = tab.id as SetupInput['mode'])}
							class="px-3 py-1.5 text-xs font-medium rounded-lg border {mode === tab.id
								? 'bg-indigo-600 border-indigo-500 text-white'
								: 'border-zinc-800 text-zinc-300 hover:bg-zinc-800'}"
						>
							{tab.label}
						</button>
					{/each}
				</div>

				<div class="space-y-1.5">
					<label for="topic-input" class="text-xs font-medium text-zinc-300">
						{mode === 'topic' ? 'Topik Carousel' : mode === 'brief' ? 'Brief & Informasi Pendukung' : 'Tempel Artikel / Materi'}
					</label>
					<textarea
						id="topic-input"
						bind:value={topic}
						rows={mode === 'topic' ? 3 : 6}
						placeholder="Contoh: 5 kesalahan skincare pagi yang bikin kulit cepat kusam"
						class="w-full rounded-lg bg-zinc-950 border border-zinc-800 focus:border-indigo-500 p-3 text-sm outline-none"
					></textarea>
					<p class="text-[11px] text-zinc-500">
						Disiplin fakta aktif (HR-05): sistem tidak akan mengarang angka, statistik, atau sumber di luar inputmu.
					</p>
				</div>

				<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
					<label class="space-y-1 text-xs">
						<span class="text-zinc-400">Objective</span>
						<select bind:value={objective} class="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2 text-xs">
							<option value="education">Edukasi</option>
							<option value="awareness">Awareness</option>
							<option value="engagement">Engagement</option>
							<option value="leads">Leads</option>
							<option value="sales">Penjualan</option>
						</select>
					</label>

					<label class="space-y-1 text-xs">
						<span class="text-zinc-400">Jumlah Slide (3–15)</span>
						<input
							type="number"
							min="3"
							max="15"
							bind:value={slideCount}
							class="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2 text-xs"
						/>
					</label>

					<label class="space-y-1 text-xs">
						<span class="text-zinc-400">Format</span>
						<select bind:value={aspect} class="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2 text-xs">
							<option value="4:5">Portrait 1080×1350</option>
							<option value="1:1">Square 1080×1080</option>
						</select>
					</label>

					<label class="space-y-1 text-xs">
						<span class="text-zinc-400">Design Style</span>
						<select bind:value={styleSetId} class="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2 text-xs">
							{#each STYLE_SETS as s}
								<option value={s.id}>{s.name}</option>
							{/each}
						</select>
					</label>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
					<label class="space-y-1 text-xs">
						<span class="text-zinc-400">Target Audience</span>
						<input
							type="text"
							bind:value={audience}
							class="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2 text-xs"
						/>
					</label>
					<label class="flex items-center gap-2 text-xs text-zinc-300 pb-2">
						<input type="checkbox" bind:checked={includeCaption} class="rounded" />
						Sertakan caption & hashtag Instagram
					</label>
				</div>

				<button
					type="button"
					disabled={busy || topic.trim().length < 2}
					onclick={handleGenerateOutline}
					class="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-semibold text-white"
				>
					{busy ? 'Menyusun storyline...' : 'Generate Storyline & Hook →'}
				</button>
			</section>

			<!-- Saved drafts -->
			<aside class="bg-zinc-900/50 border border-zinc-800 rounded-xl p-5 space-y-4">
				<h2 class="text-sm font-semibold">Draft Tersimpan ({drafts.length})</h2>
				{#if drafts.length === 0}
					<p class="text-xs text-zinc-500">Belum ada draft. Carousel yang kamu buat akan otomatis tersimpan di sini.</p>
				{:else}
					<div class="space-y-2.5">
						{#each drafts as d (d.id)}
							<div class="p-3 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2">
								<button type="button" onclick={() => openDraft(d)} class="text-left flex-1 min-w-0">
									<div class="text-xs font-semibold truncate">{d.title}</div>
									<div class="text-[11px] text-zinc-500">
										{d.slides.length} slide · {d.aspect} · rev {d.revision}
									</div>
								</button>
								<button
									type="button"
									onclick={() => removeDraft(d.id)}
									class="text-[11px] text-zinc-500 hover:text-red-400 px-1.5 py-1"
								>
									Hapus
								</button>
							</div>
						{/each}
					</div>
				{/if}
			</aside>
		</main>

	<!-- STEP 2: OUTLINE APPROVAL -->
	{:else if view === 'outline' && outline}
		<main class="max-w-3xl w-full mx-auto px-4 py-8 space-y-5">
			<div class="flex items-center justify-between">
				<div>
					<h1 class="text-xl font-bold">Review Storyline & Hook</h1>
					<p class="text-xs text-zinc-400">Edit hook, judul, atau alur slide sebelum desain dibuat.</p>
				</div>
				<button type="button" onclick={() => (view = 'setup')} class="text-xs text-zinc-400 hover:text-white">
					← Kembali
				</button>
			</div>

			<div class="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
				<label class="block space-y-1 text-xs">
					<span class="text-zinc-400">Judul Carousel</span>
					<input bind:value={outline.carouselTitle} class="w-full rounded bg-zinc-950 border border-zinc-800 p-2 text-sm" />
				</label>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
					<label class="block space-y-1 text-xs">
						<span class="text-zinc-400">Angle</span>
						<input bind:value={outline.angle} class="w-full rounded bg-zinc-950 border border-zinc-800 p-2 text-xs" />
					</label>
					<label class="block space-y-1 text-xs">
						<span class="text-zinc-400">Hook (Slide 1)</span>
						<input bind:value={outline.hook} class="w-full rounded bg-zinc-950 border border-zinc-800 p-2 text-xs" />
					</label>
				</div>

				<div class="space-y-2 pt-2">
					<div class="text-xs font-semibold text-zinc-300">Storyline ({outline.slides.length} slide)</div>
					{#each outline.slides as s, i}
						<div class="grid grid-cols-12 gap-2 items-center bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
							<span class="col-span-1 text-xs font-mono text-indigo-400">#{i + 1}</span>
							<input
								bind:value={s.title}
								class="col-span-5 bg-transparent border-b border-zinc-800 focus:border-indigo-500 text-xs py-1 outline-none"
							/>
							<input
								bind:value={s.intent}
								class="col-span-6 bg-transparent border-b border-zinc-800 focus:border-indigo-500 text-xs text-zinc-400 py-1 outline-none"
							/>
						</div>
					{/each}
				</div>

				<label class="block space-y-1 text-xs">
					<span class="text-zinc-400">CTA (Slide Terakhir)</span>
					<input bind:value={outline.cta} class="w-full rounded bg-zinc-950 border border-zinc-800 p-2 text-xs" />
				</label>

				<button
					type="button"
					disabled={busy}
					onclick={handleGenerateCarousel}
					class="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-semibold text-white"
				>
					{busy ? 'Membangun copy & desain...' : 'Setujui & Generate Desain Carousel →'}
				</button>
			</div>
		</main>

	<!-- STEP 3-4: OBJECT EDITOR -->
	{:else if view === 'editor' && doc && activeSlide}
		<div class="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
			<!-- Left: Slide Navigator -->
			<aside class="lg:col-span-3 border-r border-zinc-800 p-3 overflow-y-auto space-y-3 bg-zinc-950">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-zinc-400">Slides ({doc.slides.length})</span>
					<button
						type="button"
						onclick={() => {
							if (!doc || !activeSlide) return;
							commitDoc(duplicateSlide(doc, activeSlide.id));
						}}
						class="text-[11px] px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700"
					>
						+ Duplikat
					</button>
				</div>

				<div class="space-y-2">
					{#each doc.slides as s, idx (s.id)}
						<div
							class="p-2 rounded-lg border transition {s.id === activeSlide.id
								? 'border-indigo-500 bg-indigo-950/30'
								: 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'}"
						>
							<button
								type="button"
								onclick={() => {
									activeSlideId = s.id;
									selectedElementId = null;
								}}
								class="w-full flex items-center gap-3 text-left"
							>
								<div class="rounded overflow-hidden border border-zinc-800 shrink-0">
									<SlideView slide={s} aspect={doc.aspect} scale={0.075} />
								</div>
								<div class="min-w-0 flex-1">
									<div class="text-xs font-semibold">Slide {idx + 1}</div>
									<div class="text-[11px] text-zinc-400 truncate">{s.layoutId}</div>
								</div>
							</button>
							<div class="flex gap-1 mt-2 justify-end">
								<button
									type="button"
									onclick={() => doc && commitDoc(reorderSlide(doc, s.id, 'up'))}
									disabled={idx === 0}
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 disabled:opacity-30"
								>
									↑
								</button>
								<button
									type="button"
									onclick={() => doc && commitDoc(reorderSlide(doc, s.id, 'down'))}
									disabled={idx === doc.slides.length - 1}
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 disabled:opacity-30"
								>
									↓
								</button>
								<button
									type="button"
									onclick={() => {
										if (!doc || doc.slides.length <= 1) return;
										const next = deleteSlide(doc, s.id);
										commitDoc(next);
										activeSlideId = next.slides[0]?.id ?? null;
									}}
									disabled={doc.slides.length <= 1}
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-red-900/60 disabled:opacity-30"
								>
									Hapus
								</button>
							</div>
						</div>
					{/each}
				</div>
			</aside>

			<!-- Center: Main Canvas -->
			<main class="lg:col-span-6 p-6 flex flex-col items-center justify-start gap-4 overflow-auto bg-zinc-900/40">
				<div class="flex flex-wrap items-center gap-2 text-xs">
					<select
						value={doc.styleSetId}
						onchange={(e) => doc && commitDoc(applyStyleSet(doc, e.currentTarget.value))}
						class="rounded bg-zinc-900 border border-zinc-800 px-2.5 py-1.5"
					>
						{#each STYLE_SETS as st}
							<option value={st.id}>{st.name}</option>
						{/each}
					</select>

					<select
						value={doc.aspect}
						onchange={(e) => doc && commitDoc(changeAspect(doc, e.currentTarget.value as Aspect))}
						class="rounded bg-zinc-900 border border-zinc-800 px-2.5 py-1.5"
					>
						<option value="4:5">4:5 (1080×1350)</option>
						<option value="1:1">1:1 (1080×1080)</option>
					</select>

					<button
						type="button"
						onclick={handleAddText}
						class="px-2.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700"
					>
						+ Teks
					</button>

					<label class="px-2.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
						+ Gambar
						<input type="file" accept="image/*" onchange={handleUploadImage} class="hidden" />
					</label>

					<button
						type="button"
						disabled={busy}
						onclick={handleRegenerateActiveSlide}
						class="px-2.5 py-1.5 rounded bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30 disabled:opacity-40"
					>
						{busy ? '...' : 'Regenerate Slide Ini'}
					</button>
				</div>

				<div class="rounded-lg overflow-hidden shadow-2xl ring-1 ring-zinc-800">
					<SlideView
						slide={activeSlide}
						aspect={doc.aspect}
						scale={0.42}
						interactive={true}
						{selectedElementId}
						onSelectElement={(id) => (selectedElementId = id)}
					/>
				</div>

				<p class="text-[11px] text-zinc-500">
					Klik objek mana pun di kanvas untuk mengedit teks, font, warna, posisi, atau ukurannya di panel kanan.
				</p>
			</main>

			<!-- Right: Object Inspector -->
			<aside class="lg:col-span-3 border-l border-zinc-800 p-4 overflow-y-auto space-y-4 bg-zinc-950">
				{#if selectedElement}
					<div class="flex items-center justify-between">
						<h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-400">
							Edit {selectedElement.type}
						</h3>
						<button
							type="button"
							onclick={() => {
								if (!doc || !activeSlide || !selectedElementId) return;
								commitDoc(removeSlideElement(doc, activeSlide.id, selectedElementId));
								selectedElementId = null;
							}}
							class="text-xs text-red-400 hover:underline"
						>
							Hapus Objek
						</button>
					</div>

					{#if selectedElement.type === 'text'}
						<label class="block space-y-1 text-xs">
							<span class="text-zinc-400">Teks</span>
							<textarea
								rows="4"
								value={selectedElement.text}
								oninput={(e) =>
									patchSelected((el) => (el.type === 'text' ? { ...el, text: e.currentTarget.value } : el))}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-2 text-xs"
							></textarea>
						</label>

						<div class="grid grid-cols-2 gap-2">
							<label class="space-y-1 text-xs">
								<span class="text-zinc-400">Font</span>
								<select
									value={selectedElement.style.fontFamily}
									onchange={(e) =>
										patchSelected((el) =>
											el.type === 'text'
												? { ...el, style: { ...el.style, fontFamily: e.currentTarget.value } }
												: el
										)}
									class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
								>
									<option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
									<option value="Playfair Display">Playfair Display</option>
									<option value="IBM Plex Mono">IBM Plex Mono</option>
								</select>
							</label>

							<label class="space-y-1 text-xs">
								<span class="text-zinc-400">Ukuran (px)</span>
								<input
									type="number"
									value={selectedElement.style.fontSize}
									oninput={(e) =>
										patchSelected((el) =>
											el.type === 'text'
												? { ...el, style: { ...el.style, fontSize: Number(e.currentTarget.value) || 24 } }
												: el
										)}
									class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
								/>
							</label>

							<label class="space-y-1 text-xs">
								<span class="text-zinc-400">Warna</span>
								<input
									type="color"
									value={selectedElement.style.color}
									oninput={(e) =>
										patchSelected((el) =>
											el.type === 'text'
												? { ...el, style: { ...el.style, color: e.currentTarget.value } }
												: el
										)}
									class="w-full h-8 rounded bg-zinc-900 border border-zinc-800 p-0.5"
								/>
							</label>

							<label class="space-y-1 text-xs">
								<span class="text-zinc-400">Rata</span>
								<select
									value={selectedElement.style.align}
									onchange={(e) =>
										patchSelected((el) =>
											el.type === 'text'
												? {
														...el,
														style: { ...el.style, align: e.currentTarget.value as 'left' | 'center' | 'right' }
													}
												: el
										)}
									class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
								>
									<option value="left">Kiri</option>
									<option value="center">Tengah</option>
									<option value="right">Kanan</option>
								</select>
							</label>
						</div>
					{/if}

					<div class="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800">
						<label class="space-y-1 text-xs">
							<span class="text-zinc-400">X</span>
							<input
								type="number"
								value={selectedElement.x}
								oninput={(e) => patchSelected((el) => ({ ...el, x: Number(e.currentTarget.value) || 0 }))}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
							/>
						</label>
						<label class="space-y-1 text-xs">
							<span class="text-zinc-400">Y</span>
							<input
								type="number"
								value={selectedElement.y}
								oninput={(e) => patchSelected((el) => ({ ...el, y: Number(e.currentTarget.value) || 0 }))}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
							/>
						</label>
						<label class="space-y-1 text-xs">
							<span class="text-zinc-400">Lebar</span>
							<input
								type="number"
								value={selectedElement.w}
								oninput={(e) =>
									patchSelected((el) => ({ ...el, w: Math.max(20, Number(e.currentTarget.value) || 20) }))}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
							/>
						</label>
						<label class="space-y-1 text-xs">
							<span class="text-zinc-400">Tinggi</span>
							<input
								type="number"
								value={selectedElement.h}
								oninput={(e) =>
									patchSelected((el) => ({ ...el, h: Math.max(20, Number(e.currentTarget.value) || 20) }))}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-1.5 text-xs"
							/>
						</label>
					</div>
				{:else}
					<h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-400">Background Slide</h3>
					<label class="block space-y-1 text-xs">
						<span class="text-zinc-400">Warna Background</span>
						<input
							type="color"
							value={activeSlide.background.color ?? activeSlide.background.gradient?.[0] ?? '#09090b'}
							oninput={(e) =>
								doc &&
								activeSlide &&
								commitDoc(
									updateSlideBackground(doc, activeSlide.id, {
										type: 'solid',
										color: e.currentTarget.value
									})
								)}
							class="w-full h-9 rounded bg-zinc-900 border border-zinc-800 p-0.5"
						/>
					</label>

					{#if doc.caption}
						<div class="pt-4 border-t border-zinc-800 space-y-1.5">
							<h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-400">Caption & Hashtag</h3>
							<textarea
								rows="5"
								value={doc.caption}
								oninput={(e) => doc && commitDoc({ ...doc, caption: e.currentTarget.value })}
								class="w-full rounded bg-zinc-900 border border-zinc-800 p-2 text-xs"
							></textarea>
							{#if doc.hashtags?.length}
								<div class="text-[11px] text-indigo-300 break-words">{doc.hashtags.join(' ')}</div>
							{/if}
						</div>
					{/if}
				{/if}
			</aside>
		</div>
	{/if}
</div>

<!-- STEP 5: PREVIEW-BEFORE-EXPORT MODAL (HR-07, HR-08) -->
{#if showExportModal && doc}
	{@const dims = getDimensions(doc.aspect)}
	<div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
		<div class="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
			<div class="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
				<div>
					<h2 class="text-sm font-bold">Preview & Export Carousel</h2>
					<p class="text-xs text-zinc-400">
						Resolusi terkunci: {ASPECT_DIMENSIONS[doc.aspect].label} ({dims.width}×{dims.height} px)
					</p>
				</div>
				<button type="button" onclick={() => (showExportModal = false)} class="text-xs text-zinc-400 hover:text-white">
					Tutup ✕
				</button>
			</div>

			<div class="p-5 overflow-x-auto flex gap-4 bg-zinc-900/40">
				{#each doc.slides as s, i (s.id)}
					<div class="shrink-0 space-y-1.5">
						<div class="text-[11px] text-zinc-400 font-mono">Slide {i + 1}</div>
						<div class="rounded-lg overflow-hidden ring-1 ring-zinc-800">
							<SlideView slide={s} aspect={doc.aspect} scale={0.22} />
						</div>
					</div>
				{/each}
			</div>

			<div class="px-5 py-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
				<div class="flex items-center gap-2 text-xs">
					<span class="text-zinc-400">Format:</span>
					{#each [
						{ id: 'zip', label: 'ZIP (Semua PNG)' },
						{ id: 'pdf', label: 'PDF (Semua Slide)' },
						{ id: 'png', label: 'PNG (Slide Aktif)' },
						{ id: 'jpg', label: 'JPG (Slide Aktif)' }
					] as opt}
						<button
							type="button"
							onclick={() => (exportFormat = opt.id as typeof exportFormat)}
							class="px-2.5 py-1.5 rounded border {exportFormat === opt.id
								? 'bg-indigo-600 border-indigo-500 text-white'
								: 'border-zinc-800 text-zinc-300'}"
						>
							{opt.label}
						</button>
					{/each}
				</div>

				<div class="flex items-center gap-3">
					{#if exportProgress}
						<span class="text-xs text-indigo-300">{exportProgress}</span>
					{/if}
					<button
						type="button"
						disabled={exporting}
						onclick={runExport}
						class="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-xs font-semibold text-white"
					>
						{exporting ? 'Mengekspor...' : 'Unduh Sekarang'}
					</button>
				</div>
			</div>
		</div>
	</div>

	<!-- Hidden unscaled 1080px export stage (HR-08) -->
	<div
		bind:this={exportStageRef}
		aria-hidden="true"
		style="position: fixed; left: -99999px; top: 0; pointer-events: none;"
	>
		{#each doc.slides as s (s.id)}
			<SlideView slide={s} aspect={doc.aspect} scale={1} />
		{/each}
	</div>
{/if}
