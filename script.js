/* ============================================================
   CONFIG: service categories -> subcategories -> Overpass tags
   Reorganized around Ahmedabad student needs. Each subcategory
   lists one or more {tagKey, tagValue} matches (some student
   services map to more than one OSM tag, e.g. College/University
   covers both amenity=college and amenity=university).

   Subcategories marked `unavailable:true` have no OSM tag that
   reliably represents them in this region (PG accommodation,
   mess/tiffin services, dedicated study spaces). Per project
   rules we do not fabricate data for these — they're shown in
   the UI as "Soon" and structured so a real data source can be
   plugged in later, but are never queried or included in results.

   ============================================================ */
const CATEGORIES = [
  { id:'study', label:'Study', color:'#5ec8ff',
    subcats:[
      { key:'college',   label:'College / University', glyph:'🎓',
        match:[{tagKey:'amenity', tagValue:'college'}, {tagKey:'amenity', tagValue:'university'}] },
      { key:'library',   label:'Library',              glyph:'📚', match:[{tagKey:'amenity', tagValue:'library'}] },
      { key:'bookstore', label:'Bookstore',             glyph:'📖', match:[{tagKey:'shop', tagValue:'books'}] },
      { key:'stationery',label:'Stationery',            glyph:'✏️', match:[{tagKey:'shop', tagValue:'stationery'}] },
      { key:'printing',  label:'Printing / Xerox',      glyph:'🖨', match:[{tagKey:'shop', tagValue:'copyshop'}] },
      { key:'studyspace',label:'Study Space', glyph:'📐', unavailable:true, match:[] },
    ]},
  { id:'accommodation', label:'Accommodation', color:'#ff9ecf',
    subcats:[
      { key:'hostel', label:'Hostel', glyph:'🏨',
        match:[{tagKey:'tourism', tagValue:'hostel'}, {tagKey:'building', tagValue:'dormitory'}] },
      { key:'pg',     label:'PG / Paying Guest', glyph:'🛏', unavailable:true, match:[] },
    ]},
  { id:'food', label:'Food', color:'#ffb347',
    subcats:[
      { key:'restaurant', label:'Restaurant', glyph:'🍽', match:[{tagKey:'amenity', tagValue:'restaurant'}] },
      { key:'cafe',       label:'Cafe',       glyph:'☕', match:[{tagKey:'amenity', tagValue:'cafe'}] },
      { key:'fastfood',   label:'Fast Food',  glyph:'🍔', match:[{tagKey:'amenity', tagValue:'fast_food'}] },
      { key:'messtiffin', label:'Mess / Tiffin', glyph:'🍱', unavailable:true, match:[] },
    ]},
  { id:'daily', label:'Daily Needs', color:'#ffe066',
    subcats:[
      { key:'grocery',     label:'Grocery',            glyph:'🥬', match:[{tagKey:'shop', tagValue:'grocery'}] },
      { key:'supermarket', label:'Supermarket',        glyph:'🛒', match:[{tagKey:'shop', tagValue:'supermarket'}] },
      { key:'convenience', label:'Convenience Store',  glyph:'🏪', match:[{tagKey:'shop', tagValue:'convenience'}] },
      { key:'laundry',     label:'Laundry', glyph:'🧺', match:[{tagKey:'shop', tagValue:'laundry'}] },
      { key:'salon',       label:'Salon',              glyph:'💇', match:[{tagKey:'shop', tagValue:'hairdresser'}] },
      { key:'gym',         label:'Gym',     glyph:'🏋', match:[{tagKey:'leisure', tagValue:'fitness_centre'}] },
    ]},
  { id:'transport', label:'Transport', color:'#c98bff',
    subcats:[
      { key:'busstop', label:'Bus Stop',        glyph:'🚏',
        match:[{tagKey:'highway', tagValue:'bus_stop'}, {tagKey:'amenity', tagValue:'bus_station'}] },
      { key:'metro',   label:'Metro Station',   glyph:'🚇',
        match:[{tagKey:'station', tagValue:'subway'}, {tagKey:'station', tagValue:'metro'}] },
      { key:'railway', label:'Railway Station', glyph:'🚉', match:[{tagKey:'railway', tagValue:'station'}] },
      { key:'fuel',    label:'Fuel Station',    glyph:'⛽', match:[{tagKey:'amenity', tagValue:'fuel'}] },
    ]},
  { id:'healthcare', label:'Healthcare', color:'#ff6b5e',
    subcats:[
      { key:'hospital',   label:'Hospital',          glyph:'✚', match:[{tagKey:'amenity', tagValue:'hospital'}] },
      { key:'clinic',     label:'Clinic',             glyph:'✚', match:[{tagKey:'amenity', tagValue:'clinic'}] },
      { key:'pharmacy',   label:'Pharmacy',           glyph:'⚕', match:[{tagKey:'amenity', tagValue:'pharmacy'}] },
      { key:'diagnostic', label:'Diagnostic Centre',  glyph:'🧪', match:[{tagKey:'healthcare', tagValue:'laboratory'}] },
    ]},
  { id:'finance', label:'Finance', color:'#7cff9e',
    subcats:[
      { key:'bank', label:'Bank', glyph:'🏦', match:[{tagKey:'amenity', tagValue:'bank'}] },
      { key:'atm',  label:'ATM',  glyph:'₹', match:[{tagKey:'amenity', tagValue:'atm'}] },
    ]},
  { id:'safety', label:'Safety', color:'#4d7cff',
    subcats:[
      { key:'police', label:'Police Station', glyph:'🛡', match:[{tagKey:'amenity', tagValue:'police'}] },
      { key:'fire',   label:'Fire Station',   glyph:'🚒', match:[{tagKey:'amenity', tagValue:'fire_station'}] },
    ]},
  { id:'recreation', label:'Recreation', color:'#8bd17c',
    subcats:[
      { key:'park',       label:'Park',                glyph:'🌳', match:[{tagKey:'leisure', tagValue:'park'}] },
      { key:'playground', label:'Playground',          glyph:'🛝', match:[{tagKey:'leisure', tagValue:'playground'}] },
      { key:'sportsrec',  label:'Sports / Recreation', glyph:'🏟', match:[{tagKey:'leisure', tagValue:'sports_centre'}] },
    ]},
];

// Flat lookup: subcategory key -> { cat, sub, shade }. "shade" cycles
// 0/1/2 within a category so pins for different subtypes of the same
// category are still visually distinct (e.g. hospital vs pharmacy).
const SUBCAT_INDEX = {};
CATEGORIES.forEach(cat=>{
  cat.subcats.forEach((sub, i)=>{
    SUBCAT_INDEX[sub.key] = { cat, sub, shade: i % 3 };
  });
});

// Finds which subcategory an Overpass element's tags belong to.
// Skips "unavailable" subcategories entirely (they have no match
// rules and are never queried, so this is mostly a safety net).
function findSubcatEntry(tags){
  if(!tags) return null;
  for(const key in SUBCAT_INDEX){
    const entry = SUBCAT_INDEX[key];
    if(entry.sub.unavailable) continue;
    const matched = entry.sub.match.find(m=>tags[m.tagKey]===m.tagValue);
    if(matched) return { cat:entry.cat, sub:entry.sub, shade:entry.shade, matchedTag:matched };
  }
  return null;
}

// Builds one Overpass clause per distinct tagKey among a category's
// *active, available* subcategories (e.g. Transport's "railway=station"
// is a separate clause from its "highway=bus_stop" clause). Values for
// the same tagKey are merged so one clause covers all of them.
function buildCategoryClauses(cat){
  const activeSubs = cat.subcats.filter(s=>!s.unavailable && activeSubcats.has(s.key));
  const byTagKey = new Map();
  activeSubs.forEach(s=>{
    s.match.forEach(m=>{
      if(!byTagKey.has(m.tagKey)) byTagKey.set(m.tagKey, new Set());
      byTagKey.get(m.tagKey).add(m.tagValue);
    });
  });
  const clauses = [];
  byTagKey.forEach((values, tagKey)=>{
    clauses.push(`nwr["${tagKey}"~"${[...values].join('|')}"]`);
  });
  return clauses;
}

// Lighten/darken a hex color by a small shade index (0/1/2) so
// subtypes within the same category read as related but distinct.
function shadeColor(hex, shade){
  if(!shade) return hex;
  const n = parseInt(hex.slice(1), 16);
  const amt = shade === 1 ? -28 : 28;
  let r = (n>>16) + amt, g = (n>>8 & 0xff) + amt, b = (n & 0xff) + amt;
  r = Math.max(0,Math.min(255,r)); g = Math.max(0,Math.min(255,g)); b = Math.max(0,Math.min(255,b));
  return '#' + ((1<<24) + (r<<16) + (g<<8) + b).toString(16).slice(1);
}

let map, originMarker=null, bufferLayer=null, clusterGroup=null, routeLayer=null, densityLayer=null;
let metroLayer=null, metroStationLayer=null;
let metroStations=[], metroRoutes=[];
let metroDataLoaded=false, metroDataError=null, metroPanelRequested=false;
let selectedMetroStation=null;
let selectedMetroRouteKey=null;
let hasMapInteraction=false;
let originLatLng=null;
let originLabel=null;
let lastScoreData=null;
let hasCompletedSearch=false;
let activeSubcats=new Set();
CATEGORIES.forEach(cat=>cat.subcats.forEach(s=>{ if(!s.unavailable) activeSubcats.add(s.key); }));
let travelMode='driving'; // 'driving' | 'walking' | 'cycling'
let densityVisible=false;
let dataSource = 'overpass'; // 'overpass' | 'backend'
const BACKEND_BASE = (window.PROXIMITY_CONFIG && window.PROXIMITY_CONFIG.apiBase) || 'http://localhost:4000';
let lastResults=[];
let selectedCardEl=null;
let selectedRouteId=null;
let routeRunToken=0;
const routeCache = new Map(); // `${mode}:${origin}:${id}` -> route data, cleared on origin change

/* ============================================================
   AHMEDABAD SCOPE
   This build is fixed to Ahmedabad (per project direction — no
   multi-city selector yet). Search results are biased/restricted
   to this bounding box, and the map opens centered on the city
   instead of a country-wide view.
   ============================================================ */
const AHMEDABAD_CENTER = { lat:23.0225, lng:72.5714 };
const AHMEDABAD_VIEWBOX = '72.44,23.15,72.75,22.85'; // left,top,right,bottom for Nominatim
const CENTRAL_AHMEDABAD_DATA_BOUNDS = [[22.98,72.50],[23.10,72.62]];
// A looser box than the strict search viewbox, used only to advise
// (not block) when a manually-entered or geolocated point falls
// outside the city's general area.
function isWithinAhmedabadArea(lat, lon){
  return lat>=22.80 && lat<=23.20 && lon>=72.40 && lon<=72.80;
}

/* ============================================================
   MAP INIT
   ============================================================ */
