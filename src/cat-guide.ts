import { campusCats, catZones, type CatProfile } from './cat-data';
import { icon } from './icons';
import './cat-guide.css';

const namesById = new Map(campusCats.map(cat => [cat.id, cat.name]));
export function campusCatName(id?: string) { return id ? namesById.get(id) : undefined; }

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!));
}

function searchable(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/** Small model-inspired portraits use the same palette and markings as the walk characters. */
export function portrait(cat: CatProfile, prefix = 'cg-face') {
  const {coat, light, dark, eyes, pattern, variant} = cat.look;
  const clipped = `${prefix}-${escapeHtml(cat.id)}`;
  const face = 'M21 35 18 14q0-4 4-2l15 11q11-3 22 0l15-11q4-2 4 2l-3 21q5 7 5 13c0 14-14 23-32 23s-32-9-32-23q0-6 5-13Z';
  const stripes = '<path class="cg-pattern" d="m36 21 6 11 1-12m10 0 1 12 6-11M15 36l16 6-16-1m0 6 14 5-13-1m65-15-16 6 16-1m0 6-14 5 13-1"/>';
  const blaze = '<path class="cg-light" d="M47 35q2-3 3 0l4 8q14 2 21 11l6 3-11 12-18 9-25-5-13-17q11-11 27-14Z"/>';
  const markings: Record<typeof pattern, string> = {
    tuxedo:blaze,
    'tabby-white':blaze + stripes,
    tabby:stripes,
    white:'',
    'orange-tabby':stripes,
    black:'',
    'orange-white':blaze + stripes,
    calico:'<path class="cg-light" d="M36 18q3 15-12 23l13 12q-6 10-17 12L5 54l4-25Z"/><path class="cg-pattern" d="M62 16q4 16 0 28-4 10 3 16l19 3 5-35-14-12Z"/>' + blaze,
    mask:'<path class="cg-pattern" d="M17 11h13l9 11-6 10-17 8Zm62 0H65l-8 11 6 10 17 8ZM28 45q5-13 19-9 13-5 21 10 6 17-20 18-25-1-20-19Z"/>',
    'white-tail':'<path class="cg-pattern" d="M17 11h13l8 12-8 5-12 1Z"/>'
  };
  const sleepy = cat.look.pose === 'loaf' || cat.look.pose === 'lie';
  const tilt = (Number(variant) % 5 - 2) * 2 || 0;
  return `<svg class="cg-portrait" viewBox="0 0 96 82" style="--fur:${escapeHtml(coat)};--fur-light:${escapeHtml(light)};--fur-dark:${escapeHtml(dark)};--cat-eyes:${escapeHtml(eyes)}" aria-hidden="true">
    <circle cx="48" cy="40" r="34" class="cg-halo"/>
    <path class="cg-spark" d="M84 22v9m-4-4h8M13 60v7m-3.5-3.5h7"/>
    <g transform="rotate(${tilt} 48 48)">
      <defs><clipPath id="${clipped}"><path d="${face}"/></clipPath></defs>
      <path class="cg-fur" d="${face}"/>
      <g clip-path="url(#${clipped})">${markings[pattern]}</g>
      <path class="cg-ear" d="m22 18 10 8-9 4Zm52 0-10 8 9 4Z"/>
      <path class="cg-outline" d="${face}"/>
      ${sleepy
        ? '<path class="cg-eye-outline" d="M29 47q5 6 10 0m18 0q5 6 10 0"/>'
        : '<ellipse class="cg-eye" cx="34.5" cy="46" rx="4.4" ry="5.2"/><ellipse class="cg-eye" cx="61.5" cy="46" rx="4.4" ry="5.2"/><path class="cg-pupil" d="M34.5 43v6m27-6v6"/>'}
      <path class="cg-nose" d="M45 53q3-1.6 6 0l-3 3.4Z"/>
      <path class="cg-mouth" d="M48 56v2m0 0q-3 4-6 1m6-1q3 4 6 1"/>
    </g>
  </svg>`;
}

function card(cat: CatProfile, encounter = false) {
  const name = escapeHtml(cat.name);
  const zone = escapeHtml(catZones[cat.zone]);
  return `<article class="cg-card" data-cat-id="${escapeHtml(cat.id)}">
    <div class="cg-card-visual">${portrait(cat)}</div>
    <div class="cg-card-copy">
      <div class="cg-card-name"><h4>${name}</h4>${cat.alias ? `<span class="cg-alias">${escapeHtml(cat.alias)}</span>` : ''}</div>
      <p>${escapeHtml(cat.description)}</p>
      <div class="cg-card-bottom">${encounter ? `<span class="cg-where">${icon('pin')}${zone}</span>`
    : `<button type="button" data-cat-travel="${escapeHtml(cat.id)}" aria-label="去找${name}">去找它 ${icon('arrow')}</button>`}
        <span class="cg-seen" hidden>✓ 已遇见</span></div>
    </div>
  </article>`;
}

export function mountCatGuide(root: HTMLElement, pause: () => void, travel: (id: string) => void, locate?: (id:string) => void) {
  const zones = Object.entries(catZones).map(([key, name]) => ({key, name, cats: campusCats.filter(cat => cat.zone === key)}));
  root.insertAdjacentHTML('beforeend', `
    <dialog class="wk-modal cg-guide" id="cat-guide" aria-labelledby="cg-title">
      <header class="cg-header">
        <div class="cg-title-row">
          <div class="cg-emblem">${icon('paw')}</div>
          <div><small>潮卫校园 · 猫咪档案</small><h2 id="cg-title" tabindex="-1" autofocus>猫咪图鉴</h2></div>
          <button type="button" data-cat-close aria-label="关闭猫咪图鉴">${icon('close')}</button>
        </div>
        <div class="cg-progress"><span id="cg-discovered">已遇见 0 / ${campusCats.length} 只</span><progress max="${campusCats.length}" value="0" aria-labelledby="cg-discovered"></progress></div>
      </header>
      <div class="cg-body">
        <div class="cg-directory">
          <div class="cg-meta">
            <label class="cg-search">${icon('search')}<input type="search" aria-label="搜索猫咪名字或别名" placeholder="搜索名字或别名" autocomplete="off"></label>
            <span class="cg-count" role="status"></span>
          </div>
          <p class="cg-intro">根据校园猫咪海报制作。选一只去打声招呼，靠近后就会记入本次漫游。</p>
          ${zones.map(({key, name, cats}) => `<section class="cg-zone" data-cat-zone="${escapeHtml(key)}">
            <h3>${icon('pin')}${escapeHtml(name)}<span class="cg-zone-count"></span></h3>
            <div class="cg-grid">${cats.map(cat => card(cat)).join('')}</div>
          </section>`).join('')}
          <p class="cg-empty" hidden>没找到这只猫。试试名字或别名的一部分。</p>
        </div>
        <section class="cg-encounter" aria-label="附近遇见" hidden>
          <h3>${icon('paw')}附近遇见</h3>
          <div class="cg-encounter-card"></div>
          <button type="button" data-cat-directory>${icon('back')}查看全部猫咪</button>
        </section>
      </div>
    </dialog>`);
  const dialog = root.querySelector<HTMLDialogElement>('#cat-guide')!;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const abort = new AbortController(), events = {signal:abort.signal};
  const search = get<HTMLInputElement>('input'), discovered = get('#cg-discovered');
  const title = get('#cg-title'), directory = get('.cg-directory'), body = get('.cg-body');
  const encounter = get('.cg-encounter'), encounterCard = get('.cg-encounter-card');
  const progress = get<HTMLProgressElement>('progress');
  const seen = new Set<string>();
  const entries = new Map(campusCats.map(cat => [cat.id, {cat, element:get(`[data-cat-id="${cat.id}"]`), terms:[cat.name, cat.alias ?? ''].map(searchable)}]));
  if (locate) for (const {cat, element} of entries.values()) {
    element.querySelector('.cg-card-bottom')!.insertAdjacentHTML('afterbegin',
      `<button type="button" data-cat-locate="${cat.id}" aria-label="在地图上查看${escapeHtml(cat.name)}">${icon('map')}地图</button>`);
  }

  function filter() {
    const query = searchable(search.value);
    let total = 0;
    for (const {key, cats} of zones) {
      const section = get(`[data-cat-zone="${key}"]`);
      let count = 0;
      for (const cat of cats) {
        const {element, terms} = entries.get(cat.id)!;
        const matches = !query || terms.some(term => term.includes(query));
        element.hidden = !matches;
        if (matches) count++;
      }
      section.hidden = count === 0;
      section.querySelector('.cg-zone-count')!.textContent = `${count} 只`;
      total += count;
    }
    get('.cg-count').textContent = query ? `找到 ${total} 只` : `收录 ${total} 只`;
    get('.cg-empty').hidden = total !== 0;
  }

  function markSeen(id: string) {
    const entry = entries.get(id);
    if (!entry || seen.has(id)) return;
    seen.add(id);
    entry.element.querySelector<HTMLElement>('.cg-seen')!.hidden = false;
    entry.element.classList.add('cg-met');
    discovered.textContent = `已遇见 ${seen.size} / ${campusCats.length} 只`;
    progress.value = seen.size;
  }

  function show(id?: string) {
    const entry = id && entries.get(id);
    if (entry) {
      markSeen(entry.cat.id);
      // Only one SVG for an individual cat can reference each clip path.
      encounterCard.innerHTML = card(entry.cat, true).replaceAll('cg-face-', 'cg-encounter-face-');
      encounterCard.querySelector<HTMLElement>('.cg-seen')!.hidden = false;
    } else {
      encounterCard.replaceChildren();
    }
    encounter.hidden = !entry;
    directory.hidden = !!entry;
    body.scrollTop = 0;
  }

  search.addEventListener('input', () => { filter(); body.scrollTop = 0; }, events);
  dialog.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (button?.hasAttribute('data-cat-close')) dialog.close();
    if (button?.hasAttribute('data-cat-directory')) { search.value = ''; filter(); show(); title.focus(); }
    const location = button?.dataset.catLocate;
    if (location && locate && entries.has(location)) { dialog.close(); locate(location); }
    const id = button?.dataset.catTravel;
    if (id && entries.has(id)) { dialog.close(); travel(`cat-${id}`); }
  }, events);
  filter();

  return {
    open(id?: string) {
      if (document.querySelector('dialog[open]')) return;
      pause();
      search.value = '';
      filter();
      show(id);
      dialog.showModal();
      title.focus({preventScroll:true});
    },
    markSeen,
    close() { if (dialog.open) dialog.close(); },
    dispose() { abort.abort(); dialog.remove(); },
  };
}
