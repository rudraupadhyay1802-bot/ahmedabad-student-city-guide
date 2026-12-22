require('dotenv').config();
const pool = require('./db');

// Central Ahmedabad bounding box (kept focused per current scope)
const DEFAULT_BBOX = { south: 22.98, west: 72.50, north: 23.10, east: 72.62 };

const OVERPASS_MIRRORS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const REQUEST_HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
  'User-Agent': 'Proximity-Ahmedabad-Student-WebGIS/2.0 (portfolio project)',
  'Accept': 'application/json',
};

// Track last healthy mirror & temporary cooldowns for broken mirrors
let stickyMirrorIndex = 0;
const mirrorCooldownUntil = new Map(); // url -> timestamp ms

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    all: false,
    subcats: null, // null -> default 5 if --all not set
    gridSize: 1,   // Central Ahmedabad is compact; 1x1 is fast and avoids extra requests
    delayMs: 1000,
    bbox: { ...DEFAULT_BBOX },
  };

  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--all') opts.all = true;
    else if (arg.startsWith('--subcats=')) {
      opts.subcats = arg
        .slice('--subcats='.length)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[a-z_]{1,30}$/.test(s));
    } else if (arg.startsWith('--grid=')) {
      const n = parseInt(arg.slice('--grid='.length), 10);
      if (Number.isInteger(n) && n >= 1 && n <= 4) opts.gridSize = n;
    } else if (arg.startsWith('--delay=')) {
      const ms = parseInt(arg.slice('--delay='.length), 10);
      if (Number.isInteger(ms) && ms >= 0 && ms <= 30000) opts.delayMs = ms;
    }
  }
  return opts;
}

function bboxToOverpassString(box) {
  return `${box.south},${box.west},${box.north},${box.east}`;
}

function splitBBox(box, rows, cols) {
  const latStep = (box.north - box.south) / rows;
  const lonStep = (box.east - box.west) / cols;
  const boxes = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      boxes.push({
        south: Number((box.south + r * latStep).toFixed(6)),
        north: Number((box.south + (r + 1) * latStep).toFixed(6)),
        west: Number((box.west + c * lonStep).toFixed(6)),
        east: Number((box.west + (c + 1) * lonStep).toFixed(6)),
      });
    }
  }
  return boxes;
}

async function fetchTagMappings(opts) {
  const filterByList = !opts.all && Array.isArray(opts.subcats) && opts.subcats.length > 0;
  const query = opts.all
    ? `SELECT s.id AS subcategory_id, s.slug AS subcategory_slug,
              s.category_id, m.tag_key, m.tag_value
       FROM subcategories s
       JOIN osm_tag_mappings m ON m.subcategory_id = s.id
       WHERE s.osm_available = TRUE
       ORDER BY s.slug, m.tag_key, m.tag_value`
    : filterByList
      ? `SELECT s.id AS subcategory_id, s.slug AS subcategory_slug,
                s.category_id, m.tag_key, m.tag_value
         FROM subcategories s
         JOIN osm_tag_mappings m ON m.subcategory_id = s.id
         WHERE s.slug = ANY($1) AND s.osm_available = TRUE
         ORDER BY s.slug, m.tag_key, m.tag_value`
      : `SELECT s.id AS subcategory_id, s.slug AS subcategory_slug,
                s.category_id, m.tag_key, m.tag_value
         FROM subcategories s
         JOIN osm_tag_mappings m ON m.subcategory_id = s.id
         WHERE s.slug = ANY($1) AND s.osm_available = TRUE
         ORDER BY s.slug, m.tag_key, m.tag_value`;

  const params = opts.all
    ? []
    : filterByList
      ? [opts.subcats]
      : [['hospital', 'clinic', 'college', 'library', 'bank']];

  const result = await pool.query(query, params);
  return result.rows;
}