function initMap(){
  if(typeof L === 'undefined'){
    document.getElementById('map').innerHTML =
      '<div style="padding:40px;color:#ff6b5e;font-family:monospace;">Map library failed to load. Check your internet connection and reload the page.</div>';
    return;
  }
  map = L.map('map', { zoomControl:false, attributionControl:true }).setView([AHMEDABAD_CENTER.lat, AHMEDABAD_CENTER.lng], 12);

  L.control.zoom({ position:'bottomright' }).addTo(map);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution:'&copy; OpenStreetMap contributors',
    subdomains:'abc', maxZoom:19
  }).addTo(map);

  L.rectangle(CENTRAL_AHMEDABAD_DATA_BOUNDS, {
    color:'#d48b32',
    weight:2,
    opacity:0.9,
    dashArray:'2,7',
    lineCap:'round',
    fill:false,
    interactive:false
  }).addTo(map);

  clusterGroup = L.markerClusterGroup({ maxClusterRadius:50 });
  map.addLayer(clusterGroup);
  densityLayer = L.layerGroup().addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  renderLegend();
  map.on('dragstart zoomstart', ()=>{ hasMapInteraction = true; });
  loadMetroLineOverlay();

  map.on('mousemove', e => {
    document.getElementById('coordReadout').innerHTML =
      `<span class="lbl">POINT</span>${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
  });

  map.on('click', e => {
    hasMapInteraction = true;
    const lat = e.latlng.lat;
    const lng = e.latlng.lng;
    setOrigin(lat, lng, null, false);
    document.getElementById('latInput').value = lat.toFixed(5);
    document.getElementById('lonInput').value = lng.toFixed(5);
    if(!isWithinAhmedabadArea(lat, lng)){
      const statusEl = document.getElementById('searchStatus');
      statusEl.className = 'status-line active';
      statusEl.textContent += ' — outside Ahmedabad; results may be sparse.';
    }
  });
}

/* ============================================================
   CATEGORY CHIPS (with expandable subcategory checklists)
   ============================================================ */
function buildChips(){
  const grid = document.getElementById('chipGrid');
  CATEGORIES.forEach(cat=>{
    const block = document.createElement('div');
    block.className = 'cat-block';

    const header = document.createElement('label');
    header.className = 'chip active';
    header.innerHTML = `<span class="dot" style="background:${cat.color}"></span>${cat.label}
      <button type="button" class="chip-expand">▾</button>
      <input type="checkbox" checked>`;

    const subList = document.createElement('div');
    subList.className = 'subcat-list';
    cat.subcats.forEach(sub=>{
      const subRow = document.createElement('label');
      subRow.className = 'subcat-item' + (sub.unavailable ? ' disabled' : ' active');

      const soonBadge = sub.unavailable ? `<span class="soon-badge">Soon</span>` : '';
      subRow.innerHTML = `<input type="checkbox" ${sub.unavailable ? 'disabled' : 'checked'} data-sub="${sub.key}"> ${sub.label}${soonBadge}`;

      if(!sub.unavailable){
        const checkbox = subRow.querySelector('input');
        checkbox.addEventListener('change', ()=>{
          if(checkbox.checked) activeSubcats.add(sub.key);
          else activeSubcats.delete(sub.key);
          if(sub.key === 'metro'){
            if(checkbox.checked) openMetroDetailsPanel();
            else closeMetroDetailsPanel();
          }
          subRow.classList.toggle('active', checkbox.checked);
          syncCategoryHeader(cat, header);
          updateCatCount();
          updateRunState();
        });
      }
      subList.appendChild(subRow);
    });

    header.addEventListener('click', (ev)=>{
      if(ev.target.classList.contains('chip-expand')){
        ev.preventDefault();
        subList.classList.toggle('open');
        ev.target.classList.toggle('rotated');
        return;
      }
      ev.preventDefault();
      const availableSubs = cat.subcats.filter(s=>!s.unavailable);
      const anyActive = availableSubs.some(s=>activeSubcats.has(s.key));
      availableSubs.forEach(s=>{
        if(anyActive) activeSubcats.delete(s.key);
        else activeSubcats.add(s.key);
      });
      if(cat.subcats.some(s=>s.key === 'metro')){
        if(activeSubcats.has('metro')) openMetroDetailsPanel();
        else closeMetroDetailsPanel();
      }
      subList.querySelectorAll('.subcat-item:not(.disabled)').forEach(row=>{
        const cb = row.querySelector('input[type="checkbox"]');
        cb.checked = !anyActive;
        row.classList.toggle('active', !anyActive);
      });
      syncCategoryHeader(cat, header);
      updateCatCount();
      updateRunState();
    });

    block.appendChild(header);
    block.appendChild(subList);
    grid.appendChild(block);
  });
  updateCatCount();
}

function syncCategoryHeader(cat, header){
  const anyActive = cat.subcats.some(s=>!s.unavailable && activeSubcats.has(s.key));
  header.classList.toggle('active', anyActive);
  header.querySelector('input[type="checkbox"]').checked = anyActive;
}

function updateCatCount(){
  const activeCategoryCount = CATEGORIES.filter(cat=>cat.subcats.some(s=>!s.unavailable && activeSubcats.has(s.key))).length;
  document.getElementById('catCount').textContent = `${activeCategoryCount} categories · ${activeSubcats.size} types`;
}

function updateRunState(){
  const hasSelection = originLatLng && activeSubcats.size>0;
  document.getElementById('runBtn').disabled = !hasSelection;
}

/* ============================================================
   ORIGIN SELECTION
   ============================================================ */
function setOrigin(lat, lng, label, recenter = true){
  const moved = !originLatLng ||
    Math.abs(originLatLng.lat - lat) > 1e-6 ||
    Math.abs(originLatLng.lng - lng) > 1e-6;
  originLatLng = {lat, lng};
  originLabel = label || originLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  if(!label && moved) originLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  if(moved){
    routeCache.clear();
    lastScoreData = null;
    hasCompletedSearch = false;
    if(densityLayer) densityLayer.clearLayers();
    densityVisible = false;
    const dBtn = document.getElementById('toggleDensityBtn');
    if(dBtn){ dBtn.classList.remove('active'); dBtn.textContent = 'Show Density Grid'; }
  }

  if(originMarker) map.removeLayer(originMarker);
  const icon = L.divIcon({ className:'', html:'<div class="origin-pin"></div>', iconSize:[18,18] });
  originMarker = L.marker([lat,lng], {icon}).addTo(map);
  originMarker.bindTooltip(buildOriginTooltipHTML(), {
    permanent:false, direction:'top', offset:[0,-12],
    className:'service-tooltip', opacity:1
  });

  if(recenter) map.setView([lat,lng], 14);
  updateRunState();

  const statusEl = document.getElementById('searchStatus');
  statusEl.className = 'status-line ok';
  statusEl.textContent = label ? `Located: ${label}` : `Point set: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  drawBuffer();
}

function drawBuffer(){
  if(!originLatLng) return;
  if(bufferLayer){ map.removeLayer(bufferLayer); bufferLayer = null; }
  const km = parseFloat(document.getElementById('radiusSlider').value);
  const circle = turf.circle([originLatLng.lng, originLatLng.lat], km, {units:'kilometers', steps:64});
  bufferLayer = L.geoJSON(circle, {
    // className hooks the CSS "grow outward from origin" entrance animation
    // (.buffer-circle). Purely visual — the geometry itself is unchanged.
    style:{ color:'#18894d', weight:2.5, opacity:0.95, fillColor:'#7cff9e', fillOpacity:0.035, dashArray:'7,4', lineCap:'round', className:'buffer-circle' }
  }).addTo(map);
}

/* ============================================================
   SEARCH (Nominatim) — with autocomplete suggestions
   ============================================================ */
let suggestTimer = null;
let suggestItems = [];
let suggestHlIndex = -1;
let suggestRequestToken = 0;
let suggestController = null;
let manualSearchRequestToken = 0;
let manualSearchController = null;

// Searches our own educational_institutions table. Returns results shaped
// like Nominatim's, so the existing suggestion list and pickSuggestion()
// work unchanged. Returns [] on any failure so callers fall back to Nominatim.
async function searchInstitutionsBackend(q, signal){
  try{
    const res = await fetch(`${BACKEND_BASE}/api/institutions/search?q=${encodeURIComponent(q)}`, {signal});
    if(!res.ok) return [];
    const data = await res.json();
    return data.results.map(r => ({
      display_name: [r.name, r.address, 'Ahmedabad'].filter(Boolean).join(', '),
      lat: r.lat,
      lon: r.lon
    }));
  }catch(err){
    if(err.name !== 'AbortError') console.error('Institution search failed:', err);
    return [];
  }
}

async function fetchSuggestions(q){
  if(q.length < 3){ hideSuggestions(); return; }
  if(suggestController) suggestController.abort();
  const controller = new AbortController();
  suggestController = controller;
  const requestToken = ++suggestRequestToken;
  let own = [];

  try{
    own = dataSource === 'backend'
      ? await searchInstitutionsBackend(q, controller.signal)
      : [];
    if(requestToken !== suggestRequestToken) return;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&viewbox=${AHMEDABAD_VIEWBOX}&bounded=1&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {signal:controller.signal});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if(requestToken !== suggestRequestToken || document.getElementById('searchInput').value.trim() !== q) return;
    renderSuggestions(dedupeSuggestions([...own, ...data]).slice(0, 6));
  }catch(err){
    if(err.name !== 'AbortError' && requestToken === suggestRequestToken){
      console.error('Suggest error:', err);
      if(own.length) renderSuggestions(own);
      else renderSuggestionMessage('Suggestions unavailable. Press Go to search this location.');
    }
  }finally{
    if(requestToken === suggestRequestToken) suggestController = null;
  }
}

function dedupeSuggestions(items){
  const unique = [];
  items.forEach(item=>{
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if(!Number.isFinite(lat) || !Number.isFinite(lon) || !item.display_name) return;

    const displayName = String(item.display_name).trim();
    const normalizedName = displayName
      .normalize('NFKC')
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    const placeName = normalizedName.split(/\s+/).slice(0, 5).join(' ');
    const duplicate = unique.some(existing=>{
      const existingName = String(existing.display_name)
        .normalize('NFKC')
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
      const existingPlaceName = existingName.split(/\s+/).slice(0, 5).join(' ');
      const latDistance = (lat - Number(existing.lat)) * 111320;
      const lonDistance = (lon - Number(existing.lon)) * 111320 * Math.cos(lat * Math.PI / 180);
      return normalizedName === existingName ||
        (placeName === existingPlaceName && Math.hypot(latDistance, lonDistance) <= 25);
    });
    if(!duplicate) unique.push({...item, lat, lon});
  });
  return unique;
}

function renderSuggestions(items){
  suggestItems = dedupeSuggestions(items).slice(0, 6);
  suggestHlIndex = -1;
  const box = document.getElementById('suggestBox');
  if(!suggestItems.length){
    renderSuggestionMessage('No matching places found in Ahmedabad. Try another name or press Go to search.');
    return;
  }
  box.innerHTML = suggestItems.map((it,i)=>{
    const main = it.display_name.split(',')[0];
    const rest = it.display_name.split(',').slice(1,4).join(',');
    return `<div class="suggest-item" role="option" aria-selected="false" data-i="${i}"><b>${escapeHtml(main)}</b>${escapeHtml(rest)}</div>`;
  }).join('');
  box.classList.add('open');
  box.querySelectorAll('.suggest-item').forEach(el=>{
    el.addEventListener('click', ()=> pickSuggestion(parseInt(el.dataset.i)));
  });
}

function renderSuggestionMessage(message){
  const box = document.getElementById('suggestBox');
  suggestItems = [];
  suggestHlIndex = -1;
  box.innerHTML = `<div class="suggest-empty">${escapeHtml(message)}</div>`;
  box.classList.add('open');
}

function hideSuggestions(){
  clearTimeout(suggestTimer);
  suggestTimer = null;
  suggestRequestToken++;
  if(suggestController){
    suggestController.abort();
    suggestController = null;
  }
  const box = document.getElementById('suggestBox');
  box.classList.remove('open');
  box.innerHTML = '';
  suggestItems = [];
  suggestHlIndex = -1;
}

function pickSuggestion(i){
  const it = suggestItems[i];
  if(!it) return;
  document.getElementById('searchInput').value = it.display_name.split(',').slice(0,2).join(',');
  hideSuggestions();
  invalidateManualSearch();
  setOrigin(parseFloat(it.lat), parseFloat(it.lon), it.display_name.split(',').slice(0,3).join(','));
}

function invalidateManualSearch(){
  manualSearchRequestToken++;
  if(manualSearchController){
    manualSearchController.abort();
    manualSearchController = null;
  }
  const searchBtn = document.getElementById('searchBtn');
  if(searchBtn){
    searchBtn.disabled = false;
    searchBtn.textContent = 'Go';
  }
}

document.getElementById('searchInput').addEventListener('input', (e)=>{
  hideSuggestions();
  invalidateManualSearch();
  const q = e.target.value.trim();
  if(q.length >= 3) suggestTimer = setTimeout(()=>fetchSuggestions(q), 1000);
});

