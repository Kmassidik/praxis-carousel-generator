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
		materialiseSingleSlide,
		switchSlideLayout,
		type LayoutId
	} from '$lib/carousel/model/templates';
	import {
		DEFAULT_BRAND_KIT,
		applyBrandKit,
		auditBrandContrast,
		loadBrandKits,
		saveBrandKit,
		type BrandKit
	} from '$lib/carousel/model/brandKit';
	import {
		activePillarsOnly,
		buildPerformanceRecommendations,
		loadCalendar,
		loadPerformanceLogs,
		loadPillars,
		saveCalendar,
		savePerformanceLogs,
		scheduleCarousel,
		type CalendarEntry,
		type ContentPillar,
		type PerformanceLog
	} from '$lib/carousel/model/praxis';
	import SlideView from '$lib/carousel/render/SlideView.svelte';
	import { rasteriseSlideNode, type ExportImageFormat } from '$lib/carousel/export/rasterise';
	import { buildPdfBundle, buildZipBundle, triggerDownload } from '$lib/carousel/export/bundle';
	import { deleteDraft, listDrafts, saveDraft } from '$lib/carousel/store/storage';

	type ViewMode = 'setup' | 'outline' | 'editor';

	const EXAMPLE_TOPICS = [
		'5 kesalahan skincare pagi yang bikin kulit cepat kusam',
		'Cara bikin hook Instagram yang bikin orang berhenti scroll',
		'Framework konten edukasi untuk brand lokal tanpa hard selling'
	];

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
	let canvasZoom = $state(0.44);

	// Step 5: Preview & Export modal
	let showExportModal = $state(false);
	let exportFormat = $state<'png' | 'jpg' | 'zip' | 'pdf'>('zip');
	let exporting = $state(false);
	let exportProgress = $state('');
	let exportStageRef = $state<HTMLDivElement | null>(null);

	// Phase 2 & 3 state
	let brandKit = $state<BrandKit>(DEFAULT_BRAND_KIT);
	let showBrandKitModal = $state(false);
	let brandContrast = $derived(auditBrandContrast(brandKit));
	let pillars = $state<ContentPillar[]>([]);
	let selectedPillarId = $state<string>('');
	let calendarEntries = $state<CalendarEntry[]>([]);
	let perfLogs = $state<PerformanceLog[]>([]);
	let recommendations = $derived(buildPerformanceRecommendations(perfLogs));
	let scheduleDate = $state('');
	let scheduleMessage = $state<string | null>(null);
	let perfReach = $state(0);
	let perfLikes = $state(0);
	let perfSaves = $state(0);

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
		brandKit = loadBrandKits()[0] ?? DEFAULT_BRAND_KIT;
		pillars = activePillarsOnly(loadPillars());
		calendarEntries = loadCalendar();
		perfLogs = loadPerformanceLogs();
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
		saveStatus = `Tersimpan · rev ${next.revision}`;

		void fetch('/api/drafts', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ document: next })
		})
			.then((res) => {
				if (res.status === 409) saveStatus = 'Konflik revisi di server';
			})
			.catch(() => {});
	}

	function handleGlobalKeydown(e: KeyboardEvent) {
		if (view !== 'editor' || !doc || !activeSlide) return;
		const tag = (e.target as HTMLElement | null)?.tagName;
		const isEditingField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
			return;
		}
		if (isEditingField) return;

		if (e.key === 'Escape') {
			selectedElementId = null;
			return;
		}
		if (!selectedElementId) return;

		if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			commitDoc(removeSlideElement(doc, activeSlide.id, selectedElementId));
			selectedElementId = null;
			return;
		}

		const step = e.shiftKey ? 24 : 8;
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			patchSelected((el) => ({ ...el, x: el.x - step }));
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			patchSelected((el) => ({ ...el, x: el.x + step }));
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			patchSelected((el) => ({ ...el, y: el.y - step }));
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			patchSelected((el) => ({ ...el, y: el.y + step }));
		}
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
				text: 'Teks baru — edit di panel kanan',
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
			exportProgress = `Selesai · ${rendered[0]?.width}×${rendered[0]?.height} px`;
		} catch (err) {
			exportProgress = err instanceof Error ? `Gagal: ${err.message}` : 'Gagal export';
		} finally {
			exporting = false;
		}
	}
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<div class="min-h-screen flex flex-col bg-zinc-950 text-zinc-100">
	<!-- Sleek Studio Header -->
	<header class="h-14 border-b border-zinc-800/80 px-5 flex items-center justify-between bg-zinc-950/90 backdrop-blur-md sticky top-0 z-30">
		<div class="flex items-center gap-4">
			<button
				type="button"
				onclick={() => (view = 'setup')}
				class="flex items-center gap-2.5 group"
			>
				<div class="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-xs font-extrabold text-white">
					P
				</div>
				<span class="font-bold tracking-tight text-sm text-zinc-100 group-hover:text-white">
					Praxis <span class="text-zinc-500 font-medium">Carousel</span>
				</span>
			</button>

			<!-- Stepper Pill -->
			<nav class="hidden md:flex items-center gap-1 bg-zinc-900/90 border border-zinc-800/80 rounded-full p-1 text-[11px]">
				<button
					type="button"
					onclick={() => (view = 'setup')}
					class="px-3 py-1 rounded-full font-medium transition {view === 'setup'
						? 'bg-zinc-800 text-white shadow-sm'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					1. Setup
				</button>
				<button
					type="button"
					disabled={!outline}
					onclick={() => outline && (view = 'outline')}
					class="px-3 py-1 rounded-full font-medium transition disabled:opacity-35 {view === 'outline'
						? 'bg-zinc-800 text-white shadow-sm'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					2. Storyline
				</button>
				<button
					type="button"
					disabled={!doc}
					onclick={() => doc && (view = 'editor')}
					class="px-3 py-1 rounded-full font-medium transition disabled:opacity-35 {view === 'editor'
						? 'bg-zinc-800 text-white shadow-sm'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					3. Studio
				</button>
			</nav>

			{#if doc && view === 'editor'}
				<div class="h-4 w-px bg-zinc-800 hidden sm:block"></div>
				<input
					type="text"
					value={doc.title}
					oninput={(e) => doc && commitDoc({ ...doc, title: e.currentTarget.value })}
					class="bg-transparent border border-transparent hover:border-zinc-800 focus:border-indigo-500/70 rounded-md px-2 py-1 text-sm font-medium outline-none w-52 lg:w-64 truncate"
				/>
				<span class="text-[11px] text-zinc-500 hidden xl:inline">{saveStatus}</span>
			{/if}
		</div>

		<div class="flex items-center gap-2">
			{#if view === 'editor' && doc}
				<div class="flex items-center rounded-lg border border-zinc-800 bg-zinc-900/80 p-0.5">
					<button
						type="button"
						onclick={undo}
						disabled={historyPast.length === 0}
						title="Undo (Cmd+Z)"
						class="px-2.5 py-1 text-xs rounded-md hover:bg-zinc-800 disabled:opacity-35 transition"
					>
						↶ Undo
					</button>
					<button
						type="button"
						onclick={redo}
						disabled={historyFuture.length === 0}
						title="Redo (Cmd+Shift+Z)"
						class="px-2.5 py-1 text-xs rounded-md hover:bg-zinc-800 disabled:opacity-35 transition"
					>
						↷ Redo
					</button>
				</div>
				<button
					type="button"
					onclick={() => (showBrandKitModal = true)}
					class="px-3 py-1.5 text-xs font-medium rounded-lg border transition {doc.brandKitId
						? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
						: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'}"
				>
					Brand & Jadwal
				</button>
				<button
					type="button"
					onclick={() => (showExportModal = true)}
					class="px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/20 transition"
				>
					Preview & Export
				</button>
			{/if}
		</div>
	</header>

	{#if generationWarning}
		<div class="bg-amber-500/10 border-b border-amber-500/25 px-5 py-2 text-xs text-amber-200 flex items-center justify-between">
			<span>{generationWarning}</span>
			<button type="button" onclick={() => (generationWarning = null)} class="text-amber-300 hover:underline">Tutup</button>
		</div>
	{/if}

	<!-- STEP 1: SETUP & LIBRARY -->
	{#if view === 'setup'}
		<main class="max-w-6xl w-full mx-auto px-5 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
			<section class="lg:col-span-8 space-y-6">
				<div class="space-y-2">
					<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-[11px] font-medium text-indigo-300">
						AI Carousel Studio · 1080×1350 & 1080×1080
					</span>
					<h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
						Ubah ide jadi carousel siap publikasi.
					</h1>
					<p class="text-sm text-zinc-400 max-w-2xl">
						Susun storyline, copywriting tervalidasi fakta, dan desain konsisten yang tetap bisa kamu edit per objek.
					</p>
				</div>

				<div class="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-6 space-y-6 shadow-xl">
					<!-- Source mode tabs -->
					<div class="inline-flex p-1 rounded-xl bg-zinc-950 border border-zinc-800/80">
						{#each [
							{ id: 'topic', label: 'Dari Topik' },
							{ id: 'brief', label: 'Dari Brief' },
							{ id: 'content', label: 'Dari Artikel / Materi' }
						] as tab}
							<button
								type="button"
								onclick={() => (mode = tab.id as SetupInput['mode'])}
								class="px-4 py-1.5 text-xs font-semibold rounded-lg transition {mode === tab.id
									? 'bg-indigo-600 text-white shadow'
									: 'text-zinc-400 hover:text-zinc-200'}"
							>
								{tab.label}
							</button>
						{/each}
					</div>

					<!-- Topic / Brief Input -->
					<div class="space-y-2">
						<label for="topic-input" class="text-xs font-semibold text-zinc-300">
							{mode === 'topic' ? 'Topik Carousel' : mode === 'brief' ? 'Brief & Informasi Pendukung' : 'Tempel Artikel / Materi'}
						</label>
						<textarea
							id="topic-input"
							bind:value={topic}
							rows={mode === 'topic' ? 3 : 5}
							placeholder="Ketik ide atau brief di sini..."
							class="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 p-3.5 text-sm outline-none transition"
						></textarea>
						<div class="flex flex-wrap gap-1.5 pt-1">
							{#each EXAMPLE_TOPICS as ex}
								<button
									type="button"
									onclick={() => (topic = ex)}
									class="text-[11px] px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition"
								>
									✦ {ex}
								</button>
							{/each}
						</div>
					</div>

					<!-- Visual Style Cards -->
					<div class="space-y-2">
						<span class="text-xs font-semibold text-zinc-300">Design Style</span>
						<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
							{#each STYLE_SETS as st (st.id)}
								<button
									type="button"
									onclick={() => (styleSetId = st.id)}
									class="p-3.5 rounded-xl border text-left transition space-y-2.5 {styleSetId === st.id
										? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40'
										: 'border-zinc-800 bg-zinc-950/80 hover:border-zinc-700'}"
								>
									<div class="flex items-center justify-between">
										<span class="text-xs font-bold text-zinc-100">{st.name}</span>
										<div class="flex items-center -space-x-1">
											<span class="w-4 h-4 rounded-full border border-zinc-700" style="background: {st.palette.bg}"></span>
											<span class="w-4 h-4 rounded-full border border-zinc-700" style="background: {st.palette.accent}"></span>
											<span class="w-4 h-4 rounded-full border border-zinc-700" style="background: {st.palette.ink}"></span>
										</div>
									</div>
									<p class="text-[11px] text-zinc-400 leading-snug">{st.description}</p>
								</button>
							{/each}
						</div>
					</div>

					<!-- Aspect & Parameters -->
					<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
						<label class="space-y-1.5 text-xs">
							<span class="text-zinc-400 font-medium">Format</span>
							<select bind:value={aspect} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs">
								<option value="4:5">Portrait 4:5 (1080×1350)</option>
								<option value="1:1">Square 1:1 (1080×1080)</option>
							</select>
						</label>
						<label class="space-y-1.5 text-xs">
							<span class="text-zinc-400 font-medium">Jumlah Slide</span>
							<input
								type="number"
								min="3"
								max="15"
								bind:value={slideCount}
								class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs"
							/>
						</label>
						<label class="space-y-1.5 text-xs">
							<span class="text-zinc-400 font-medium">Objective</span>
							<select bind:value={objective} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs">
								<option value="education">Edukasi</option>
								<option value="awareness">Awareness</option>
								<option value="engagement">Engagement</option>
								<option value="leads">Leads</option>
								<option value="sales">Penjualan</option>
							</select>
						</label>
						<label class="space-y-1.5 text-xs">
							<span class="text-zinc-400 font-medium">Content Pillar</span>
							<select
								bind:value={selectedPillarId}
								onchange={() => {
									const p = pillars.find((x) => x.id === selectedPillarId);
									if (p && !topic.trim()) topic = p.name;
								}}
								class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs"
							>
								<option value="">Tanpa pillar</option>
								{#each pillars as p (p.id)}
									<option value={p.id}>{p.name}</option>
								{/each}
							</select>
						</label>
					</div>

					<div class="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-zinc-800/80">
						<label class="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
							<input type="checkbox" bind:checked={includeCaption} class="rounded accent-indigo-500" />
							Sertakan caption & hashtag Instagram
						</label>

						<button
							type="button"
							disabled={busy || topic.trim().length < 2}
							onclick={handleGenerateOutline}
							class="px-6 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition"
						>
							{busy ? 'Menyusun storyline...' : 'Generate Storyline & Hook →'}
						</button>
					</div>
				</div>
			</section>

			<!-- Right Rail: Library + Intelligence -->
			<aside class="lg:col-span-4 space-y-5">
				<div class="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-5 space-y-3">
					<div class="flex items-center justify-between">
						<h2 class="text-xs font-bold uppercase tracking-wider text-zinc-400">Content Library</h2>
						<span class="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">{drafts.length}</span>
					</div>
					{#if drafts.length === 0}
						<p class="text-xs text-zinc-500 py-4 text-center border border-dashed border-zinc-800 rounded-xl">
							Belum ada draft tersimpan.
						</p>
					{:else}
						<div class="space-y-2">
							{#each drafts as d (d.id)}
								<div class="p-3 rounded-xl bg-zinc-950 border border-zinc-800/80 hover:border-zinc-700 flex items-center justify-between gap-2 transition">
									<button type="button" onclick={() => openDraft(d)} class="text-left flex-1 min-w-0">
										<div class="text-xs font-semibold text-zinc-100 truncate">{d.title}</div>
										<div class="text-[11px] text-zinc-500 mt-0.5">
											{d.slides.length} slide · {d.aspect} · rev {d.revision}
										</div>
									</button>
									<button
										type="button"
										onclick={() => removeDraft(d.id)}
										class="text-[11px] text-zinc-500 hover:text-red-400 px-2 py-1 rounded-md hover:bg-red-500/10"
									>
										Hapus
									</button>
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<div class="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-5 space-y-3">
					<h2 class="text-xs font-bold uppercase tracking-wider text-zinc-400">Rekomendasi Performa</h2>
					{#if recommendations.length === 0}
						<p class="text-xs text-zinc-500">
							Masukkan metrik performa pasca-publikasi di editor untuk melihat saran konten berbasis data nyata.
						</p>
					{:else}
						{#each recommendations as r (r.sourceCarouselId)}
							<div class="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs space-y-1">
								<div class="text-zinc-200">{r.suggestion}</div>
								{#if r.sampleWarning}
									<div class="text-[11px] text-amber-400">{r.sampleWarning}</div>
								{/if}
							</div>
						{/each}
					{/if}
				</div>

				{#if calendarEntries.length > 0}
					<div class="bg-zinc-900/50 border border-zinc-800/80 rounded-2xl p-5 space-y-2.5">
						<h2 class="text-xs font-bold uppercase tracking-wider text-zinc-400">
							Content Calendar ({calendarEntries.length})
						</h2>
						{#each calendarEntries.slice(0, 5) as c (c.id)}
							<div class="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
								<div class="font-medium truncate">{c.carouselTitle}</div>
								<div class="text-[11px] text-zinc-500">{new Date(c.scheduledFor).toLocaleString('id-ID')}</div>
							</div>
						{/each}
					</div>
				{/if}
			</aside>
		</main>

	<!-- STEP 2: OUTLINE APPROVAL -->
	{:else if view === 'outline' && outline}
		<main class="max-w-3xl w-full mx-auto px-5 py-10 space-y-6">
			<div class="flex items-center justify-between">
				<div>
					<h1 class="text-2xl font-extrabold tracking-tight">Review Storyline & Hook</h1>
					<p class="text-xs text-zinc-400 mt-1">Sesuaikan alur sebelum AI men-generate desain slide.</p>
				</div>
				<button type="button" onclick={() => (view = 'setup')} class="text-xs px-3 py-1.5 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900">
					← Kembali
				</button>
			</div>

			<div class="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-6 space-y-5 shadow-xl">
				<label class="block space-y-1.5 text-xs">
					<span class="text-zinc-400 font-medium">Judul Carousel</span>
					<input bind:value={outline.carouselTitle} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-sm font-semibold" />
				</label>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
					<label class="block space-y-1.5 text-xs">
						<span class="text-zinc-400 font-medium">Angle</span>
						<input bind:value={outline.angle} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs" />
					</label>
					<label class="block space-y-1.5 text-xs">
						<span class="text-zinc-400 font-medium">Hook (Slide 1)</span>
						<input bind:value={outline.hook} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs" />
					</label>
				</div>

				<div class="space-y-2">
					<div class="text-xs font-semibold text-zinc-300">Storyline ({outline.slides.length} slide)</div>
					{#each outline.slides as s, i}
						<div class="grid grid-cols-12 gap-3 items-center bg-zinc-950 p-3 rounded-xl border border-zinc-800/80">
							<span class="col-span-1 text-xs font-mono font-bold text-indigo-400">#{i + 1}</span>
							<input
								bind:value={s.title}
								class="col-span-5 bg-transparent border-b border-zinc-800 focus:border-indigo-500 text-xs font-medium py-1 outline-none"
							/>
							<input
								bind:value={s.intent}
								class="col-span-6 bg-transparent border-b border-zinc-800 focus:border-indigo-500 text-xs text-zinc-400 py-1 outline-none"
							/>
						</div>
					{/each}
				</div>

				<label class="block space-y-1.5 text-xs">
					<span class="text-zinc-400 font-medium">CTA (Slide Terakhir)</span>
					<input bind:value={outline.cta} class="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-2.5 text-xs" />
				</label>

				<button
					type="button"
					disabled={busy}
					onclick={handleGenerateCarousel}
					class="w-full py-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition"
				>
					{busy ? 'Membangun copy & desain...' : 'Setujui & Generate Desain Carousel →'}
				</button>
			</div>
		</main>

	<!-- STEP 3-4: PRO STUDIO EDITOR -->
	{:else if view === 'editor' && doc && activeSlide}
		<div class="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
			<!-- Left Rail: Clean Slide Filmstrip -->
			<aside class="lg:col-span-2 border-r border-zinc-800/80 p-3 overflow-y-auto space-y-3 bg-zinc-950">
				<div class="flex items-center justify-between px-1">
					<span class="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Slides ({doc.slides.length})</span>
					<button
						type="button"
						onclick={() => doc && activeSlide && commitDoc(duplicateSlide(doc, activeSlide.id))}
						class="text-[11px] px-2 py-1 rounded-md bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-200"
					>
						+ Duplikat
					</button>
				</div>

				<div class="space-y-2.5">
					{#each doc.slides as s, idx (s.id)}
						<div
							class="group relative p-2 rounded-xl border transition {s.id === activeSlide.id
								? 'border-indigo-500 bg-indigo-500/10'
								: 'border-zinc-800/80 bg-zinc-900/40 hover:border-zinc-700'}"
						>
							<button
								type="button"
								onclick={() => {
									activeSlideId = s.id;
									selectedElementId = null;
								}}
								class="w-full flex items-center gap-2.5 text-left"
							>
								<div class="rounded-md overflow-hidden border border-zinc-800 shrink-0 shadow">
									<SlideView slide={s} aspect={doc.aspect} scale={0.068} />
								</div>
								<div class="min-w-0 flex-1">
									<div class="text-xs font-semibold text-zinc-100">Slide {idx + 1}</div>
									<div class="text-[10px] uppercase tracking-wider text-zinc-500 mt-0.5">{s.layoutId}</div>
								</div>
							</button>

							<div class="flex gap-1 mt-2 justify-end opacity-60 group-hover:opacity-100 transition">
								<button
									type="button"
									onclick={() => doc && commitDoc(reorderSlide(doc, s.id, 'up'))}
									disabled={idx === 0}
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-25"
								>
									↑
								</button>
								<button
									type="button"
									onclick={() => doc && commitDoc(reorderSlide(doc, s.id, 'down'))}
									disabled={idx === doc.slides.length - 1}
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-25"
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
									class="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-25"
								>
									✕
								</button>
							</div>
						</div>
					{/each}
				</div>
			</aside>

			<!-- Center: Studio Dot-Grid Canvas -->
			<main class="lg:col-span-7 studio-grid p-5 flex flex-col items-center justify-between gap-4 overflow-auto">
				<!-- Floating Top Toolbar -->
				<div class="flex flex-wrap items-center justify-center gap-1.5 bg-zinc-950/90 backdrop-blur border border-zinc-800/90 rounded-xl px-3 py-2 shadow-xl text-xs">
					<select
						value={doc.styleSetId}
						onchange={(e) => doc && commitDoc(applyStyleSet(doc, e.currentTarget.value))}
						class="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs"
					>
						{#each STYLE_SETS as st}
							<option value={st.id}>{st.name}</option>
						{/each}
					</select>

					<select
						value={activeSlide.layoutId}
						onchange={(e) =>
							doc && activeSlide && commitDoc(switchSlideLayout(doc, activeSlide.id, e.currentTarget.value as LayoutId))}
						class="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs"
					>
						<option value="cover">Layout: Cover</option>
						<option value="statement">Layout: Statement</option>
						<option value="list">Layout: List</option>
						<option value="quote">Layout: Quote</option>
						<option value="cta">Layout: CTA</option>
					</select>

					<select
						value={doc.aspect}
						onchange={(e) => doc && commitDoc(changeAspect(doc, e.currentTarget.value as Aspect))}
						class="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs"
					>
						<option value="4:5">4:5 Portrait</option>
						<option value="1:1">1:1 Square</option>
					</select>

					<div class="h-4 w-px bg-zinc-800 mx-1"></div>

					<button type="button" onclick={handleAddText} class="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800">
						+ Teks
					</button>
					<button
						type="button"
						onclick={() => {
							if (!doc || !activeSlide) return;
							const id = uid('el');
							commitDoc(
								addSlideElement(doc, activeSlide.id, {
									id,
									type: 'shape',
									shape: 'rect',
									x: 120,
									y: 420,
									w: 240,
									h: 120,
									z: 8,
									fill: '#4f46e5',
									radius: 16
								})
							);
							selectedElementId = id;
						}}
						class="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800"
					>
						+ Shape
					</button>
					<label class="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 cursor-pointer">
						+ Gambar
						<input type="file" accept="image/*" onchange={handleUploadImage} class="hidden" />
					</label>

					<div class="h-4 w-px bg-zinc-800 mx-1"></div>

					<button
						type="button"
						disabled={busy}
						onclick={handleRegenerateActiveSlide}
						class="px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-40 font-medium"
					>
						{busy ? '...' : '↻ Regenerate Slide'}
					</button>
				</div>

				<!-- Centered Canvas -->
				<div class="rounded-xl overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.75)] ring-1 ring-white/10">
					<SlideView
						slide={activeSlide}
						aspect={doc.aspect}
						scale={canvasZoom}
						interactive={true}
						{selectedElementId}
						onSelectElement={(id) => (selectedElementId = id)}
						onMoveElement={(id, x, y) =>
							doc && activeSlide && commitDoc(updateSlideElement(doc, activeSlide.id, id, (el) => ({ ...el, x, y })))}
						onResizeElement={(id, w, h) =>
							doc && activeSlide && commitDoc(updateSlideElement(doc, activeSlide.id, id, (el) => ({ ...el, w, h })))}
					/>
				</div>

				<!-- Bottom Zoom & Shortcuts Bar -->
				<div class="flex items-center gap-3 text-[11px] text-zinc-500 bg-zinc-950/80 border border-zinc-800/80 rounded-full px-4 py-1.5">
					<span>Drag objek · Tarik sudut untuk resize · Arrow keys untuk geser</span>
					<div class="h-3 w-px bg-zinc-800"></div>
					<div class="flex items-center gap-1">
						<button type="button" onclick={() => (canvasZoom = Math.max(0.28, Number((canvasZoom - 0.06).toFixed(2))))} class="px-1.5 hover:text-white">−</button>
						<span class="font-mono text-zinc-300">{Math.round(canvasZoom * 100)}%</span>
						<button type="button" onclick={() => (canvasZoom = Math.min(0.62, Number((canvasZoom + 0.06).toFixed(2))))} class="px-1.5 hover:text-white">+</button>
					</div>
				</div>
			</main>

			<!-- Right Rail: Clean Grouped Inspector -->
			<aside class="lg:col-span-3 border-l border-zinc-800/80 p-4 overflow-y-auto space-y-5 bg-zinc-950">
				{#if selectedElement}
					<div class="flex items-center justify-between pb-3 border-b border-zinc-800/80">
						<span class="text-xs font-bold uppercase tracking-wider text-zinc-300">
							{selectedElement.type} Properties
						</span>
						<button
							type="button"
							onclick={() => {
								if (!doc || !activeSlide || !selectedElementId) return;
								commitDoc(removeSlideElement(doc, activeSlide.id, selectedElementId));
								selectedElementId = null;
							}}
							class="text-xs px-2 py-1 rounded-md text-red-400 hover:bg-red-500/10"
						>
							Hapus
						</button>
					</div>

					{#if selectedElement.type === 'text'}
						<div class="space-y-3">
							<label class="block space-y-1.5 text-xs">
								<span class="text-zinc-400 font-medium">Konten Teks</span>
								<textarea
									rows="4"
									value={selectedElement.text}
									oninput={(e) =>
										patchSelected((el) => (el.type === 'text' ? { ...el, text: e.currentTarget.value } : el))}
									class="w-full rounded-xl bg-zinc-900 border border-zinc-800 focus:border-indigo-500 p-2.5 text-xs outline-none"
								></textarea>
							</label>

							<div class="grid grid-cols-2 gap-2.5">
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
										class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2 text-xs"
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
										class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2 text-xs"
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
										class="w-full h-9 rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 cursor-pointer"
									/>
								</label>

								<div class="space-y-1 text-xs">
									<span class="text-zinc-400">Rata Teks</span>
									<div class="grid grid-cols-3 gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-1">
										{#each ['left', 'center', 'right'] as al}
											<button
												type="button"
												onclick={() =>
													patchSelected((el) =>
														el.type === 'text'
															? { ...el, style: { ...el.style, align: al as 'left' | 'center' | 'right' } }
															: el
													)}
												class="py-1 rounded text-[11px] capitalize {selectedElement.style.align === al
													? 'bg-indigo-600 text-white'
													: 'text-zinc-400 hover:text-white'}"
											>
												{al === 'left' ? 'L' : al === 'center' ? 'C' : 'R'}
											</button>
										{/each}
									</div>
								</div>
							</div>
						</div>
					{/if}

					<div class="pt-4 border-t border-zinc-800/80 space-y-2">
						<span class="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Posisi & Ukuran</span>
						<div class="grid grid-cols-2 gap-2">
							<label class="space-y-1 text-xs">
								<span class="text-zinc-500">X</span>
								<input
									type="number"
									value={selectedElement.x}
									oninput={(e) => patchSelected((el) => ({ ...el, x: Number(e.currentTarget.value) || 0 }))}
									class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 text-xs font-mono"
								/>
							</label>
							<label class="space-y-1 text-xs">
								<span class="text-zinc-500">Y</span>
								<input
									type="number"
									value={selectedElement.y}
									oninput={(e) => patchSelected((el) => ({ ...el, y: Number(e.currentTarget.value) || 0 }))}
									class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 text-xs font-mono"
								/>
							</label>
							<label class="space-y-1 text-xs">
								<span class="text-zinc-500">W</span>
								<input
									type="number"
									value={selectedElement.w}
									oninput={(e) =>
										patchSelected((el) => ({ ...el, w: Math.max(20, Number(e.currentTarget.value) || 20) }))}
									class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 text-xs font-mono"
								/>
							</label>
							<label class="space-y-1 text-xs">
								<span class="text-zinc-500">H</span>
								<input
									type="number"
									value={selectedElement.h}
									oninput={(e) =>
										patchSelected((el) => ({ ...el, h: Math.max(20, Number(e.currentTarget.value) || 20) }))}
									class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-1.5 text-xs font-mono"
								/>
							</label>
						</div>
					</div>
				{:else}
					<div class="space-y-4">
						<h3 class="text-xs font-bold uppercase tracking-wider text-zinc-400">Slide Background</h3>
						<label class="block space-y-1.5 text-xs">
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
								class="w-full h-10 rounded-xl bg-zinc-900 border border-zinc-800 p-0.5 cursor-pointer"
							/>
						</label>

						{#if doc.caption}
							<div class="pt-4 border-t border-zinc-800/80 space-y-2">
								<h3 class="text-xs font-bold uppercase tracking-wider text-zinc-400">Caption & Hashtag</h3>
								<textarea
									rows="6"
									value={doc.caption}
									oninput={(e) => doc && commitDoc({ ...doc, caption: e.currentTarget.value })}
									class="w-full rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 text-xs outline-none"
								></textarea>
								{#if doc.hashtags?.length}
									<div class="text-[11px] text-indigo-300 break-words">{doc.hashtags.join(' ')}</div>
								{/if}
							</div>
						{/if}
					</div>
				{/if}
			</aside>
		</div>
	{/if}
</div>

<!-- STEP 5: PREVIEW-BEFORE-EXPORT MODAL -->
{#if showExportModal && doc}
	{@const dims = getDimensions(doc.aspect)}
	<div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
		<div class="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
			<div class="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
				<div>
					<h2 class="text-sm font-bold">Preview & Export Carousel</h2>
					<p class="text-xs text-zinc-400 mt-0.5">
						{ASPECT_DIMENSIONS[doc.aspect].label} · Tepat {dims.width}×{dims.height} px
					</p>
				</div>
				<button type="button" onclick={() => (showExportModal = false)} class="text-xs px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white">
					Tutup ✕
				</button>
			</div>

			<div class="p-6 overflow-x-auto flex gap-4 studio-grid">
				{#each doc.slides as s, i (s.id)}
					<div class="shrink-0 space-y-1.5">
						<div class="text-[11px] text-zinc-400 font-mono">Slide {i + 1}</div>
						<div class="rounded-lg overflow-hidden ring-1 ring-white/10 shadow-xl">
							<SlideView slide={s} aspect={doc.aspect} scale={0.22} />
						</div>
					</div>
				{/each}
			</div>

			<div class="px-6 py-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3 bg-zinc-950">
				<div class="flex items-center gap-1.5 text-xs">
					{#each [
						{ id: 'zip', label: 'ZIP (Semua PNG)' },
						{ id: 'pdf', label: 'PDF' },
						{ id: 'png', label: 'PNG (Aktif)' },
						{ id: 'jpg', label: 'JPG (Aktif)' }
					] as opt}
						<button
							type="button"
							onclick={() => (exportFormat = opt.id as typeof exportFormat)}
							class="px-3 py-1.5 rounded-lg border font-medium transition {exportFormat === opt.id
								? 'bg-indigo-600 border-indigo-500 text-white'
								: 'border-zinc-800 text-zinc-300 hover:bg-zinc-900'}"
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
						class="px-5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25"
					>
						{exporting ? 'Mengekspor...' : 'Unduh Sekarang'}
					</button>
				</div>
			</div>
		</div>
	</div>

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

<!-- BRAND KIT, CALENDAR & ANALYTICS MODAL -->
{#if showBrandKitModal && doc}
	<div class="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
		<div class="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
			<div class="flex items-center justify-between">
				<h2 class="text-sm font-bold">Brand Kit, Jadwal & Performa</h2>
				<button type="button" onclick={() => (showBrandKitModal = false)} class="text-xs px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white">
					Tutup ✕
				</button>
			</div>

			<div class="space-y-3">
				<div class="text-xs font-semibold text-zinc-300">Brand Kit (WCAG AA Checked)</div>
				<div class="grid grid-cols-3 gap-3 text-xs">
					<label class="space-y-1">
						<span class="text-zinc-400">Background</span>
						<input type="color" bind:value={brandKit.backgroundColor} class="w-full h-9 rounded-lg bg-zinc-900 border border-zinc-800" />
					</label>
					<label class="space-y-1">
						<span class="text-zinc-400">Teks</span>
						<input type="color" bind:value={brandKit.textColor} class="w-full h-9 rounded-lg bg-zinc-900 border border-zinc-800" />
					</label>
					<label class="space-y-1">
						<span class="text-zinc-400">Aksen</span>
						<input type="color" bind:value={brandKit.accentColor} class="w-full h-9 rounded-lg bg-zinc-900 border border-zinc-800" />
					</label>
				</div>
				{#if brandContrast.warning}
					<div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5">
						{brandContrast.warning}
					</div>
				{:else}
					<div class="text-xs text-emerald-300">✓ Kontras WCAG AA lulus ({brandContrast.textOnBg}:1).</div>
				{/if}
				<div class="flex gap-2">
					<button
						type="button"
						onclick={() => {
							if (!doc) return;
							saveBrandKit(brandKit);
							commitDoc(applyBrandKit(doc, brandKit));
						}}
						class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
					>
						Terapkan Brand Kit
					</button>
					<button
						type="button"
						onclick={() => doc && commitDoc(applyBrandKit(doc, null))}
						class="px-3.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-xs"
					>
						Tanpa Brand Kit
					</button>
				</div>
			</div>

			<div class="pt-4 border-t border-zinc-800 space-y-2 text-xs">
				<div class="font-semibold text-zinc-300">Jadwalkan ke Content Calendar</div>
				<div class="flex gap-2">
					<input type="datetime-local" bind:value={scheduleDate} class="flex-1 rounded-lg bg-zinc-900 border border-zinc-800 p-2" />
					<button
						type="button"
						onclick={() => {
							if (!doc || !scheduleDate) return;
							const res = scheduleCarousel({
								existing: calendarEntries,
								carouselId: doc.id,
								carouselTitle: doc.title,
								scheduledFor: scheduleDate,
								scheduledRevision: doc.revision
							});
							if (!res.ok) scheduleMessage = res.error;
							else {
								calendarEntries = res.entries;
								saveCalendar(res.entries);
								scheduleMessage = 'Berhasil dijadwalkan!';
							}
						}}
						class="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 font-medium"
					>
						Jadwalkan
					</button>
				</div>
				{#if scheduleMessage}
					<div class="text-indigo-300">{scheduleMessage}</div>
				{/if}
			</div>

			<div class="pt-4 border-t border-zinc-800 space-y-2 text-xs">
				<div class="font-semibold text-zinc-300">Input Performa Pasca-Publikasi</div>
				<div class="grid grid-cols-3 gap-2">
					<label class="space-y-1">
						<span class="text-zinc-400">Reach</span>
						<input type="number" min="0" bind:value={perfReach} class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2" />
					</label>
					<label class="space-y-1">
						<span class="text-zinc-400">Likes</span>
						<input type="number" min="0" bind:value={perfLikes} class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2" />
					</label>
					<label class="space-y-1">
						<span class="text-zinc-400">Saves</span>
						<input type="number" min="0" bind:value={perfSaves} class="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2" />
					</label>
				</div>
				<button
					type="button"
					onclick={() => {
						if (!doc || perfReach <= 0) return;
						const next: PerformanceLog[] = [
							{
								id: uid('perf'),
								carouselId: doc.id,
								carouselTitle: doc.title,
								publishedAt: new Date().toISOString(),
								reach: perfReach,
								likes: perfLikes,
								comments: 0,
								saves: perfSaves,
								shares: 0
							},
							...perfLogs
						];
						perfLogs = next;
						savePerformanceLogs(next);
						scheduleMessage = 'Metrik performa tersimpan untuk rekomendasi AI.';
					}}
					class="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 font-medium"
				>
					Simpan Metrik
				</button>
			</div>
		</div>
	</div>
{/if}
