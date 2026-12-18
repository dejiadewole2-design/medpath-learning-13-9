/* MedPath Learning 14.3.9 — isolated visual-studio controller.
 * Loaded after the authenticated API client so the image studio remains interactive
 * even if an unrelated workspace initialiser fails. All provider credentials stay server-side.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const safeHttps = value => {
    try { const url = new URL(String(value || '')); return url.protocol === 'https:' ? url.href : ''; }
    catch { return ''; }
  };
  const programme = () => String(localStorage.getItem('medpath.selectedProgramme') || '').trim();
  const level = () => String(localStorage.getItem('medpath.selectedLevel') || '100 Level').trim();
  const programmeName = () => String(localStorage.getItem('medpath.selectedProgrammeName') || programme() || 'MedPath programme');
  const status = message => { const el = $('diagramAiStatus'); if (el) el.textContent = message || ''; };
  const setBusy = busy => {
    ['runVisualRequest', 'searchVisualRequest'].forEach(id => { const b = $(id); if (b) b.disabled = !!busy; });
  };
  async function api(path, body, timeout = 65000) {
    if (typeof window.medpathApiFetch !== 'function') throw new Error('MedPath secure connection is still starting. Please wait a moment and try again.');
    const options = { method: body === undefined ? 'GET' : 'POST', headers: {}, signal: AbortSignal.timeout(timeout), cache: 'no-store' };
    if (body !== undefined) { options.headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(body); }
    const response = await window.medpathApiFetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `MedPath visual service returned HTTP ${response.status}.`);
    return data;
  }
  function authReady() {
    if (!navigator.onLine) throw new Error('Connect to the internet to use image search and generation. Your saved study materials remain available offline.');
    if (!window.medpathAuthSession?.()?.access_token) throw new Error('Sign in to your existing MedPath account to use the online image studio.');
    if (!programme()) throw new Error('Select your programme before using the image studio.');
  }
  async function refreshImageStatus() {
    try {
      authReady();
      const data = await api('/api/diagrams/image-status', undefined, 15000);
      if (data.configured) status(`Image generation is ready · ${data.model} · Cloudflare Free allocation only.`);
      else status(`Image generation is not available yet: ${data.reason || 'The existing Cloudflare Free-plan configuration needs attention.'}`);
      return data;
    } catch (error) {
      status(error.message || 'Image-generation status is temporarily unavailable.');
      return null;
    }
  }
  let askPanelCounter = 0;
  function askPanel(context) {
    const questionId = `visualTutorQuestion_${++askPanelCounter}`;
    const encoded = encodeURIComponent(JSON.stringify(context)).replace(/'/g, '%27');
    return `<div class="card" style="margin-top:12px"><h4>Ask the AI Tutor about this visual</h4><label class="muted" for="${questionId}">Ask about a label, structure, arrow, mechanism or concept connection</label><textarea id="${questionId}" rows="2" maxlength="1200" placeholder="e.g. Why does increased cardiac output raise blood pressure?"></textarea><button type="button" class="primary" data-visual-tutor-ask data-question-id="${questionId}" data-visual-context="${encoded}">Ask AI Tutor</button><p class="muted" id="visualTutorAskStatus" role="status"></p></div>`;
  }
  function sendVisualQuestion(button) {
    const questionBox = document.getElementById(button.dataset.questionId || '');
    const question = questionBox?.value.trim();
    if (!question) { const s=button.parentElement?.querySelector('[role="status"]'); if(s)s.textContent='Enter a question about this visual first.'; return; }
    let context={}; try { context=JSON.parse(decodeURIComponent(button.dataset.visualContext||'%7B%7D')); } catch {}
    const prompt = `I am asking about a visual created or selected in MedPath Image Studio. Use this visual context when answering. Explain the relevant structures, labels, arrows, relationships and mechanisms accurately; distinguish what the visual actually shows from any inference, and correct any possible simplification. Visual context: ${JSON.stringify(context)}\n\nMy question: ${question}`;
    document.querySelector('[data-page="tutor"]')?.click();
    const tutor=$('tutorPrompt');
    if(tutor){ tutor.value=prompt; tutor.dispatchEvent(new Event('input',{bubbles:true})); tutor.focus(); $('tutorSend')?.click(); }
  }
  function renderImage(image, prompt, annotations, annotationFailure, unplacedLabels) {
    const validMime = ['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType) ? image.mimeType : 'image/jpeg';
    const overlay = annotations.length ? `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label="Labels and leader arrows integrated directly onto the generated illustration" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"><defs><marker id="mpVisualArrow" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto"><path d="M0 0 L7 3 L0 6" fill="#111827"/></marker></defs>${annotations.map(a => {
      const ax = Number(a.anchor?.x), ay = Number(a.anchor?.y), lx = Number(a.labelPosition?.x), ly = Number(a.labelPosition?.y);
      const label = escapeHTML(a.label), width = Math.max(110, Math.min(250, String(a.label).length * 11 + 24));
      const x = Math.max(width / 2 + 6, Math.min(994 - width / 2, lx)), y = Math.max(22, Math.min(978, ly));
      return `<g><path d="M ${x} ${y} L ${ax} ${ay}" fill="none" stroke="#111827" stroke-width="3.5" marker-end="url(#mpVisualArrow)"/><circle cx="${ax}" cy="${ay}" r="6" fill="#facc15" stroke="#111827" stroke-width="2.5"/><rect x="${Math.max(2, Math.min(998 - width, x - width / 2))}" y="${y - 20}" width="${width}" height="40" rx="7" fill="#fff" fill-opacity=".97" stroke="#111827" stroke-width="2"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-family="Arial,sans-serif" font-size="19" font-weight="700" fill="#111827" textLength="${Math.max(85, width - 16)}" lengthAdjust="spacingAndGlyphs">${label}</text></g>`;
    }).join('')}</svg>` : '';
    const dataUrl = `data:${validMime};base64,${image.imageBase64}`;
    return `<article class="card"><div class="row" style="justify-content:space-between"><h3>Generated scientific illustration</h3><span class="pill">ONE COMPOSITE IMAGE</span></div><div style="position:relative;width:100%;max-width:900px;margin:auto;background:#fff;border-radius:12px;overflow:hidden"><img alt="AI-generated scientific illustration for ${escapeHTML(prompt)}" src="${dataUrl}" style="display:block;width:100%;height:auto;object-fit:contain">${overlay}</div><p class="muted">${annotations.length ? 'Labels and leader arrows are integrated directly onto this same image. Verify exact structures against an approved atlas or course reference.' : 'Image generated successfully. No labels were placed because exact target positions were not confidently established.'}</p>${annotationFailure ? `<div class="notice">${escapeHTML(annotationFailure)} No guessed arrows or labels were added.</div>` : ''}${unplacedLabels?.length ? `<p class="muted">Labels omitted because their exact targets were not confidently visible: ${unplacedLabels.map(escapeHTML).join(' · ')}</p>` : ''}<a class="primary" style="display:inline-block;text-decoration:none" href="${dataUrl}" download="MedPath-scientific-illustration.${validMime === 'image/png' ? 'png' : validMime === 'image/webp' ? 'webp' : 'jpg'}">Save image</a>${askPanel({kind:"generated-image",prompt,annotations:annotations.map(a=>a.label),note:"Generated image; labels are included only after spatial localization validation."})}</article>`;
  }
  function renderStructuredDiagram(data) {
    if (!data?.diagram || !window.MedPathDiagramRenderer) return '';
    const svg = window.MedPathDiagramRenderer.renderDiagram(data.diagram);
    return `<article class="card"><div class="row" style="justify-content:space-between"><h3>${escapeHTML(data.diagram.title)}</h3><span class="pill">LABELLED TEACHING DIAGRAM</span></div><p>${escapeHTML(data.diagram.description || '')}</p><div style="overflow:auto;border:1px solid var(--line);border-radius:14px;padding:12px">${svg}</div><p class="muted">${escapeHTML(data.diagram.limitations || 'AI-generated teaching diagram; verify against approved course references.')}</p><button type="button" class="primary" id="explainGeneratedDiagram">Ask the programme AI Tutor to explain this visual</button>${askPanel({kind:"structured-diagram",diagram:data.diagram,programme:programmeName(),level:level()})}</article>`;
  }
  async function generateImage() {
    const prompt = $('diagramUnifiedPrompt')?.value.trim() || '';
    if (prompt.length < 2) throw new Error('Describe the scientific image you want to generate.');
    authReady();
    setBusy(true);
    $('diagramSearchResults').innerHTML = '';
    $('diagramAiResult').classList.add('hidden');
    status('Preparing the photorealistic image and its scientific label content in parallel…');
    const course = $('tutorCourse');
    const common = {
      programme: programme(), level: level(), course: course?.value || '',
      semester: course?.selectedOptions?.[0]?.dataset?.semester || '', topic: prompt,
      diagramType: $('diagramType')?.value || 'concept-map',
      courseOutline: $('diagramCourseOutline')?.value.trim() || ''
    };
    try {
      const [diagramResult, imageResult] = await Promise.allSettled([
        api('/api/diagrams/generate', common, 85000),
        api('/api/diagrams/generate-image', { programme: common.programme, level: common.level, topic: prompt }, 70000)
      ]);
      const box = $('diagramAiResult');
      box.classList.remove('hidden');
      if (diagramResult.status === 'rejected' && imageResult.status === 'rejected') {
        throw new Error(`Image generation: ${imageResult.reason?.message || 'unavailable'}. Teaching labels: ${diagramResult.reason?.message || 'unavailable'}.`);
      }
      let markup = '';
      if (imageResult.status === 'fulfilled') {
        const image = imageResult.value;
        let annotationData = null, annotationFailure = '';
        if (diagramResult.status === 'fulfilled') {
          const labels = [...(diagramResult.value.diagram.nodes || []).map(n => n.label), ...(diagramResult.value.diagram.edges || []).map(e => e.label)]
            .map(x => String(x || '').trim()).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 20);
          if (labels.length) {
            status('The image is ready. Locating each label on the exact visible structure…');
            try {
              annotationData = await api('/api/diagrams/annotate-image', {
                programme: common.programme, level: common.level, topic: prompt,
                mimeType: image.mimeType, imageBase64: image.imageBase64, labels
              }, 50000);
            } catch (error) { annotationFailure = error.message || 'Exact label placement was unavailable.'; }
          }
        } else annotationFailure = 'The image was generated, but the structured teaching-label request failed.';
        markup += renderImage(image, prompt, annotationData?.annotations || [], annotationFailure, annotationData?.unplacedLabels || []);
      } else {
        markup += `<div class="notice"><b>Photorealistic image generation did not complete.</b><br>${escapeHTML(imageResult.reason?.message || 'The image provider is unavailable.')}</div>`;
      }
      if (diagramResult.status === 'fulfilled') {
        markup += renderStructuredDiagram(diagramResult.value);
      }
      box.innerHTML = markup;
      $('explainGeneratedDiagram')?.addEventListener('click', () => {
        const d = diagramResult.status === 'fulfilled' ? diagramResult.value.diagram : null;
        const promptText = d ? `Explain this ${programmeName()} visual for ${level()}: ${d.title}. Explain every node, arrow, relationship, limitation and relevant examination point. Diagram details: ${JSON.stringify(d)}` : `Explain the generated scientific illustration: ${prompt}`;
        document.querySelector('[data-page="tutor"]')?.click();
        const tutor = $('tutorPrompt'); if (tutor) { tutor.value = promptText; tutor.dispatchEvent(new Event('input', { bubbles: true })); tutor.focus(); }
      });
      if (imageResult.status === 'fulfilled') status('Image generation completed. The image is displayed above; any confidently located labels are integrated directly onto that same image.');
      else status('A labelled teaching diagram is available, but the photorealistic image request failed. See the reason above.');
    } finally { setBusy(false); }
  }
  async function searchImages() {
    const prompt = $('diagramUnifiedPrompt')?.value.trim() || '';
    if (prompt.length < 2) throw new Error('Enter the subject or image you want to find.');
    authReady(); setBusy(true); $('diagramAiResult').classList.add('hidden'); $('diagramSearchResults').innerHTML = '';
    status('Searching approved educational image sources…');
    try {
      const data = await api('/api/diagrams/search', { programme: programme(), query: prompt, limit: 8 }, 40000);
      const images = (data.images || []).map(item => {
        const source = safeHttps(item.sourceUrl), thumb = safeHttps(item.thumbnailUrl), licence = safeHttps(item.licenseUrl);
        return `<article class="card"><strong>${escapeHTML(item.title)}</strong><p class="muted">${escapeHTML(item.repository)} · ${escapeHTML(item.license || 'Licence details at source')}</p>${thumb ? `<a href="${source || thumb}" target="_blank" rel="noopener noreferrer"><img src="${thumb}" alt="${escapeHTML(item.title)}" loading="lazy" style="max-width:100%;max-height:260px;object-fit:contain"></a>` : ''}<p>${escapeHTML(item.description || '')}</p><p class="muted">Attribution: ${escapeHTML(item.attribution || 'See source page')}</p>${source ? `<a href="${source}" target="_blank" rel="noopener noreferrer">Open original source</a>` : ''}${licence ? ` · <a href="${licence}" target="_blank" rel="noopener noreferrer">Licence</a>` : ''}${askPanel({kind:"searched-image",title:item.title,description:item.description,sourceUrl:source,repository:item.repository,license:item.license})}</article>`;
      }).join('');
      const links = (data.repositoryLinks || []).map(link => { const url = safeHttps(link.url); return url ? `<a class="card" href="${url}" target="_blank" rel="noopener noreferrer"><b>${escapeHTML(link.name)}</b><p class="muted">${escapeHTML(link.purpose)}</p>Open repository search →</a>` : ''; }).join('');
      $('diagramSearchResults').innerHTML = images + links;
      if (images) status(`Found ${(data.images || []).length} educational image result(s). Check source and licence details before reuse.`);
      else {
        status('No suitable source image was found. You can generate a new scientific illustration using the same prompt.');
        $('diagramSearchResults').innerHTML = '<div class="notice">No source image matched this request. <button type="button" class="primary" id="generateAfterSearch">Generate an image instead</button></div>';
        $('generateAfterSearch')?.addEventListener('click', () => $('runVisualRequest')?.click());
      }
      if (data.warnings?.length) status(`${$('diagramAiStatus').textContent} ${data.warnings.join(' ')}`);
    } finally { setBusy(false); }
  }
  document.addEventListener('click', event => {
    const ask = event.target.closest?.('[data-visual-tutor-ask]');
    if (ask) { event.preventDefault(); sendVisualQuestion(ask); return; }
    const generate = event.target.closest?.('#runVisualRequest');
    const search = event.target.closest?.('#searchVisualRequest');
    const openStudio = event.target.closest?.('[data-page="medical-visuals"], [data-open-medical-visuals]');
    if (openStudio) {
      setTimeout(() => {
        const target = $('page-medical-visuals');
        // The main workspace normally performs this navigation. Recover this one
        // destination independently if an unrelated inline initialiser stopped early.
        if (target?.classList.contains('hidden')) {
          document.querySelectorAll('main > section[id^="page-"]').forEach(section => section.classList.toggle('hidden', section !== target));
          target.classList.remove('hidden');
          document.querySelectorAll('[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === 'medical-visuals'));
          if ($('title')) $('title').textContent = 'Programme Diagram & Image Studio';
          if ($('crumb')) $('crumb').textContent = `${level()} · medical visuals`;
        }
        refreshImageStatus();
      }, 0);
    }
    if (!generate && !search) return;
    event.preventDefault();
    const task = generate ? generateImage() : searchImages();
    task.catch(error => { status(error.message || 'The image request could not be completed.'); setBusy(false); });
  });
  $('diagramUnifiedPrompt')?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('runVisualRequest')?.click(); }
  });
  window.MedPathVisualStudio = Object.freeze({ refreshImageStatus, generateImage, searchImages });
})();