document.getElementById('searchInput').addEventListener('keydown', (e)=>{
  const box = document.getElementById('suggestBox');
  if(box.classList.contains('open')){
    const items = [...box.querySelectorAll('.suggest-item')];
    if(e.key === 'ArrowDown'){
      e.preventDefault();
      suggestHlIndex = Math.min(suggestHlIndex+1, items.length-1);
      items.forEach((it,i)=>{
        it.classList.toggle('hl', i===suggestHlIndex);
        it.setAttribute('aria-selected', String(i===suggestHlIndex));
      });
      return;
    }
    if(e.key === 'ArrowUp'){
      e.preventDefault();
      suggestHlIndex = Math.max(suggestHlIndex-1, 0);
      items.forEach((it,i)=>{
        it.classList.toggle('hl', i===suggestHlIndex);
        it.setAttribute('aria-selected', String(i===suggestHlIndex));
      });
      return;
    }
    if(e.key === 'Enter' && suggestHlIndex >= 0){
      e.preventDefault();
      pickSuggestion(suggestHlIndex);
      return;
    }
    if(e.key === 'Escape'){
      hideSuggestions();
      return;
    }
  }
  if(e.key === 'Enter'){ e.preventDefault(); doSearch(); }
});

document.addEventListener('click', (e)=>{
  if(!e.target.closest('.search-row') && !e.target.closest('.suggest-box')) hideSuggestions();
});

async function doSearch(){
  const q = document.getElementById('searchInput').value.trim();
  hideSuggestions();
  const statusEl = document.getElementById('searchStatus');
  const searchBtn = document.getElementById('searchBtn');
  if(q.length < 3){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Enter at least 3 characters to search for a location.';
    return;
  }
  invalidateManualSearch();
  const requestToken = manualSearchRequestToken;
  const controller = new AbortController();
  manualSearchController = controller;
  searchBtn.disabled = true;
  searchBtn.textContent = 'Searching…';
  statusEl.className = 'status-line active';
  statusEl.textContent = 'Geocoding location…';

  try{
    if(dataSource === 'backend'){
      const own = dedupeSuggestions(await searchInstitutionsBackend(q, controller.signal));
      if(requestToken !== manualSearchRequestToken) return;
      if(own.length){
        setOrigin(own[0].lat, own[0].lon, own[0].display_name.split(',').slice(0,3).join(','));
        return;
      }
    }

    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&viewbox=${AHMEDABAD_VIEWBOX}&bounded=1&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {signal:controller.signal});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if(requestToken !== manualSearchRequestToken) return;
    if(!data.length){
      statusEl.className = 'status-line err';
      statusEl.textContent = 'No match found within Ahmedabad — try a more specific name, or use coordinates below.';
      return;
    }
    setOrigin(parseFloat(data[0].lat), parseFloat(data[0].lon), data[0].display_name.split(',').slice(0,3).join(','));
  }catch(err){
    if(err.name !== 'AbortError' && requestToken === manualSearchRequestToken){
      statusEl.className = 'status-line err';
      statusEl.textContent = `Search failed: ${err.message || 'network/CORS error'}. Try clicking the map instead.`;
      console.error('Nominatim search error:', err);
    }
  }finally{
    if(requestToken === manualSearchRequestToken){
      manualSearchController = null;
      searchBtn.disabled = false;
      searchBtn.textContent = 'Go';
    }
  }
}

/* ============================================================
   LIVE LOCATION
   ============================================================ */
document.getElementById('liveLocBtn').addEventListener('click', ()=>{
  const statusEl = document.getElementById('searchStatus');
  if(!navigator.geolocation){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Geolocation not supported by this browser.';
    return;
  }
  statusEl.className = 'status-line active';
  statusEl.textContent = 'Getting your live location…';
  navigator.geolocation.getCurrentPosition(
    (pos)=>{
      setOrigin(pos.coords.latitude, pos.coords.longitude, 'Your live location');
      if(!isWithinAhmedabadArea(pos.coords.latitude, pos.coords.longitude)){
        statusEl.className = 'status-line active';
        statusEl.textContent += ' — outside Ahmedabad; results may be sparse.';
      }
    },
    (err)=>{
      statusEl.className = 'status-line err';
      statusEl.textContent = `Location failed: ${err.message}. Check browser permissions.`;
    },
    { enableHighAccuracy:true, timeout:10000 }
  );
});

/* ============================================================
   LAT/LON INPUT
   ============================================================ */
function setOriginFromLatLon(){
  const statusEl = document.getElementById('searchStatus');
  const latRaw = document.getElementById('latInput').value.trim();
  const lonRaw = document.getElementById('lonInput').value.trim();

  if(!latRaw || !lonRaw){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Enter both latitude and longitude.';
    return;
  }
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if(!Number.isFinite(lat) || !Number.isFinite(lon)){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Latitude and longitude must be numbers.';
    return;
  }
  if(lat < -90 || lat > 90){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Latitude must be between -90 and 90.';
    return;
  }
  if(lon < -180 || lon > 180){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Longitude must be between -180 and 180.';
    return;
  }
  hideSuggestions();
  setOrigin(lat, lon, null);
  if(!isWithinAhmedabadArea(lat, lon)){
    statusEl.className = 'status-line active';
    statusEl.textContent += ' — outside Ahmedabad; results may be sparse.';
  }
}

function clearSelectedLocation(){
  document.getElementById('latInput').value = '';
  document.getElementById('lonInput').value = '';
  originLatLng = null;
  originLabel = null;
  lastScoreData = null;
  hasCompletedSearch = false;
  routeCache.clear();
  routeRunToken++;
  lastResults = [];
  selectedRouteId = null;
  selectedCardEl = null;

  if(originMarker && map) map.removeLayer(originMarker);
  originMarker = null;
  if(bufferLayer && map) map.removeLayer(bufferLayer);
  bufferLayer = null;
  if(clusterGroup) clusterGroup.clearLayers();
  if(routeLayer) routeLayer.clearLayers();
  if(densityLayer) densityLayer.clearLayers();
  densityVisible = false;

  const densityButton = document.getElementById('toggleDensityBtn');
  if(densityButton){
    densityButton.classList.remove('active');
    densityButton.textContent = 'Show Density Grid';
  }
  const analyticsSection = document.getElementById('analyticsSection');
  if(analyticsSection) analyticsSection.style.display = 'none';
  document.getElementById('scoreVal').textContent = '—';
  document.getElementById('scoreTier').textContent = '—';
  document.getElementById('scoreMeta').textContent = '';
  document.getElementById('scoreBars').innerHTML = '';
  document.getElementById('analyticsStatus').textContent = '';

  hideDirectionsPanel();
  renderResultsList();
  document.getElementById('resultsList').innerHTML =
    '<div class="empty-state"><div class="glyph">◎</div>Pick your college or area and find services<br>to see nearby options here.</div>';
  renderLegend();
  updateRunState();

  const searchStatus = document.getElementById('searchStatus');
  searchStatus.className = 'status-line';
  searchStatus.textContent = 'Location cleared. Search for a place or set coordinates to continue.';
  const runStatus = document.getElementById('runStatus');
  runStatus.className = 'status-line';
  runStatus.textContent = 'Set a location to find nearby services.';
}

document.getElementById('latlonBtn').addEventListener('click', setOriginFromLatLon);
document.getElementById('latlonClearBtn').addEventListener('click', clearSelectedLocation);
['latInput','lonInput'].forEach(id=>{
  document.getElementById(id).addEventListener('keydown', (e)=>{
    if(e.key === 'Enter') setOriginFromLatLon();
  });
});

/* ============================================================
   RADIUS SLIDER
   ============================================================ */
document.getElementById('radiusSlider').addEventListener('input', (e)=>{
  document.getElementById('radiusVal').textContent = e.target.value;
  drawBuffer();
});


const OVERPASS_MIRRORS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

// Remember whichever mirror last worked so we try it first next time,
// instead of always re-hammering the first (often busiest) mirror.
let stickyMirrorIndex = 0;

const METRO_LINE_COLORS = {
  red:'#e34949',
  blue:'#3478d4',
  yellow:'#d9b928',
  violet:'#8057b7',
  other:'#87909d'
};
const METRO_LINE_LABELS = {
  red:'Red Line',
  blue:'Blue Line',
  yellow:'Yellow Line',
  violet:'Violet Line',
  other:'Metro Line'
};
const METRO_LINE_ORDER = ['red','blue','yellow','violet','other'];
const METRO_ROUTE_PREFERRED_STARTS = {
  red:'apmc',
  blue:'thaltej gam',
  yellow:'motera stadium',
  violet:'gift city'
};
const METRO_BOUNDS = '22.70,72.35,23.42,72.90';

async function queryOverpassWithRetry(overpassQL, onStatus, perMirrorTimeoutMs = 18000){
  let lastErr = null;
  const order = [stickyMirrorIndex, ...OVERPASS_MIRRORS.map((_,i)=>i).filter(i=>i!==stickyMirrorIndex)];

  for(let attempt=0; attempt<order.length; attempt++){
    const i = order[attempt];
    const mirror = OVERPASS_MIRRORS[i];
    const host = mirror.replace('https://','').split('/')[0];
    onStatus(`Querying ${host}${attempt>0 ? ' (retry '+attempt+')' : ''}…`);
    try{
      const controller = new AbortController();
      const timeout = setTimeout(()=>controller.abort('timeout'), perMirrorTimeoutMs);
      const res = await fetch(mirror, {
        method:'POST',
        body:'data=' + encodeURIComponent(overpassQL),
        signal: controller.signal
      });
      clearTimeout(timeout);
      if(res.status === 429 || res.status === 504){
        throw new Error(`${host} is overloaded (HTTP ${res.status})`);
      }
      if(!res.ok) throw new Error(`HTTP ${res.status} from ${host}`);
      const data = await res.json();
      stickyMirrorIndex = i;
      return data;
    }catch(err){
      lastErr = (err.name === 'AbortError')
        ? new Error(`${host} timed out (${Math.round(perMirrorTimeoutMs/1000)}s)`)
        : err;
      await new Promise(r=>setTimeout(r, 350));
    }
  }
  throw lastErr || new Error('All Overpass mirrors failed');
}

function getMetroLineColor(name){
  const normalizedName = String(name).toLowerCase();
  if(/\bred\b/.test(normalizedName)) return METRO_LINE_COLORS.red;
  if(/\bblue\b/.test(normalizedName)) return METRO_LINE_COLORS.blue;
  if(/\byellow\b/.test(normalizedName)) return METRO_LINE_COLORS.yellow;
  if(/\bviolet\b|\bpurple\b/.test(normalizedName)) return METRO_LINE_COLORS.violet;
  return METRO_LINE_COLORS.other;
}

function getMetroLineKey(color){
  return METRO_LINE_ORDER.find(key=>METRO_LINE_COLORS[key]===color) || 'other';
}

function buildMetroRoutes(elements, stationsById){
  const routesByEndpoints = new Map();
  elements
    .filter(element=>element.type === 'relation' && element.tags?.route === 'subway')
    .forEach(relation=>{
      const relationName = relation.tags.name || relation.tags['name:en'] || relation.tags['name:gu'] || '';
      const lineColor = getMetroLineColor(relationName);
      const lineKey = getMetroLineKey(lineColor);
      if(lineKey === 'other') return;

      const stations = (relation.members || [])
        .filter(member=>member.role === 'stop' && member.type === 'node')
        .map(member=>stationsById.get(`node/${member.ref}`))
        .filter(Boolean);
      if(stations.length < 2) return;

      const start = stations[0];
      const end = stations[stations.length - 1];
      const endpoints = [start.normalizedName, end.normalizedName].sort();
      const key = `${lineKey}:${endpoints.join('|')}`;
      const route = {key, lineKey, lineColor, stations, start, end};
      const existing = routesByEndpoints.get(key);
      const preferredStart = METRO_ROUTE_PREFERRED_STARTS[lineKey];
      const prefersCandidate = start.normalizedName === preferredStart;
      const prefersExisting = existing && existing.start.normalizedName === preferredStart;
      if(!existing || (prefersCandidate && !prefersExisting)) routesByEndpoints.set(key, route);
    });

  const routes = [...routesByEndpoints.values()]
    .sort((a,b)=>METRO_LINE_ORDER.indexOf(a.lineKey) - METRO_LINE_ORDER.indexOf(b.lineKey));
  const routeByKey = new Map(routes.map(route=>[route.key, route]));
  const routesByStationName = new Map();
  routes.forEach(route=>{
    route.stations.forEach(station=>{
      if(!routesByStationName.has(station.normalizedName)) routesByStationName.set(station.normalizedName, new Set());
      routesByStationName.get(station.normalizedName).add(route.key);
    });
  });

  routes.forEach(route=>{
    const seenInterchanges = new Set();
    route.interchanges = route.stations
      .filter(station=>routesByStationName.get(station.normalizedName)?.size > 1)
      .filter(station=>{
        if(seenInterchanges.has(station.normalizedName)) return false;
        seenInterchanges.add(station.normalizedName);
        return true;
      })
      .map(station=>({
        name:station.name,
        normalizedName:station.normalizedName,
        lines:[...routesByStationName.get(station.normalizedName)]
          .map(key=>routeByKey.get(key))
          .filter(Boolean)
          .map(connectedRoute=>METRO_LINE_LABELS[connectedRoute.lineKey])
      }));
  });
  return routes;
}