function stripHtml(text) {
  return String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

async function queryOverpassWithMirrors(query, label) {
  const now = Date.now();
  const order = [
    stickyMirrorIndex,
    ...OVERPASS_MIRRORS.map((_, i) => i).filter((i) => i !== stickyMirrorIndex),
  ];

  // Try mirrors not currently on cooldown; if all are cooled down, try the full order
  const candidates = order.filter((i) => (mirrorCooldownUntil.get(OVERPASS_MIRRORS[i]) || 0) <= now);
  const mirrorsToTry = candidates.length ? candidates : order;

  for (let attempt = 0; attempt < mirrorsToTry.length; attempt++) {
    const idx = mirrorsToTry[attempt];
    const mirror = OVERPASS_MIRRORS[idx];
    try {
      const res = await fetch(mirror, {
        method: 'POST',
        headers: REQUEST_HEADERS,
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(30000),
      });
      const text = await res.text();
      if (res.ok && text.trimStart().startsWith('{')) {
        const json = JSON.parse(text);
        if (json.remark && /runtime error|timeout/i.test(json.remark)) {
          console.error(`  [${label}] ${mirror} -> Overpass remark: ${json.remark}`);
          mirrorCooldownUntil.set(mirror, Date.now() + 60_000);
          continue;
        }
        stickyMirrorIndex = idx;
        mirrorCooldownUntil.delete(mirror);
        return json;
      }

      const reason = stripHtml(text).slice(0, 140) || `HTTP ${res.status} ${res.statusText}`;
      console.error(`  [${label}] ${mirror} -> ${reason}`);

      // Cool down broken/overloaded mirrors so we don't stall on every subcategory
      const cooldownMs = /open64|Unix_Socket/i.test(reason) ? 10 * 60_000 : 2 * 60_000;
      mirrorCooldownUntil.set(mirror, Date.now() + cooldownMs);
    } catch (err) {
      if (err.name === 'TimeoutError') {
        console.error(`  [${label}] ${mirror} -> timed out after 30s`);
      } else {
        console.error(`  [${label}] ${mirror} -> network error: ${err.message}`);
      }
      mirrorCooldownUntil.set(mirror, Date.now() + 2 * 60_000);
    }
    await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  return null;
}

async function upsertElements(elements, subcategoryId, categoryId) {
  let inserted = 0;
  let updated = 0;

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;

    const tags = el.tags || {};
    const name = tags.name || tags['name:en'] || tags['name:gu'] || null;
    if (!name) continue;

    const address =
      [tags['addr:housenumber'], tags['addr:street'], tags['addr:suburb'], tags['addr:city']]
        .filter(Boolean)
        .join(', ') || null;
    const description = tags.description || null;
    const phone = tags.phone || tags['contact:phone'] || null;
    const website = tags.website || tags['contact:website'] || null;
    const openingHours = tags.opening_hours || null;
    const operatorType = tags['operator:type'] || tags.ownership || null;
    const sourceId = `${el.type}/${el.id}`;

    const result = await pool.query(
      `INSERT INTO services
         (name, description, category_id, subcategory_id, address, phone, website,
          opening_hours, operator_type, source, source_id, city, geom)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'OpenStreetMap',$10,'Ahmedabad',
               ST_SetSRID(ST_MakePoint($11,$12),4326))
       ON CONFLICT (source, source_id) DO UPDATE SET
         name          = EXCLUDED.name,
         description   = COALESCE(EXCLUDED.description, services.description),
         address       = COALESCE(EXCLUDED.address, services.address),
         phone         = COALESCE(EXCLUDED.phone, services.phone),
         website       = COALESCE(EXCLUDED.website, services.website),
         opening_hours = COALESCE(EXCLUDED.opening_hours, services.opening_hours),
         operator_type = COALESCE(EXCLUDED.operator_type, services.operator_type),
         geom          = EXCLUDED.geom
       RETURNING (xmax = 0) AS was_inserted`,
      [
        name,
        description,
        categoryId,
        subcategoryId,
        address,
        phone,
        website,
        openingHours,
        operatorType,
        sourceId,
        lon,
        lat,
      ]
    );

    if (result.rows[0].was_inserted) inserted++;
    else updated++;
  }

  return { inserted, updated };
}

async function syncEducationalInstitutions() {
  const insertedRes = await pool.query(
    `INSERT INTO educational_institutions
       (name, institution_type, address, website, source, source_id, city, geom)
     SELECT s.name, sc.label, s.address, s.website, s.source, s.source_id, s.city, s.geom
     FROM services s
     JOIN subcategories sc ON sc.id = s.subcategory_id
     WHERE sc.slug = 'college' AND s.source_id IS NOT NULL
     ON CONFLICT (source, source_id) DO UPDATE SET
       name             = EXCLUDED.name,
       institution_type = EXCLUDED.institution_type,
       address          = COALESCE(EXCLUDED.address, educational_institutions.address),
       website          = COALESCE(EXCLUDED.website, educational_institutions.website),
       geom             = EXCLUDED.geom`
  );

  // Remove hand-seeded duplicates now superseded by OSM rows
  const dedupRes = await pool.query(
    `DELETE FROM educational_institutions e
     WHERE e.source_id IS NULL
       AND EXISTS (
         SELECT 1 FROM educational_institutions o
         WHERE o.source_id IS NOT NULL AND lower(o.name) = lower(e.name)
       )`
  );

  console.log(
    `Synced educational_institutions (${insertedRes.rowCount} upserted, ${dedupRes.rowCount} hand-seeded duplicates removed).`
  );
}

async function importSubcategorySplit(subcategoryId, subcategorySlug, categoryId, tagPairs, opts) {
  const subBoxes = splitBBox(opts.bbox, opts.gridSize, opts.gridSize);
  let totalFetched = 0;
  let totalInserted = 0;
  let totalUpdated = 0;

  for (let i = 0; i < subBoxes.length; i++) {
    const box = subBoxes[i];
    const clauses = tagPairs
      .map(({ tag_key, tag_value }) => `nwr["${tag_key}"="${tag_value}"](${bboxToOverpassString(box)});`)
      .join('');
    const query = `[out:json][timeout:25];(${clauses});out center;`;

    if (opts.dryRun) {
      console.log(`  [dry-run] ${subcategorySlug} cell ${i + 1}/${subBoxes.length}: ${bboxToOverpassString(box)}`);
      continue;
    }

    const data = await queryOverpassWithMirrors(query, `${subcategorySlug} q${i + 1}`);
    if (!data) {
      console.log(`  ${subcategorySlug} cell ${i + 1}/${subBoxes.length}: all mirrors failed`);
      continue;
    }

    const elements = data.elements || [];
    const { inserted, updated } = await upsertElements(elements, subcategoryId, categoryId);
    console.log(
      `  ${subcategorySlug} cell ${i + 1}/${subBoxes.length}: fetched ${elements.length}, inserted ${inserted}, updated ${updated}`
    );
    totalFetched += elements.length;
    totalInserted += inserted;
    totalUpdated += updated;

    if (opts.delayMs > 0) {
      await new Promise((r) => setTimeout(r, opts.delayMs));
    }
  }

  return { fetched: totalFetched, inserted: totalInserted, updated: totalUpdated };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const mappings = await fetchTagMappings(opts);

  const bySubcat = new Map();
  for (const row of mappings) {
    if (!bySubcat.has(row.subcategory_id)) {
      bySubcat.set(row.subcategory_id, {
        slug: row.subcategory_slug,
        categoryId: row.category_id,
        tags: [],
      });
    }
    bySubcat.get(row.subcategory_id).tags.push({
      tag_key: row.tag_key,
      tag_value: row.tag_value,
    });
  }

  console.log(
    `Central Ahmedabad OSM Import ${opts.dryRun ? '(DRY RUN)' : ''}\n` +
      `  BBox: ${bboxToOverpassString(opts.bbox)}\n` +
      `  Grid: ${opts.gridSize}x${opts.gridSize}\n` +
      `  Subcategories (${bySubcat.size}): ${[...bySubcat.values()].map((s) => s.slug).join(', ')}\n`
  );

  let totalFetched = 0;
  let totalInserted = 0;
  let totalUpdated = 0;

  for (const [subcategoryId, info] of bySubcat) {
    console.log(`Processing ${info.slug}...`);
    const { fetched, inserted, updated } = await importSubcategorySplit(
      subcategoryId,
      info.slug,
      info.categoryId,
      info.tags,
      opts
    );
    if (!opts.dryRun) {
      console.log(
        `${info.slug} TOTAL: fetched ${fetched}, inserted ${inserted}, updated ${updated}\n`
      );
    }
    totalFetched += fetched;
    totalInserted += inserted;
    totalUpdated += updated;
  }

  if (!opts.dryRun && [...bySubcat.values()].some((s) => s.slug === 'college')) {
    await syncEducationalInstitutions();
  }

  console.log(
    `\nDone${opts.dryRun ? ' (dry run)' : ''}. Fetched: ${totalFetched}, inserted: ${totalInserted}, updated: ${totalUpdated}`
  );
  await pool.end();
}

main().catch((err) => {
  console.error('Import failed:', err);
  pool.end();
  process.exit(1);
});
