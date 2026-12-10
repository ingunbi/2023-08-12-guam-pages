(() => {
  'use strict';
  const journal = window.TRAVEL_JOURNAL;
  if (!journal || !Array.isArray(journal.days) || !journal.days.length) return;
  const days = journal.days;
  const $ = (selector) => document.querySelector(selector);
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const shortDate = (value) => value.slice(5).replace('-', '.');
  const dateLabel = (value) => new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(new Date(`${value}T12:00:00`));
  const captureTime = (photo) => photo.timeLabel || (typeof photo.capturedAt === 'string' && photo.capturedAt.includes('T') ? photo.capturedAt.slice(11, 16) : '');
  const photos = days.flatMap((day) => (day.photos || []).map((photo) => ({ ...photo, date: day.date, place: day.place }))).map((photo, order) => ({ ...photo, order })).sort((a, b) => String(a.capturedAt || `${a.date}T00:00:00`).localeCompare(String(b.capturedAt || `${b.date}T00:00:00`)) || a.order - b.order);
  const photoIndices = new Map(photos.map((photo, index) => [photo.src, index]));
  const allIndices = photos.map((_, index) => index);
  const dayIndices = new Map(days.map((day) => [day.date, allIndices.filter((index) => photos[index].date === day.date)]));
  function frame(photo, large) {
    const index = photoIndices.get(photo.src);
    if (index === undefined) return '';
    return `<figure class="book-frame${large ? ' large' : ''}"><button type="button" class="book-photo" data-photo-index="${index}" aria-label="${escapeHTML(photo.alt)} — 이날의 사진 크게 보기"><img src="${escapeHTML(photo.thumb || photo.src)}" alt="${escapeHTML(photo.alt)}" width="${photo.width}" height="${photo.height}" loading="lazy" decoding="async"></button><figcaption><span>${String(index + 1).padStart(2, '0')}</span>${escapeHTML(photo.caption)}</figcaption></figure>`;
  }
  $('#book').innerHTML = days.map((day, index) => {
    const covers = (day.coverPhotos?.length ? day.coverPhotos : (day.photos || []).slice(0, 3)).map((photo) => typeof photo === 'number' ? day.photos[photo] : photo).filter(Boolean).slice(0, 3);
    return `<section class="day-column pattern-${['a', 'b', 'c', 'a'][index] || 'a'}" id="column-${day.date}" data-date="${day.date}" aria-labelledby="column-title-${index}"><header class="day-header"><p class="day-index"><span>DAY ${String(index + 1).padStart(2, '0')}</span><span>${(day.photos || []).length} FRAMES</span></p><h2><time datetime="${day.date}">${shortDate(day.date)}</time></h2><h3 id="column-title-${index}">${escapeHTML(day.title)}</h3><p class="day-route">${(day.stops || []).map(escapeHTML).join(' <span aria-hidden="true">→</span> ')}</p><button class="read-day" type="button" data-story-index="${index}" aria-label="${escapeHTML(dateLabel(day.date))} · 이날의 이야기 읽기">이날의 이야기 읽기 <span aria-hidden="true">↗</span></button></header><div class="photo-collage">${covers.map((photo, ownIndex) => frame(photo, index !== 1 && ownIndex === 0)).join('')}</div><button class="day-album-link" type="button" data-album-date="${day.date}">${shortDate(day.date)} 사진 ${(day.photos || []).length}장 모두 보기 <span aria-hidden="true">↗</span></button></section>`;
  }).join('');
  const drawer = $('#story-drawer');
  const viewer = $('#photo-dialog');
  const drawerContent = $('#drawer-content');
  let activeDay = 0;
  let drawerOpener;
  let photoOpener;
  let viewerIndices = [];
  let viewerPosition = 0;
  let filteredIndices = [...allIndices];
  let activeFilter = 'all';
  let visibleCount = 0;
  const PAGE_SIZE = 48;
  function updateLock() { document.body.classList.toggle('modal-open', drawer.open || viewer.open); }
  function markDay(index) {
    document.querySelectorAll('.day-column').forEach((column, ownIndex) => column.classList.toggle('is-current', ownIndex === index));
    document.querySelectorAll('#book .read-day').forEach((button, ownIndex) => { if (ownIndex === index) button.setAttribute('aria-current', 'date'); else button.removeAttribute('aria-current'); });
  }
  function renderStory() {
    const day = days[activeDay];
    const scenes = day.scenes || [];
    drawerContent.innerHTML = `<p class="drawer-date">DAY ${String(activeDay + 1).padStart(2, '0')} / ${String(days.length).padStart(2, '0')} · <time datetime="${day.date}">${escapeHTML(dateLabel(day.date))}</time></p><h2 id="drawer-title" tabindex="-1">${escapeHTML(day.title)}</h2><p class="drawer-place">${escapeHTML(day.place)}</p><p class="drawer-lead">${escapeHTML(day.lead)}</p><div class="drawer-story">${(day.paragraphs || []).map((paragraph) => `<p>${escapeHTML(paragraph)}</p>`).join('')}</div>${scenes.length ? `<div class="drawer-scenes"><h3>이날의 장면 메모 · ${scenes.length}</h3>${scenes.map((scene) => `<section><h4>${escapeHTML(scene.title)}</h4><p>${escapeHTML(scene.text)}</p></section>`).join('')}</div>` : ''}<button type="button" class="drawer-album text-button" data-view-day="${day.date}">이날의 사진 ${day.photos.length}장 넘겨보기 ↗</button>${day.note ? `<p class="drawer-note">${escapeHTML(day.note)}</p>` : ''}<nav class="drawer-pagination" aria-label="이전 다음 이야기"><button type="button" data-story-step="-1"${activeDay === 0 ? ' disabled' : ''}>← 이전 날짜${activeDay ? ` · ${shortDate(days[activeDay - 1].date)}` : ''}</button><button type="button" data-story-step="1"${activeDay === days.length - 1 ? ' disabled' : ''}>다음 날짜${activeDay < days.length - 1 ? ` · ${shortDate(days[activeDay + 1].date)}` : ''} →</button></nav>`;
  }
  function openStory(index, { trigger = null, history = true, focusTitle = false } = {}) {
    if (!Number.isInteger(index) || !days[index]) return;
    if (viewer.open) viewer.close();
    activeDay = index;
    drawerOpener = trigger || drawerOpener || $(`[data-story-index="${index}"]`);
    renderStory();
    markDay(index);
    if (!drawer.open) drawer.showModal();
    drawer.scrollTop = 0;
    updateLock();
    if (history && location.hash !== `#day/${days[index].date}`) window.history.pushState(null, '', `#day/${days[index].date}`);
    (focusTitle ? $('#drawer-title') : $('#story-close')).focus({ preventScroll: true });
  }
  $('#book').addEventListener('click', (event) => {
    const story = event.target.closest('[data-story-index]');
    const album = event.target.closest('[data-album-date]');
    const button = event.target.closest('[data-photo-index]');
    if (story) openStory(Number(story.dataset.storyIndex), { trigger: story });
    else if (album) { setFilter(album.dataset.albumDate); $('#archive').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); $(`[data-filter="${album.dataset.albumDate}"]`).focus({ preventScroll: true }); }
    else if (button) {
      const index = Number(button.dataset.photoIndex);
      const date = photos[index].date;
      markDay(days.findIndex((day) => day.date === date));
      openPhotos(dayIndices.get(date), index, button, `${shortDate(date)} · 이날의 사진`);
    }
  });
  drawerContent.addEventListener('click', (event) => {
    const step = event.target.closest('[data-story-step]');
    const album = event.target.closest('[data-view-day]');
    if (step) openStory(activeDay + Number(step.dataset.storyStep), { focusTitle: true });
    else if (album) { const indices = dayIndices.get(album.dataset.viewDay); openPhotos(indices, indices[0], drawerOpener, `${shortDate(album.dataset.viewDay)} · 이날의 사진`); }
  });
  $('#story-close').addEventListener('click', () => drawer.close());
  drawer.addEventListener('close', () => {
    updateLock();
    if (!viewer.open) {
      if (/^#day\//.test(location.hash)) history.replaceState(null, '', '#book');
      if (drawerOpener?.isConnected) drawerOpener.focus({ preventScroll: true });
    }
  });
  drawer.addEventListener('click', (event) => { if (event.target !== drawer) return; const rect = drawer.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) drawer.close(); });
  function archiveFrame(index) {
    const photo = photos[index];
    const time = captureTime(photo);
    return `<figure class="archive-frame"><button type="button" class="archive-photo" data-photo-index="${index}" aria-label="${shortDate(photo.date)}${time ? ` ${escapeHTML(time)}` : ''} · ${escapeHTML(photo.alt)} — 크게 보기"><img src="${escapeHTML(photo.thumb || photo.src)}" alt="${escapeHTML(photo.alt)}" width="${photo.width}" height="${photo.height}" loading="lazy" decoding="async"><span class="archive-zoom" aria-hidden="true">↗</span></button><figcaption><span><time datetime="${escapeHTML(photo.capturedAt || photo.date)}">${shortDate(photo.date)}${time ? ` <span class="capture-time">${escapeHTML(time)}</span>` : ''}</time><span class="frame-number">${String(index + 1).padStart(3, '0')}</span></span><p>${escapeHTML(photo.caption || photo.alt)}</p></figcaption></figure>`;
  }
  function loadPhotos({ focusNew = false } = {}) {
    const start = visibleCount;
    const next = filteredIndices.slice(start, start + PAGE_SIZE);
    $('#archive-grid').insertAdjacentHTML('beforeend', next.map(archiveFrame).join(''));
    visibleCount += next.length;
    $('#archive-progress').textContent = `${visibleCount.toLocaleString('ko-KR')} / ${filteredIndices.length.toLocaleString('ko-KR')}장`;
    const complete = visibleCount >= filteredIndices.length;
    $('#load-more').hidden = complete;
    $('#load-more').innerHTML = `사진 ${Math.min(PAGE_SIZE, filteredIndices.length - visibleCount)}장 더 보기 <span aria-hidden="true">↓</span>`;
    $('#archive-complete').hidden = !complete;
    $('#archive-complete').textContent = activeFilter === 'all' ? '나흘의 사진을 모두 펼쳤습니다.' : '이날의 장면을 모두 펼쳤습니다.';
    if (focusNew && next.length) $(`#archive-grid [data-photo-index="${next[0]}"]`).focus({ preventScroll: true });
  }
  function setFilter(date) {
    if (date !== 'all' && !dayIndices.has(date)) return;
    activeFilter = date;
    filteredIndices = [...(date === 'all' ? allIndices : dayIndices.get(date))];
    visibleCount = 0;
    $('#archive-grid').innerHTML = '';
    document.querySelectorAll('[data-filter]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === date)));
    $('#archive-count').textContent = `${date === 'all' ? '전체' : shortDate(date)} · ${filteredIndices.length.toLocaleString('ko-KR')}장 · 촬영 순`;
    loadPhotos();
  }
  $('#archive-filters').innerHTML = `<button type="button" data-filter="all" aria-pressed="true">전체 <span>${photos.length}</span></button>${days.map((day) => `<button type="button" data-filter="${day.date}" aria-pressed="false">${shortDate(day.date)} <span>${day.photos.length}</span></button>`).join('')}`;
  $('#archive-filters').addEventListener('click', (event) => { const button = event.target.closest('[data-filter]'); if (button) setFilter(button.dataset.filter); });
  $('#load-more').addEventListener('click', () => loadPhotos({ focusNew: true }));
  $('#archive-grid').addEventListener('click', (event) => { const button = event.target.closest('[data-photo-index]'); if (button) openPhotos(filteredIndices, Number(button.dataset.photoIndex), button, activeFilter === 'all' ? '여행 사진 전체' : `${shortDate(activeFilter)} · 이날의 사진`); });
  setFilter('all');
  function renderPhoto() {
    const photo = photos[viewerIndices[viewerPosition]];
    const time = captureTime(photo);
    $('#viewer-image').src = photo.src;
    $('#viewer-image').alt = photo.alt;
    $('#viewer-caption').textContent = `${dateLabel(photo.date)}${time ? ` ${time}` : ''} · ${photo.caption || photo.alt}`;
    $('#viewer-counter').textContent = `${String(viewerPosition + 1).padStart(2, '0')} / ${viewerIndices.length.toLocaleString('ko-KR')}`;
    $('#photo-prev').disabled = viewerIndices.length < 2;
    $('#photo-next').disabled = viewerIndices.length < 2;
  }
  function openPhotos(indices, index, trigger, scope) {
    if (!indices?.length || !photos[index]) return;
    const position = indices.indexOf(index);
    if (position < 0) return;
    if (drawer.open) drawer.close();
    if (/^#day\//.test(location.hash)) history.replaceState(null, '', '#book');
    viewerIndices = [...indices];
    viewerPosition = position;
    photoOpener = trigger;
    $('#viewer-scope').textContent = scope;
    renderPhoto();
    if (!viewer.open) viewer.showModal();
    updateLock();
    $('#photo-close').focus({ preventScroll: true });
  }
  $('#show-all-photos').addEventListener('click', (event) => openPhotos(allIndices, allIndices[0], event.currentTarget, '여행 사진 전체'));
  function stepPhoto(step) { if (!viewerIndices.length) return; viewerPosition = (viewerPosition + step + viewerIndices.length) % viewerIndices.length; renderPhoto(); }
  $('#photo-prev').addEventListener('click', () => stepPhoto(-1));
  $('#photo-next').addEventListener('click', () => stepPhoto(1));
  $('#photo-close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => { updateLock(); if (!drawer.open && photoOpener?.isConnected) photoOpener.focus({ preventScroll: true }); });
  viewer.addEventListener('keydown', (event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); stepPhoto(event.key === 'ArrowLeft' ? -1 : 1); } });
  viewer.addEventListener('click', (event) => { if (event.target !== viewer) return; const rect = viewer.querySelector('figure').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) viewer.close(); });
  let swipeStart = null;
  const viewerFigure = viewer.querySelector('figure');
  viewerFigure.addEventListener('pointerdown', (event) => { if (event.isPrimary) swipeStart = { x: event.clientX, y: event.clientY }; });
  viewerFigure.addEventListener('pointerup', (event) => {
    if (!swipeStart) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) stepPhoto(dx < 0 ? 1 : -1);
  });
  viewerFigure.addEventListener('pointercancel', () => { swipeStart = null; });
  function followHash() {
    const match = location.hash.match(/^#day\/(\d{4}-\d{2}-\d{2})$/);
    if (match) { const index = days.findIndex((day) => day.date === match[1]); if (index >= 0) openStory(index, { history: false }); }
    else if (drawer.open) drawer.close();
  }
  window.addEventListener('hashchange', followHash);
  window.addEventListener('popstate', followHash);
  requestAnimationFrame(followHash);
  $('#copy-link').addEventListener('click', async () => { const status = $('#copy-status'); try { await navigator.clipboard.writeText(location.href); status.textContent = '페이지 링크를 복사했습니다.'; } catch { status.textContent = '주소창의 링크를 복사해 주세요.'; } });
})();