function isSameMetroStation(a,b){
  if(!a || !b) return false;
  if(a.id === b.id) return true;
  if(a.normalizedName !== b.normalizedName) return false;
  const latDistance = (a.lat - b.lat) * 111320;
  const lonDistance = (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180);
  return Math.hypot(latDistance, lonDistance) <= 150;
}

function getMetroRoutesForStation(station){
  return metroRoutes.filter(route=>route.stations.some(stop=>isSameMetroStation(stop,station)));
}

function getMetroRouteStationIndex(route,station){
  return route.stations.findIndex(stop=>isSameMetroStation(stop,station));
}

function renderMetroDetailsPanel(){
  const context = document.getElementById('metroStationContext');
  const groupsEl = document.getElementById('metroStationGroups');
  const meta = document.getElementById('metroPanelMeta');
  if(!context || !groupsEl || !meta) return;

  if(!metroDataLoaded){
    context.innerHTML = '<div class="metro-panel-hint">Loading metro stations…</div>';
    groupsEl.innerHTML = '';
    return;
  }
  if(metroDataError){
    context.innerHTML = `<div class="metro-panel-error">${escapeHtml(metroDataError)}</div>`;
    groupsEl.innerHTML = '';
    return;
  }
  if(!metroRoutes.length){
    context.innerHTML = '<div class="metro-panel-error">Metro route details are unavailable right now.</div>';
    groupsEl.innerHTML = '';
    return;
  }

  if(selectedMetroStation && !metroRoutes.some(route=>route.key === selectedMetroRouteKey)){
    const matchingRoutes = getMetroRoutesForStation(selectedMetroStation);
    selectedMetroRouteKey = matchingRoutes.find(route=>route.lineColor === selectedMetroStation.lineColor)?.key ||
      matchingRoutes[0]?.key || null;
  }
  meta.textContent = `${metroRoutes.length} lines · stops ordered along each route`;
  const selectedRoute = metroRoutes.find(route=>route.key === selectedMetroRouteKey);
  if(selectedMetroStation && selectedRoute){
    const currentIndex = getMetroRouteStationIndex(selectedRoute, selectedMetroStation);
    const before = currentIndex > 0 ? selectedRoute.stations[currentIndex - 1].name : 'Start of line';
    const after = currentIndex >= 0 && currentIndex < selectedRoute.stations.length - 1
      ? selectedRoute.stations[currentIndex + 1].name
      : 'End of line';
    const interchange = selectedRoute.interchanges.find(stop=>stop.normalizedName === selectedMetroStation.normalizedName);
    const interchangeText = interchange ? `${interchange.name} (${interchange.lines.join(' / ')})` : 'None at this stop';
    context.innerHTML = `
      <div class="metro-current-line" style="--metro-line-color:${selectedRoute.lineColor}">${METRO_LINE_LABELS[selectedRoute.lineKey]}</div>
      <div class="metro-current-stop">Current: ${escapeHtml(selectedMetroStation.name)}</div>
      <div class="metro-current-route">Start: ${escapeHtml(selectedRoute.start.name)} <span>→</span> End: ${escapeHtml(selectedRoute.end.name)}</div>
      <div class="metro-current-interchange"><b>Interchange:</b> ${escapeHtml(interchangeText)}</div>
      <div class="metro-adjacent-stops">
        <div class="metro-adjacent-stop"><span class="metro-adjacent-label">Before</span><span class="metro-adjacent-name">${escapeHtml(before)}</span></div>
        <div class="metro-adjacent-stop"><span class="metro-adjacent-label">After</span><span class="metro-adjacent-name">${escapeHtml(after)}</span></div>
      </div>
    `;
  }else{
    context.innerHTML = '<div class="metro-panel-hint">Choose a station on the map or from a route list to see its previous and next stops.</div>';
  }

  const groups = metroRoutes.map(route=>{
    const interchangeNames = route.interchanges.length
      ? route.interchanges.map(stop=>`${stop.name} (${stop.lines.join(' / ')})`).join(', ')
      : 'None';
    return `
      <section class="metro-line-group">
        <div class="metro-line-heading" style="--metro-line-color:${route.lineColor}">${METRO_LINE_LABELS[route.lineKey]} · ${route.stations.length} stops</div>
        <div class="metro-route-meta">
          <div><span>Start</span><strong>${escapeHtml(route.start.name)}</strong></div>
          <div><span>End</span><strong>${escapeHtml(route.end.name)}</strong></div>
          <div class="metro-route-interchanges"><span>Interchange</span><strong>${escapeHtml(interchangeNames)}</strong></div>
        </div>
        <div class="metro-station-list">
          ${route.stations.map((station,index)=>{
            const isCurrent = selectedRoute?.key === route.key && isSameMetroStation(selectedMetroStation,station);
            const stopTags = [];
            if(index === 0) stopTags.push('START');
            if(index === route.stations.length - 1) stopTags.push('END');
            if(route.interchanges.some(stop=>stop.normalizedName === station.normalizedName)) stopTags.push('INTERCHANGE');
            return `<button type="button" class="metro-station-choice${isCurrent ? ' active' : ''}" data-metro-station="${escapeHtml(station.id)}" data-metro-route="${escapeHtml(route.key)}" aria-current="${isCurrent}" style="--metro-line-color:${route.lineColor}">
              <span class="metro-station-number">${index + 1}</span><span class="metro-station-name">${escapeHtml(station.name)}</span>
              <span class="metro-station-badges">${stopTags.join(' · ')}</span>
            </button>`;
          }).join('')}
        </div>
      </section>
    `;
  }).join('');
  groupsEl.innerHTML = groups;
  groupsEl.querySelectorAll('[data-metro-station]').forEach(button=>{
    button.addEventListener('click', ()=>{
      const route = metroRoutes.find(item=>item.key === button.dataset.metroRoute);
      const station = route?.stations.find(item=>item.id === button.dataset.metroStation);
      if(station) openMetroDetailsPanel(station, true, route.key);
    });
  });
}

function openMetroDetailsPanel(station=null, centerMap=false, routeKey=null){
  const panel = document.getElementById('metroDetailsPanel');
  if(!panel) return;
  if(station){
    selectedMetroStation = station;
    const matchingRoutes = getMetroRoutesForStation(station);
    selectedMetroRouteKey = routeKey || matchingRoutes.find(route=>route.lineColor === station.lineColor)?.key ||
      matchingRoutes[0]?.key || null;
  }else if(!selectedMetroStation && originLatLng && metroStations.length){
    selectedMetroStation = metroStations.reduce((closest,item)=>{
      const distance = turf.distance(
        [originLatLng.lng, originLatLng.lat],
        [item.lon, item.lat],
        {units:'kilometers'}
      );
      return !closest || distance < closest.distance
        ? {station:item, distance}
        : closest;
    }, null).station;
    const matchingRoutes = getMetroRoutesForStation(selectedMetroStation);
    selectedMetroRouteKey = matchingRoutes.find(route=>route.lineColor === selectedMetroStation.lineColor)?.key ||
      matchingRoutes[0]?.key || null;
  }else if(selectedMetroStation && !selectedMetroRouteKey){
    const matchingRoutes = getMetroRoutesForStation(selectedMetroStation);
    selectedMetroRouteKey = matchingRoutes.find(route=>route.lineColor === selectedMetroStation.lineColor)?.key ||
      matchingRoutes[0]?.key || null;
  }
  metroPanelRequested = true;
  panel.style.display = 'flex';
  renderMetroDetailsPanel();
  if(centerMap && station){
    hasMapInteraction = true;
    map.panTo([station.lat, station.lon]);
  }
}

function closeMetroDetailsPanel(){
  const panel = document.getElementById('metroDetailsPanel');
  if(panel) panel.style.display = 'none';
  metroPanelRequested = false;
}

function initMetroPanelInteractions(){
  const panel = document.getElementById('metroDetailsPanel');
  const handle = document.getElementById('metroPanelDragHandle');
  const resizeHandle = document.getElementById('metroPanelResizeHandle');
  const mapWrap = document.getElementById('mapWrap');
  if(!panel || !handle || !resizeHandle || !mapWrap) return;

  let drag = null;
  let resize = null;
  handle.addEventListener('pointerdown', event=>{
    if(event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    event.stopPropagation();

    const panelRect = panel.getBoundingClientRect();
    const wrapRect = mapWrap.getBoundingClientRect();
    panel.style.left = `${panelRect.left - wrapRect.left}px`;
    panel.style.top = `${panelRect.top - wrapRect.top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    drag = {
      pointerId:event.pointerId,
      offsetX:event.clientX - panelRect.left,
      offsetY:event.clientY - panelRect.top,
    };
    handle.setPointerCapture(event.pointerId);
    panel.classList.add('is-dragging');
  });

  handle.addEventListener('pointermove', event=>{
    if(!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();

    const wrapRect = mapWrap.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const maxLeft = Math.max(0, wrapRect.width - panelRect.width);
    const maxTop = Math.max(0, wrapRect.height - panelRect.height);
    const left = Math.max(0, Math.min(event.clientX - wrapRect.left - drag.offsetX, maxLeft));
    const top = Math.max(0, Math.min(event.clientY - wrapRect.top - drag.offsetY, maxTop));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  });

  const stopDragging = event=>{
    if(!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    panel.classList.remove('is-dragging');
    if(handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  };
  handle.addEventListener('pointerup', stopDragging);
  handle.addEventListener('pointercancel', stopDragging);

  const setPanelSize = (width, height)=>{
    const wrapRect = mapWrap.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const minWidth = 260;
    const minHeight = 220;
    const maxWidth = Math.max(minWidth, wrapRect.right - panelRect.left - 12);
    const maxHeight = Math.max(minHeight, wrapRect.bottom - panelRect.top - 12);
    panel.style.width = `${Math.max(minWidth, Math.min(width, maxWidth))}px`;
    panel.style.height = `${Math.max(minHeight, Math.min(height, maxHeight))}px`;
  };

  resizeHandle.addEventListener('pointerdown', event=>{
    if(event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const panelRect = panel.getBoundingClientRect();
    const wrapRect = mapWrap.getBoundingClientRect();
    panel.style.left = `${panelRect.left - wrapRect.left}px`;
    panel.style.top = `${panelRect.top - wrapRect.top}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    resize = {
      pointerId:event.pointerId,
      startX:event.clientX,
      startY:event.clientY,
      width:panelRect.width,
      height:panelRect.height,
    };
    resizeHandle.setPointerCapture(event.pointerId);
    panel.classList.add('is-resizing');
  });

  resizeHandle.addEventListener('pointermove', event=>{
    if(!resize || resize.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    setPanelSize(
      resize.width + event.clientX - resize.startX,
      resize.height + event.clientY - resize.startY
    );
  });

  const stopResizing = event=>{
    if(!resize || resize.pointerId !== event.pointerId) return;
    resize = null;
    panel.classList.remove('is-resizing');
    if(resizeHandle.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId);
  };
  resizeHandle.addEventListener('pointerup', stopResizing);
  resizeHandle.addEventListener('pointercancel', stopResizing);
  resizeHandle.addEventListener('keydown', event=>{
    const delta = {
      ArrowLeft:[-20,0],
      ArrowRight:[20,0],
      ArrowUp:[0,-20],
      ArrowDown:[0,20],
    }[event.key];
    if(!delta) return;
    event.preventDefault();
    const panelRect = panel.getBoundingClientRect();
    setPanelSize(panelRect.width + delta[0], panelRect.height + delta[1]);
  });
}

async function loadMetroLineOverlay(){
  const query = `[out:json][timeout:25];relation["route"="subway"](${METRO_BOUNDS})->.metroRoutes;(way["railway"="subway"](${METRO_BOUNDS});.metroRoutes;node(r.metroRoutes););out geom;(nwr["station"~"^(subway|metro)$"](${METRO_BOUNDS}););out center;`;
  try{
    const data = await queryOverpassWithRetry(query, ()=>{}, 10000);
    const elements = data.elements || [];
    const relationNames = new Map();
    const stationLineNames = new Map();
    const auxiliaryWayIds = new Set(
      elements
        .filter(element => element.type === 'way' && /^(yard|crossover)$/i.test(element.tags?.service || ''))
        .map(element => String(element.id))
    );
    elements.filter(element=>element.type === 'relation').forEach(relation=>{
      const name = relation.tags?.name || relation.tags?.['name:en'] || relation.tags?.['name:gu'];
      if(!name) return;
      (relation.members || []).forEach(member=>{
        if(member.type === 'way' && member.ref != null) relationNames.set(String(member.ref), name);
        if((member.type === 'node' || member.type === 'way') && member.ref != null){
          stationLineNames.set(`${member.type}/${member.ref}`, name);
        }
      });
    });

    const segments = new Map();
    elements.forEach(element=>{
      if(element.type === 'way' && Array.isArray(element.geometry) && element.geometry.length > 1){
        if(auxiliaryWayIds.has(String(element.id))) return;
        const wayName = element.tags?.name || element.tags?.['name:en'] || element.tags?.['name:gu'];
        const relationName = relationNames.get(String(element.id));
        const wayHasLineColor = /\b(red|blue|yellow|violet|purple)\b/i.test(wayName || '');
        const name = wayHasLineColor ? wayName : relationName || wayName || 'Unlabelled metro track';
        segments.set(String(element.id), {geometry:element.geometry, name});
      }
      if(element.type === 'relation'){
        (element.members || []).forEach(member=>{
          if(member.type !== 'way' || !Array.isArray(member.geometry) || member.geometry.length < 2) return;
          const id = member.ref != null ? String(member.ref) : member.geometry.map(point=>`${point.lat},${point.lon}`).join(';');
          if(auxiliaryWayIds.has(id)) return;
          if(!segments.has(id)){
            const name = relationNames.get(id) || element.tags?.name || element.tags?.['name:en'] ||
              element.tags?.['name:gu'] || 'Ahmedabad Metro';
            segments.set(id, {geometry:member.geometry, name});
          }
        });
      }
    });

    if(!segments.size) throw new Error('No metro line geometry found.');

    const namedLineFeatures = [...segments.values()]
      .filter(segment => getMetroLineColor(segment.name) !== METRO_LINE_COLORS.other)
      .map(segment => ({
        color:getMetroLineColor(segment.name),
        feature:turf.lineString(segment.geometry.map(point=>[point.lon, point.lat]))
      }));

    const metroPane = map.createPane('metroPane');
    metroPane.style.zIndex = '350';
    metroLayer = L.featureGroup();
    segments.forEach(segment=>{
      const latlngs = segment.geometry.map(point=>[point.lat, point.lon]);
      L.polyline(latlngs, {
        pane:'metroPane', color:getMetroLineColor(segment.name), weight:2.5, opacity:0.72,
        lineCap:'round', lineJoin:'round'
      })
        .bindTooltip(escapeHtml(segment.name), {sticky:true, className:'service-tooltip'})
        .addTo(metroLayer);
    });
    metroLayer.addTo(map);

    const stations = [];
    const stationsById = new Map();
    const seenStationIds = new Set();
    elements.forEach(element=>{
      const isStation = /^(subway|metro)$/i.test(element.tags?.station || '');
      const isRouteStop = element.type === 'node' &&
        (element.tags?.railway === 'stop' || element.tags?.public_transport === 'stop_position');
      if(!isStation && !isRouteStop) return;
      const id = `${element.type}/${element.id}`;
      if(seenStationIds.has(id)) return;
      seenStationIds.add(id);

      const name = element.tags.name || element.tags['name:en'] || element.tags['name:gu'];
      const lat = Number(element.lat ?? element.center?.lat);
      const lon = Number(element.lon ?? element.center?.lon);
      if(!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

      const normalizedName = String(name).normalize('NFKC').toLocaleLowerCase().trim();
      const lineName = stationLineNames.get(id) || element.tags.line || element.tags.colour || '';
      let lineColor = getMetroLineColor(lineName);
      if(lineColor === METRO_LINE_COLORS.other){
        const point = turf.point([lon, lat]);
        let nearestDistance = Infinity;
        namedLineFeatures.forEach(line=>{
          const distance = turf.pointToLineDistance(point, line.feature, {units:'meters'});
          if(distance < nearestDistance){
            nearestDistance = distance;
            lineColor = line.color;
          }
        });
        if(nearestDistance > 400) lineColor = METRO_LINE_COLORS.other;
      }
      const duplicate = stations.some(station=>{
        if(station.normalizedName !== normalizedName) return false;
        const latDistance = (lat - station.lat) * 111320;
        const lonDistance = (lon - station.lon) * 111320 * Math.cos(lat * Math.PI / 180);
        return Math.hypot(latDistance, lonDistance) <= 100;
      });
      const station = {id, name, lat, lon, normalizedName, lineColor};
      stationsById.set(id, station);
      if(!duplicate) stations.push(station);
    });

    metroStations = stations;
    metroRoutes = buildMetroRoutes(elements, stationsById);
    metroDataLoaded = true;
    metroStationLayer = L.layerGroup();
    metroStations.forEach(station=>{
      const icon = L.divIcon({
        className:'metro-station-icon',
        html:`<span class="metro-station-mark" style="--station-line-color:${station.lineColor}"></span>`,
        iconSize:[12,12], iconAnchor:[6,6]
      });
      const marker = L.marker([station.lat, station.lon], {icon, bubblingMouseEvents:false})
        .bindTooltip(escapeHtml(station.name), {sticky:true, className:'service-tooltip'})
        .addTo(metroStationLayer);
      marker.on('click', ()=>openMetroDetailsPanel(station));
      station.marker = marker;
    });
    metroStationLayer.addTo(map);

    if(metroPanelRequested){
      if(!selectedMetroStation && originLatLng) openMetroDetailsPanel();
      else renderMetroDetailsPanel();
    }

    const bounds = metroLayer.getBounds();
    metroStationLayer.eachLayer(marker=>bounds.extend(marker.getLatLng()));
    if(bounds.isValid() && !hasMapInteraction){
      map.fitBounds(bounds.pad(0.05), {padding:[28,28], maxZoom:11});
    }
  }catch(err){
    console.error('Metro line overlay failed:', err);
    metroDataLoaded = true;
    metroDataError = 'Metro station data could not be loaded. Please try again later.';
    if(metroPanelRequested) renderMetroDetailsPanel();
  }
}

async function fetchBackendRadius(lat, lon, radiusM) {
  const subcats = encodeURIComponent([...activeSubcats].join(','));
  const url = `${BACKEND_BASE}/api/services/radius?lat=${lat}&lon=${lon}&radius=${radiusM}&subcats=${subcats}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Backend HTTP ${res.status}`);
  const data = await res.json();
  return data.results;
}

// Converts one backend API row into the same shape appendResults()
// builds from Overpass elements, so every downstream function
// (markers, popups, tooltips, results list) works identically
// regardless of which data source produced the result.
function backendRowToResult(row) {
  const entry = SUBCAT_INDEX[row.subcategory];
  if (!entry) return null; // backend returned an unrecognized subcategory slug

  return {
    id: `backend-${row.id}`,
    lat: row.lat,
    lon: row.lon,
    name: row.name,
    cat: entry.cat,
    sub: entry.sub,
    dist: row.distance_m / 1000,
    address: row.address,
    phone: row.phone,
    website: row.website,
    hours: row.opening_hours,
    operatorType: row.operator_type || null,
    glyph: entry.sub.glyph,
    pinColor: shadeColor(entry.cat.color, entry.shade),
  };
}

/* ------------------------------------------------------------
   Category queries are run one at a time instead of bundled into
   one giant request. This matters because:
   - a single huge query (large radius × many categories) is far
     more likely to hit the ~25s server-side execution cap that
     public Overpass instances enforce, so it fails as an all-or-
     nothing unit even when the server is only moderately busy
   - per-category requests are small enough to usually succeed
     individually, and results can be shown as they arrive rather
     than waiting on the slowest category
   - if one category's queries fail everywhere, the rest of the
     survey still completes instead of the whole run erroring out
   ------------------------------------------------------------ */
async function runSurvey(){
  if(!originLatLng) return;
  const runStatus = document.getElementById('runStatus');
  const runBtn = document.getElementById('runBtn');
  const activeCategories = CATEGORIES.filter(cat=>cat.subcats.some(s=>activeSubcats.has(s.key)));

  if(activeCategories.length === 0){
    runStatus.className = 'status-line err';
    runStatus.textContent = 'Select at least one category or type first.';
    return;
  }

  runBtn.disabled = true;
  lastResults = [];
  hasCompletedSearch = false;
  drawMarkersAndList(true); // clear previous run from map/list before starting

  if (dataSource === 'backend') {
    await runBackendRadiusSurvey(runStatus);
  } else {
    await runRadiusSurvey(activeCategories, runStatus);
  }

  runBtn.disabled = false;
  if (dataSource === 'backend' && originLatLng) {
    fetchAndRenderScore();
    if (densityVisible) loadDensityGrid();
  }
}

async function runBackendRadiusSurvey(runStatus) {
  const km = parseFloat(document.getElementById('radiusSlider').value);
  const radiusM = Math.round(km * 1000);
  const { lat, lng } = originLatLng;

  runStatus.className = 'status-line active';
  runStatus.textContent = 'Searching nearby places…';

  try {
    const rows = await fetchBackendRadius(lat, lng, radiusM);
    lastResults = rows
      .map(backendRowToResult)
      .filter(r => r && activeSubcats.has(r.sub.key));
    lastResults.sort((a, b) => a.dist - b.dist);
  } catch (err) {
    console.error('Backend radius query failed:', err);
    runStatus.className = 'status-line err';
    runStatus.textContent = 'Search is temporarily unavailable. Please try again.';
    return;
  }
  drawMarkersAndList();
}

async function runOneCategory(cat, radiusM, onStatus, perMirrorTimeout){
  const {lat, lng} = originLatLng;
  const clauses = buildCategoryClauses(cat);
  const catQuery = clauses.map(q=>`${q}(around:${radiusM},${lat},${lng});`).join('');
  const overpassQL = `[out:json][timeout:20];(${catQuery});out center;`;
  const data = await queryOverpassWithRetry(overpassQL, onStatus, perMirrorTimeout);
  return data.elements || [];
}

async function runRadiusSurvey(activeCategories, runStatus){
  const km = parseFloat(document.getElementById('radiusSlider').value);
  const radiusM = Math.round(km*1000);
  const failedCats = [];
  const perMirrorTimeout = activeCategories.length > 2 ? 15000 : 20000;

  for(let ci=0; ci<activeCategories.length; ci++){
    const cat = activeCategories[ci];
    const progress = `[${ci+1}/${activeCategories.length}]`;
    try{
      const elements = await runOneCategory(cat, radiusM, (msg)=>{
        runStatus.className = 'status-line active';
        runStatus.textContent = `${progress} ${cat.label}: ${msg}`;
      }, perMirrorTimeout);
      appendResults(elements);
    }catch(err){
      failedCats.push(cat.label);
      console.error(`Overpass survey error (${cat.label}):`, err);
    }
  }

  drawMarkersAndList();

  if(failedCats.length){
    runStatus.className = lastResults.length ? 'status-line active' : 'status-line err';
    const base = lastResults.length ? `${lastResults.length} services found. ` : '';
    runStatus.textContent = `${base}Couldn't reach servers for: ${failedCats.join(', ')} — try again, or narrow the radius/categories.`;
  }
}

// Adds Overpass elements into lastResults without clearing or redrawing,
// so callers can collect each category before displaying the full result set.
function appendResults(elements){
  const seen = new Set(lastResults.map(r=>r.id));

  elements.forEach(el=>{
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if(lat==null || lon==null) return;
    const tags = el.tags || {};
    const entry = findSubcatEntry(tags);
    if(!entry) return;
    if(!activeSubcats.has(entry.sub.key)) return; // defensive: ignore anything outside the current filter
    if(seen.has(el.id)) return;
    seen.add(el.id);

    const distKm = turf.distance([originLatLng.lng, originLatLng.lat], [lon, lat], {units:'kilometers'});
    const name = tags.name || tags['name:en'] || tags['name:gu'] || `Unnamed ${entry.sub.label}`;
    const address = [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], tags['addr:city']]
      .filter(Boolean).join(', ') || null;
    lastResults.push({
      id: el.id, lat, lon, name, cat: entry.cat, sub: entry.sub,
      dist: distKm,
      address,
      phone: tags.phone || tags['contact:phone'] || null,
      website: tags.website || tags['contact:website'] || null,
      hours: tags.opening_hours || null,
      operatorType: tags['operator:type'] || tags.ownership || null,
      glyph: entry.sub.glyph,
      pinColor: shadeColor(entry.cat.color, entry.shade),
      tagType: entry.matchedTag.tagValue.replace(/_/g,' ')
    });
  });

  lastResults.sort((a,b)=>a.dist-b.dist);
}

function drawMarkersAndList(isClearing = false){
  routeRunToken++;
  clusterGroup.clearLayers();
  routeLayer.clearLayers();
  selectedRouteId = null;
  hideDirectionsPanel();
  lastResults.forEach((item, idx)=>{
    // Presentational only: small capped stagger so markers feel like
    // they're being placed onto the map rather than appearing all at once.
    const entranceDelay = Math.min(idx * 22, 260);
    const icon = L.divIcon({
      className:'',
      html:`<div class="service-pin" style="background:${item.pinColor}; animation-delay:${entranceDelay}ms;"><span class="glyph">${item.glyph}</span></div>`,
      iconSize:[26,26], iconAnchor:[13,26]
    });
    const marker = L.marker([item.lat, item.lon], {icon});
    marker.bindPopup(buildPopupHTML(item));
    marker.bindTooltip(buildTooltipHTML(item), {
      permanent:false, direction:'top', offset:[0,-26],
      className:'service-tooltip', sticky:true, opacity:1
    });
    marker.on('click', ()=> selectRoute(item));
    item._marker = marker;
    clusterGroup.addLayer(marker);
  });

  renderResultsList();
  renderLegend();
  hasCompletedSearch = !isClearing;
  updateOriginTooltip();

  const runStatus = document.getElementById('runStatus');
  if(lastResults.length===0){
    runStatus.className = 'status-line err';
    runStatus.textContent = 'No services found in this radius — try widening it.';
  } else {
    runStatus.className = 'status-line ok';
    runStatus.textContent = `${lastResults.length} services found.`;
  }

}

/* ============================================================
   ROUTES — OSRM public demo server
   Routes are loaded only after a service is selected. If OSRM itself
   can't be reached or returns no route, show a straight-line fallback.
   ============================================================ */
const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving/';

const BUCKET_COLOR = { route:'#1759c9', direct:'#d84315' };

function routeCacheKey(item){
  return `${travelMode}:${originLatLng.lat.toFixed(5)},${originLatLng.lng.toFixed(5)}:${item.id}`;
}

async function fetchRoute(item){
  const cacheKey = routeCacheKey(item);
  if(routeCache.has(cacheKey)) return routeCache.get(cacheKey);

  // Try our backend multi-modal routing proxy first (works in both DB and Live OSM modes)
  try{
    const proxyUrl = `${BACKEND_BASE}/api/route?fromLat=${originLatLng.lat}&fromLon=${originLatLng.lng}&toLat=${item.lat}&toLon=${item.lon}&mode=${travelMode}`;
    const res = await fetch(proxyUrl);
    if(!res.ok) throw new Error(`Route proxy HTTP ${res.status}`);
    const data = await res.json();
    const latlngs = data.geometry.coordinates.map(([lng,lat])=>[lat,lng]);
    const info = {
      latlngs,
      distanceKm: data.distance_km,
      etaMin: data.eta_min,
      bucket: data.bucket || (data.fallback ? 'direct' : 'route'),
      mode: data.mode || travelMode,
      steps: Array.isArray(data.steps) ? data.steps : [],
    };
    routeCache.set(cacheKey, info);
    return info;
  }catch(_proxyErr){
    // Fallback to public OSRM (driving) if local backend is not running
  }

  const url = `${OSRM_BASE}${originLatLng.lng},${originLatLng.lat};${item.lon},${item.lat}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url);
  if(!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
  const data = await res.json();
  const route = data.routes && data.routes[0];
  if(!route) throw new Error('No route returned');
  const latlngs = route.geometry.coordinates.map(([lng,lat])=>[lat,lng]);
  const distanceKm = route.distance / 1000;
  const etaMin = Math.max(1, Math.round(route.duration / 60));
  const rawSteps = route.legs?.[0]?.steps || [];
  const steps = rawSteps.map((s) => ({
    instruction: [s.maneuver?.type, s.maneuver?.modifier, s.name ? `onto ${s.name}` : ''].filter(Boolean).join(' '),
    distance_m: Math.round(s.distance || 0),
    duration_s: Math.round(s.duration || 0),
  }));
  const info = { latlngs, distanceKm, etaMin, bucket: 'route', mode: 'driving', steps };
  routeCache.set(cacheKey, info);
  return info;
}

// Straight-line fallback when OSRM has no real route available —
// keeps every service showing a path from the origin, just without
// a live route (labelled "direct" rather than faked).
function directLineFallback(item){
  const distanceKm = turf.distance([originLatLng.lng, originLatLng.lat], [item.lon, item.lat], {units:'kilometers'});
  return {
    latlngs: [[originLatLng.lat, originLatLng.lng], [item.lat, item.lon]],
    distanceKm, etaMin: null, bucket: 'direct', mode: travelMode, steps: []
  };
}

async function fetchRouteWithFallback(item){
  try{
    return await fetchRoute(item);
  }catch(err){
    console.warn(`Live route unavailable for ${item.name}, showing direct line:`, err.message);
    const fallback = directLineFallback(item);
    routeCache.set(routeCacheKey(item), fallback);
    return fallback;
  }
}

function routeTooltipText(item, route){
  const modeLabel = TRAVEL_MODE_LABEL[route.mode] || 'drive';
  if(route.bucket === 'direct'){
    return `Direct to <b>${escapeHtml(item.name)}</b> · ${route.distanceKm.toFixed(1)} km`;
  }
  return `To <b>${escapeHtml(item.name)}</b> · ${route.distanceKm.toFixed(1)} km${route.etaMin != null ? ` (~${route.etaMin} min ${modeLabel})` : ''}`;
}

// Show a route only for the currently selected service.
async function selectRoute(item){
  const myToken = ++routeRunToken;
  selectedRouteId = item.id;
  routeLayer.clearLayers();
  if(!item._route){
    item._route = await fetchRouteWithFallback(item);
  }
  if(myToken !== routeRunToken || selectedRouteId !== item.id) return;

  const isDirect = item._route.bucket === 'direct';
  const line = L.polyline(item._route.latlngs, {
    color: BUCKET_COLOR[item._route.bucket], weight:6, opacity:1,
    dashArray: isDirect ? '9,7' : null
  });
  line._itemId = item.id;
  line.bindTooltip(routeTooltipText(item, item._route), { sticky:true, className:'service-tooltip' });
  line.on('click', ()=> selectRoute(item));
  routeLayer.addLayer(line);

  if(item._marker){
    item._marker.setTooltipContent(buildTooltipHTML(item));
    item._marker.setPopupContent(buildPopupHTML(item));
  }
  updateResultCardRoute(item);
  renderDirectionsPanel(item);

  const bounds = L.latLngBounds([[originLatLng.lat, originLatLng.lng], ...item._route.latlngs]);
  map.fitBounds(bounds, { padding:[60,60] });
}

function googleMapsDirectionsUrl(item){
  const gMode = travelMode === 'walking' ? 'walking' : travelMode === 'cycling' ? 'bicycling' : 'driving';
  return `https://www.google.com/maps/dir/?api=1&origin=${originLatLng.lat},${originLatLng.lng}&destination=${item.lat},${item.lon}&travelmode=${gMode}`;
}

function hideDirectionsPanel(){
  const panel = document.getElementById('directionsPanel');
  if(panel) panel.style.display = 'none';
}

function renderDirectionsPanel(item){
  const panel = document.getElementById('directionsPanel');
  if(!panel || !item || !item._route) return;
  const r = item._route;
  const modeLabel = TRAVEL_MODE_LABEL[r.mode] || 'drive';

  document.getElementById('dirTitle').textContent = item.name;
  const metaEl = document.getElementById('dirMeta');
  metaEl.className = `dir-meta ${r.bucket === 'direct' ? 'direct' : 'route'}`;
  metaEl.textContent = r.bucket === 'direct'
    ? `Direct line · ${r.distanceKm.toFixed(1)} km (live route unavailable)`
    : `${r.distanceKm.toFixed(1)} km${r.etaMin != null ? ` · ~${r.etaMin} min ${modeLabel}` : ''}`;
  document.getElementById('dirGmapsLink').href = googleMapsDirectionsUrl(item);

  panel.style.display = 'flex';
}

document.getElementById('dirCloseBtn').addEventListener('click', hideDirectionsPanel);

function updateResultCardRoute(item){
  if(!item._cardEl || !item._route) return;
  const r = item._route;
  const el = item._cardEl.querySelector('.result-route');
  if(el){
    const modeLabel = TRAVEL_MODE_LABEL[r.mode] || 'drive';
    el.innerHTML = `${TRAFFIC_LABEL[r.bucket]} ${r.distanceKm.toFixed(1)} km${r.etaMin!=null ? ` · ~${r.etaMin} min ${modeLabel}` : ''}`;
    el.classList.toggle('route-direct', r.bucket === 'direct');
    el.classList.toggle('route-live', r.bucket !== 'direct');
    // Presentational only: restart the fade-in now that real route info
    // has arrived (the element already existed as an empty placeholder).
    el.classList.remove('route-pop');
    void el.offsetWidth;
    el.classList.add('route-pop');
  }
}

const TRAFFIC_LABEL = { route:'', direct:'Direct line (no live route) ·' };

const TRAVEL_MODE_LABEL = { driving:'drive', walking:'walk', cycling:'cycle' };

function routeSnippetHTML(item, cls){
  if(!item._route) return '';
  const r = item._route;
  const label = TRAFFIC_LABEL[r.bucket];
  const modeLabel = TRAVEL_MODE_LABEL[r.mode] || 'drive';
  const routeClass = r.bucket === 'direct' ? 'route-direct' : 'route-live';
  return `<div class="${cls} route-status ${routeClass}">${label ? label + ' ' : ''}${r.distanceKm.toFixed(1)} km${r.etaMin!=null ? ` · ~${r.etaMin} min ${modeLabel}` : ''}</div>`;
}

function buildOriginTooltipHTML(){
  const title = originLabel || 'Selected Location';
  if(!hasCompletedSearch){
    return `
      <div class="tt-name">${escapeHtml(title)}</div>
      <div class="tt-summary">Origin point set. Run a search to see nearby services summary.</div>
    `;
  }
  const scopeText = `within ${document.getElementById('radiusVal').textContent} km`;

  if(!lastResults.length){
    return `
      <div class="tt-name">${escapeHtml(title)}</div>
      <div class="tt-summary">0 services found (${escapeHtml(scopeText)}).</div>
      ${lastScoreData ? `<div class="tt-score">Score: ${lastScoreData.total_score}/100 (${escapeHtml(lastScoreData.tier)})</div>` : ''}
    `;
  }

  const catCounts = new Map();
  lastResults.forEach((r) => {
    catCounts.set(r.cat.label, (catCounts.get(r.cat.label) || 0) + 1);
  });
  const topCats = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([lbl, cnt]) => `${escapeHtml(lbl)} (${cnt})`)
    .join(' · ');

  const closest = lastResults[0];
  return `
    <div class="tt-name">${escapeHtml(title)}</div>
    <div class="tt-row"><span class="tt-tag" style="color:var(--signal)">${lastResults.length} services</span> · ${escapeHtml(scopeText)}</div>
    <div class="tt-summary">${topCats}</div>
    <div class="tt-summary"><b>Closest:</b> ${escapeHtml(closest.name)} (${closest.dist.toFixed(2)} km)</div>
    ${lastScoreData ? `<div class="tt-score">Score: ${lastScoreData.total_score}/100 (${escapeHtml(lastScoreData.tier)})</div>` : ''}
  `;
}

function updateOriginTooltip(){
  if(originMarker){
    originMarker.setTooltipContent(buildOriginTooltipHTML());
  }
}

function buildTooltipHTML(item){
  const routeLine = item._route
    ? (item._route.bucket === 'direct'
        ? `<div class="tt-route direct">Direct: ${item._route.distanceKm.toFixed(1)} km</div>`
        : `<div class="tt-route">Route: ${item._route.distanceKm.toFixed(1)} km${item._route.etaMin != null ? ` · ~${item._route.etaMin} min ${escapeHtml(TRAVEL_MODE_LABEL[item._route.mode] || 'drive')}` : ''}</div>`)
    : '';
  return `
    <div class="tt-name">${escapeHtml(item.name)}</div>
    <div class="tt-row"><span class="tt-tag" style="color:${item.pinColor}">${escapeHtml(item.cat.label)} · ${escapeHtml(item.sub.label)}</span> · ${item.dist.toFixed(2)} km</div>
    ${routeLine}
    ${item.operatorType ? `<div class="tt-hours">Operator: ${escapeHtml(item.operatorType)}</div>` : ''}
    ${item.hours ? `<div class="tt-hours">${escapeHtml(item.hours)}</div>` : ''}
    ${item.address ? `<div class="tt-row tt-addr">${escapeHtml(item.address)}</div>` : ''}
  `;
}

function renderLegend(){
  const el = document.getElementById('mapLegend');
  if(!el) return;
  const counts = {};
  lastResults.forEach(r=>{ counts[r.cat.id] = (counts[r.cat.id]||0) + 1; });
  const present = CATEGORIES.filter(c=>counts[c.id]);
  if(!present.length){ el.innerHTML=''; el.style.display='none'; return; }
  el.style.display='flex';
  el.innerHTML = present.map(c=>`
    <div class="legend-item">
      <span class="legend-dot" style="background:${c.color}"></span>
      ${escapeHtml(c.label)} <span class="legend-count">${counts[c.id]}</span>
    </div>
  `).join('') + (present.length ? `
    <div class="legend-item legend-route-key">
      <span class="legend-line route"></span>Live route
      <span class="legend-line direct"></span>Direct line (no live route)
    </div>` : '');
}

function sanitizeUrl(raw){
  if(!raw) return null;
  try{
    const u = new URL(raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`);
    if(u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  }catch(_){}
  return null;
}

function buildPopupHTML(item){
  const safeWebsite = sanitizeUrl(item.website);
  const phoneHref = item.phone ? String(item.phone).replace(/[^+\d]/g, '') : '';
  const isInstitution = item.sub.key === 'college';
  return `
    <div class="popup-name">${escapeHtml(item.name)}</div>
    <div class="popup-row"><b>Type</b> ${escapeHtml(item.cat.label)} — ${escapeHtml(item.sub.label)}</div>
    ${item.operatorType ? `<div class="popup-row"><b>Operator</b> ${escapeHtml(item.operatorType)}</div>` : ''}
    <div class="popup-row"><b>Distance</b> ${item.dist.toFixed(2)} km</div>
    ${routeSnippetHTML(item, 'popup-row')}
    ${item.address ? `<div class="popup-row"><b>Address</b> ${escapeHtml(item.address)}</div>` : ''}
    ${item.phone ? `<div class="popup-row"><b>Phone</b> <a href="tel:${escapeHtml(phoneHref)}">${escapeHtml(item.phone)}</a></div>` : ''}
    ${safeWebsite ? `<div class="popup-row"><b>Website</b> <a href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.website)}</a></div>` : ''}
    ${item.hours ? `<div class="popup-row"><b>Hours</b> ${escapeHtml(item.hours)}</div>` : ''}
    <div class="popup-row"><b>Coords</b> ${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}</div>
    <div class="popup-row"><a href="${escapeHtml(googleMapsDirectionsUrl(item))}" target="_blank" rel="noopener noreferrer">Open Directions in Google Maps ↗</a></div>
  `;
}

function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

/* ============================================================
   RESULTS LIST
   ============================================================ */
function renderResultsList(){
  const list = document.getElementById('resultsList');
  const countEl = document.getElementById('resultsCount');
  const exportRow = document.getElementById('exportRow');
  list.innerHTML = '';

  if(lastResults.length===0){
    countEl.textContent = '';
    if(exportRow) exportRow.style.display = 'none';
    list.innerHTML = `<div class="empty-state"><div class="glyph">∅</div>No services matched.<br>Try a wider search or more categories/types.</div>`;
    return;
  }

  if(exportRow) exportRow.style.display = 'flex';
  countEl.textContent = `${lastResults.length} found`;

  lastResults.forEach((item, idx)=>{
    const card = document.createElement('div');
    card.className = 'result-card';
    // Presentational only: small capped stagger for the entrance animation.
    card.style.animationDelay = `${Math.min(idx * 28, 320)}ms`;
    card.innerHTML = `
      <div class="result-name">${escapeHtml(item.name)}</div>
      <div class="result-meta">
        <span class="tag">${escapeHtml(item.sub.label)}</span>
        <span class="dist">${item.dist.toFixed(2)} km</span>
      </div>
      ${item.address ? `<div class="result-details">${escapeHtml(item.address)}</div>` : ''}
      ${item.website && sanitizeUrl(item.website) ? `<div class="result-details"><a href="${escapeHtml(sanitizeUrl(item.website))}" target="_blank" rel="noopener noreferrer">Source-listed website ↗</a></div>` : ''}
      <div class="result-route">${item._route ? '' : 'Route: —'}</div>
    `;
    item._cardEl = card;
    if(item._route) updateResultCardRoute(item);
    card.addEventListener('click', ()=>{
      if(selectedCardEl) selectedCardEl.classList.remove('selected');
      card.classList.add('selected');
      selectedCardEl = card;
      item._marker.openPopup();
      selectRoute(item);
      if(window.innerWidth<=820) document.getElementById('sidebar').classList.remove('open');
    });
    card.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', (event) => event.stopPropagation());
    });
    list.appendChild(card);
  });
}

/* ============================================================
   EVENTS
   ============================================================ */
document.getElementById('searchBtn').addEventListener('click', doSearch);
document.getElementById('runBtn').addEventListener('click', runSurvey);
document.getElementById('metroPanelCloseBtn').addEventListener('click', closeMetroDetailsPanel);

document.getElementById('enterAppBtn').addEventListener('click', ()=>{
  const intro = document.getElementById('introScreen');
  intro.classList.add('intro-hide');
  setTimeout(()=>{
    intro.style.display = 'none';
    if(map) map.invalidateSize(); // map sized while hidden behind the intro; re-check its dimensions
  }, 500);
});

/* ============================================================
   INIT
   ============================================================ */
initMap();
buildChips();
initMetroPanelInteractions();

/* ============================================================
   AI / NATURAL-LANGUAGE SMART SEARCH
   ============================================================ */
let pendingNaturalLanguageQuery = null;
let nlSuggestTimer = null;
let nlSuggestController = null;
let nlSuggestRequestToken = 0;

function renderNaturalLanguageSuggestions(data){
  const panel = document.getElementById('nlSuggestions');
  const parsed = data.parsed || {};
  const suggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
  pendingNaturalLanguageQuery = null;

  if(data.requires_service_suggestion){
    panel.innerHTML = `
      <div class="nl-suggestion-title">Choose a service to refine your search</div>
      <div class="nl-suggestion-copy">I couldn't confidently identify the service type. Pick an idea below to preview it before searching.</div>
      <div class="nl-suggestion-choices">
        ${suggestions.map((suggestion) => {
          const query = typeof suggestion === 'string' ? suggestion : suggestion.query;
          const label = typeof suggestion === 'string' ? suggestion : suggestion.label;
          return `<button type="button" class="btn-ghost" data-nl-query="${escapeHtml(query)}">${escapeHtml(label)}</button>`;
        }).join('')}
      </div>
    `;
  } else {
    const subcatLabels = CATEGORIES.flatMap((category) => category.subcats)
      .filter((subcat) => (parsed.subcats || []).includes(subcat.key))
      .map((subcat) => subcat.label);
    const radiusM = Number(parsed.radius_m) || 2000;
    const radiusLabel = radiusM >= 1000
      ? `${(radiusM / 1000).toFixed(1).replace(/\.0$/, '')} km`
      : `${radiusM} m`;
    const travelLabels = {driving:'Drive', walking:'Walk', cycling:'Cycle'};
    const summary = [
      subcatLabels.length ? subcatLabels.join(', ') : 'All service types',
      parsed.location_name
        ? `Near ${parsed.location_name}`
        : originLatLng ? 'Near selected map location' : 'Central Ahmedabad',
      `Within ${radiusLabel}`,
      travelLabels[parsed.travel_mode] || 'Drive',
    ].filter(Boolean).join(' · ');
    const corrections = Array.isArray(data.corrections) ? data.corrections : [];
    const correctionText = corrections.length
      ? `Interpreted ${corrections.map((correction) => `“${escapeHtml(correction.from)}” as “${escapeHtml(correction.to)}”`).join(', ')}.`
      : '';
    pendingNaturalLanguageQuery = data.suggested_query || document.getElementById('nlInput').value.trim();
    panel.innerHTML = `
      <div class="nl-suggestion-title">Suggested interpretation</div>
      <div class="nl-suggestion-copy">${escapeHtml(summary)}</div>
      ${correctionText ? `<div class="nl-correction">${correctionText}</div>` : ''}
      <div class="nl-suggestion-actions">
        <button type="button" class="btn-primary" data-nl-action="confirm">Search this</button>
        <button type="button" class="btn-ghost" data-nl-action="edit">Edit query</button>
      </div>
    `;
  }
  panel.hidden = false;
}

async function suggestNaturalLanguageSearch(query) {
  const input = document.getElementById('nlInput');
  const statusEl = document.getElementById('nlStatus');
  const suggestionsEl = document.getElementById('nlSuggestions');
  if (nlSuggestController) nlSuggestController.abort();
  const controller = new AbortController();
  nlSuggestController = controller;
  const requestToken = ++nlSuggestRequestToken;

  statusEl.className = 'status-line active';
  statusEl.textContent = 'Looking for suggestions…';

  try {
    const body = { query };
    if (originLatLng) {
      body.lat = originLatLng.lat;
      body.lon = originLatLng.lng;
    }

    const res = await fetch(`${BACKEND_BASE}/api/search/nl/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (requestToken !== nlSuggestRequestToken || input.value.trim() !== query) return;

    renderNaturalLanguageSuggestions(data);
    statusEl.className = data.requires_service_suggestion ? 'status-line' : 'status-line ok';
    statusEl.textContent = data.requires_service_suggestion
      ? 'Choose a service suggestion, then press Go.'
      : 'Suggestion ready. Press Go to search.';
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (requestToken !== nlSuggestRequestToken) return;
    statusEl.className = 'status-line err';
    statusEl.textContent = `Suggestions are temporarily unavailable: ${err.message}`;
  } finally {
    if (requestToken === nlSuggestRequestToken) nlSuggestController = null;
  }
}

async function executeNaturalLanguageSearch(query){
  const input = document.getElementById('nlInput');
  const statusEl = document.getElementById('nlStatus');
  const btn = document.getElementById('nlBtn');
  const suggestionsEl = document.getElementById('nlSuggestions');
  if(query.length < 3){
    statusEl.className = 'status-line err';
    statusEl.textContent = 'Type at least 3 characters to search.';
    return;
  }

  clearTimeout(nlSuggestTimer);
  nlSuggestRequestToken++;
  if(nlSuggestController){
    nlSuggestController.abort();
    nlSuggestController = null;
  }
  input.value = query;
  btn.disabled = true;
  btn.textContent = 'Searching…';
  suggestionsEl.querySelectorAll('button').forEach((button) => { button.disabled = true; });
  statusEl.className = 'status-line active';
  statusEl.textContent = 'Searching services…';

  try {
    const body = { query };
    if (originLatLng) {
      body.lat = originLatLng.lat;
      body.lon = originLatLng.lng;
    }

    const res = await fetch(`${BACKEND_BASE}/api/search/nl`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    // Use the full search result mode for routes, score, and export.
    setDataSource('backend');

    // Apply parsed travel mode
    const mode = data.parsed.travel_mode || 'driving';
    travelMode = mode;
    document.querySelectorAll('#travelModeToggle .mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });

    // Apply parsed radius (clamped to slider range for visual consistency)
    const km = Math.max(0.25, Math.min(15, Math.round((data.parsed.radius_m / 1000) * 4) / 4));
    document.getElementById('radiusSlider').value = km;
    document.getElementById('radiusVal').textContent = km;
    drawBuffer();

    // Update origin from resolved institution/landmark
    if (data.origin && data.origin.lat != null && data.origin.lon != null) {
      setOrigin(data.origin.lat, data.origin.lon, data.origin.label, true);
    }

    // Populate results directly from NL endpoint
    lastResults = data.results
      .map(backendRowToResult)
      .filter(Boolean)
      .sort((a, b) => a.dist - b.dist);
    drawMarkersAndList();
    fetchAndRenderScore();

    suggestionsEl.hidden = true;
    suggestionsEl.innerHTML = '';
    pendingNaturalLanguageQuery = null;
    statusEl.className = 'status-line ok';
    statusEl.textContent = `[${data.parser}] ${data.explanation} — ${data.count} found.`;
  } catch (err) {
    statusEl.className = 'status-line err';
    statusEl.textContent = `Search is temporarily unavailable: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Go';
    suggestionsEl.querySelectorAll('button').forEach((button) => { button.disabled = false; });
  }
}

const nlInput = document.getElementById('nlInput');
document.getElementById('nlBtn').addEventListener('click', () => {
  executeNaturalLanguageSearch(nlInput.value.trim());
});
nlInput.addEventListener('input', () => {
  const query = nlInput.value.trim();
  clearTimeout(nlSuggestTimer);
  nlSuggestRequestToken++;
  if(nlSuggestController){
    nlSuggestController.abort();
    nlSuggestController = null;
  }
  pendingNaturalLanguageQuery = null;
  const suggestionsEl = document.getElementById('nlSuggestions');
  suggestionsEl.hidden = true;
  suggestionsEl.innerHTML = '';
  const statusEl = document.getElementById('nlStatus');
  if(query.length < 3){
    statusEl.className = 'status-line';
    statusEl.textContent = '';
    return;
  }
  nlSuggestTimer = setTimeout(() => suggestNaturalLanguageSearch(query), 500);
});
nlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    executeNaturalLanguageSearch(nlInput.value.trim());
  }
});
document.getElementById('nlSuggestions').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.nlAction === 'confirm' && pendingNaturalLanguageQuery) {
    executeNaturalLanguageSearch(pendingNaturalLanguageQuery);
  } else if (button.dataset.nlAction === 'edit') {
    document.getElementById('nlSuggestions').hidden = true;
    document.getElementById('nlInput').focus();
  } else if (button.dataset.nlQuery) {
    nlInput.value = button.dataset.nlQuery;
    suggestNaturalLanguageSearch(nlInput.value.trim());
  }
});

/* ============================================================
   TRAVEL MODE, CONVENIENCE SCORE, DENSITY GRID & EXPORT
   ============================================================ */
document.querySelectorAll('#travelModeToggle .mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    if (!mode || mode === travelMode) return;
    travelMode = mode;
    document.querySelectorAll('#travelModeToggle .mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    if (lastResults.length && originLatLng) {
      const selectedItem = lastResults.find((item) => item.id === selectedRouteId);
      routeRunToken++;
      routeLayer.clearLayers();
      lastResults.forEach((item) => {
        item._route = null;
        if (item._marker) {
          item._marker.setTooltipContent(buildTooltipHTML(item));
          item._marker.setPopupContent(buildPopupHTML(item));
        }
      });
      renderResultsList();
      selectedCardEl = selectedItem ? selectedItem._cardEl : null;
      if (selectedCardEl) selectedCardEl.classList.add('selected');
      if (selectedItem) {
        selectRoute(selectedItem);
      } else {
        selectedRouteId = null;
        hideDirectionsPanel();
      }
    }
  });
});

async function fetchAndRenderScore() {
  const section = document.getElementById('analyticsSection');
  if (!originLatLng || dataSource !== 'backend') {
    if (section) section.style.display = 'none';
    return;
  }
  section.style.display = '';
  const radiusM = Math.max(200, Math.min(15000, Math.round(parseFloat(document.getElementById('radiusSlider').value) * 1000)));

  try {
    const res = await fetch(
      `${BACKEND_BASE}/api/score?lat=${originLatLng.lat}&lon=${originLatLng.lng}&radius=${radiusM}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    lastScoreData = data;
    updateOriginTooltip();

    document.getElementById('scoreVal').textContent = data.total_score;
    document.getElementById('scoreTier').textContent = data.tier;
    document.getElementById('scoreMeta').textContent = `${(data.radius_m / 1000).toFixed(1)} km radius`;

    const barsEl = document.getElementById('scoreBars');
    barsEl.innerHTML = data.categories
      .map(
        (c) => `
        <div class="score-bar-row" title="${escapeHtml(c.label)}: ${c.count} found${c.nearest_m != null ? `, nearest ${c.nearest_m}m` : ''}">
          <span class="score-bar-label">${escapeHtml(c.label)}</span>
          <div class="score-bar-track">
            <div class="score-bar-fill" style="width:${c.score}%; background:${escapeHtml(c.color || '#7cff9e')};"></div>
          </div>
          <span class="score-bar-val">${c.score}</span>
        </div>`
      )
      .join('');

    document.getElementById('analyticsStatus').textContent = data.data_note || '';
  } catch (err) {
    document.getElementById('analyticsStatus').textContent = `Score unavailable: ${err.message}`;
  }
}

async function loadDensityGrid() {
  const statusEl = document.getElementById('analyticsStatus');
  if (!originLatLng || dataSource !== 'backend') {
    statusEl.textContent = 'The density grid is unavailable for this search.';
    return;
  }
  const radiusM = Math.max(200, Math.min(20000, Math.round(parseFloat(document.getElementById('radiusSlider').value) * 1000)));
  const subcats = encodeURIComponent([...activeSubcats].join(','));

  statusEl.textContent = 'Computing UTM 43N density grid…';
  try {
    const res = await fetch(
      `${BACKEND_BASE}/api/analytics/density?lat=${originLatLng.lat}&lon=${originLatLng.lng}&radius=${radiusM}&cell_m=300&subcats=${subcats}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fc = await res.json();
    densityLayer.clearLayers();

    if (!fc.features.length) {
      statusEl.textContent = 'No services in this radius to bin into a density grid.';
      return;
    }

    const layer = L.geoJSON(fc, {
      style: (feature) => {
        const t = feature.properties.intensity || 0;
        const opacity = 0.14 + t * 0.46;
        const color = t > 0.66 ? '#ff6b5e' : t > 0.33 ? '#ffb347' : '#7cff9e';
        return {
          color,
          weight: 1,
          fillColor: color,
          fillOpacity: opacity,
        };
      },
      onEachFeature: (feature, lyr) => {
        const p = feature.properties;
        lyr.bindTooltip(
          `<b>${p.count}</b> service${p.count === 1 ? '' : 's'}<br>${p.density_per_km2}/km² (300m cell)`,
          { sticky: true, className: 'service-tooltip' }
        );
      },
    });
    densityLayer.addLayer(layer);
    statusEl.textContent = `Density grid: ${fc.features.length} cells (300m UTM 43N), ${fc.metadata.total_points} points.`;
  } catch (err) {
    statusEl.textContent = `Density grid failed: ${err.message}`;
  }
}

document.getElementById('toggleDensityBtn').addEventListener('click', async () => {
  const btn = document.getElementById('toggleDensityBtn');
  if (densityVisible) {
    densityVisible = false;
    densityLayer.clearLayers();
    btn.classList.remove('active');
    btn.textContent = 'Show Density Grid';
    return;
  }
  densityVisible = true;
  btn.classList.add('active');
  btn.textContent = 'Hide Density Grid';
  await loadDensityGrid();
});

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportResults(format) {
  if (!lastResults.length || !originLatLng) return;

  if (dataSource === 'backend') {
    const radiusM = Math.round(parseFloat(document.getElementById('radiusSlider').value) * 1000);
    const subcats = encodeURIComponent([...activeSubcats].join(','));
    const url = `${BACKEND_BASE}/api/services/export?format=${format}&lat=${originLatLng.lat}&lon=${originLatLng.lng}&radius=${radiusM}&subcats=${subcats}`;
    window.open(url, '_blank', 'noopener');
    return;
  }

  if (format === 'geojson') {
    const fc = {
      type: 'FeatureCollection',
      features: lastResults.map((r) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
        properties: {
          id: r.id,
          name: r.name,
          category: r.cat.id,
          subcategory: r.sub.key,
          distance_m: Math.round(r.dist * 1000),
          address: r.address || null,
          phone: r.phone || null,
          website: r.website || null,
          opening_hours: r.hours || null,
          operator_type: r.operatorType || null,
        },
      })),
    };
    triggerDownload('proximity-services.geojson', JSON.stringify(fc, null, 2), 'application/geo+json');
    return;
  }

  const csvCell = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = ['id', 'name', 'category', 'subcategory', 'distance_m', 'lat', 'lon', 'address', 'phone', 'website', 'opening_hours', 'operator_type'];
  const lines = [headers.join(',')];
  lastResults.forEach((r) => {
    const row = {
      id: r.id,
      name: r.name,
      category: r.cat.id,
      subcategory: r.sub.key,
      distance_m: Math.round(r.dist * 1000),
      lat: r.lat,
      lon: r.lon,
      address: r.address,
      phone: r.phone,
      website: r.website,
      opening_hours: r.hours,
      operator_type: r.operatorType,
    };
    lines.push(headers.map((h) => csvCell(row[h])).join(','));
  });
  triggerDownload('proximity-services.csv', lines.join('\n') + '\n', 'text/csv;charset=utf-8');
}

document.getElementById('exportGeojsonBtn').addEventListener('click', () => exportResults('geojson'));
document.getElementById('exportCsvBtn').addEventListener('click', () => exportResults('csv'));

/* ============================================================
   SEARCH MODE
   ============================================================ */
function setDataSource(source) {
  dataSource = source;
  if (source !== 'backend') {
    const analyticsSection = document.getElementById('analyticsSection');
    if (analyticsSection) analyticsSection.style.display = 'none';
    if (densityLayer) densityLayer.clearLayers();
    densityVisible = false;
  }
}