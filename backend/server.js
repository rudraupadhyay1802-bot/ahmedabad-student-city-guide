require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const pool = require('./db');
const { parseNaturalLanguageQuery } = require('./nl-parser');

const app = express();

// ------------------------------------------------------------
// Middleware: Security headers, CORS, rate limiting, JSON body
// ------------------------------------------------------------
app.use(helmet());

const defaultOrigins = [
  'http://localhost:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const effectiveOrigins = allowedOrigins.length ? allowedOrigins : defaultOrigins;

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (no Origin), local file:// ('null'), wildcard, or allowlisted origins
      if (
        !origin ||
        origin === 'null' ||
        effectiveOrigins.includes('*') ||
        effectiveOrigins.includes(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
  })
);

app.use(express.json({ limit: '100kb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again in a minute.' },
});
app.use('/api', apiLimiter);

// ------------------------------------------------------------
// Validation helpers
// ------------------------------------------------------------
function parseSubcats(raw) {
  if (raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return [];
  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[a-z_]{1,30}$/.test(s))
    .slice(0, 40);
}

function parseCoords(rawLat, rawLon) {
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { error: 'lat and lon are required and must be valid numbers.' };
  }
  if (lat < -90 || lat > 90) {
    return { error: 'lat must be between -90 and 90.' };
  }
  if (lon < -180 || lon > 180) {
    return { error: 'lon must be between -180 and 180.' };
  }
  return { lat, lon };
}

const SERVICE_SELECT_FIELDS = `
  s.id,
  s.name,
  s.description,
  s.address,
  s.phone,
  s.website,
  s.opening_hours,
  s.operator_type,
  s.price_type,
  s.price_min,
  s.price_max,
  s.currency,
  ST_Y(s.geom) AS lat,
  ST_X(s.geom) AS lon,
  sc.slug AS subcategory,
  c.slug AS category
`;

// ------------------------------------------------------------
// Routes
// ------------------------------------------------------------

// GET /api/health
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      db: 'connected',
      uptime_s: Math.round(process.uptime()),
    });
  } catch (err) {
    console.error('Health check DB error:', err.message);
    res.status(503).json({
      status: 'degraded',
      db: 'disconnected',
      uptime_s: Math.round(process.uptime()),
    });
  }
});

// GET /api/services/radius?lat=..&lon=..&radius=..&subcats=..
app.get('/api/services/radius', async (req, res, next) => {
  const coords = parseCoords(req.query.lat, req.query.lon);
  if (coords.error) {
    return res.status(400).json({ error: coords.error });
  }

  const radiusMeters = Number(req.query.radius);
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0 || radiusMeters > 50000) {
    return res
      .status(400)
      .json({ error: 'radius must be a number between 1 and 50000 meters.' });
  }

  const subcats = parseSubcats(req.query.subcats);
  if (Array.isArray(subcats) && subcats.length === 0) {
    return res.json({ count: 0, results: [] });
  }

  try {
    const result = await pool.query(
      `SELECT
         ${SERVICE_SELECT_FIELDS},
         ROUND(ST_Distance(
           s.geom::geography,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
         )) AS distance_m
       FROM services s
       JOIN subcategories sc ON sc.id = s.subcategory_id
       JOIN categories c ON c.id = s.category_id
       WHERE ST_DWithin(
         s.geom::geography,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3
       )
       AND ($4::text[] IS NULL OR sc.slug = ANY($4::text[]))
       ORDER BY distance_m`,
      [coords.lon, coords.lat, radiusMeters, subcats]
    );
    res.json({ count: result.rows.length, results: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/services/nearest?lat=..&lon=..&limit=..&subcats=..
app.get('/api/services/nearest', async (req, res, next) => {
  const coords = parseCoords(req.query.lat, req.query.lon);
  if (coords.error) {
    return res.status(400).json({ error: coords.error });
  }

  const rawLimit = req.query.limit === undefined ? 5 : Number(req.query.limit);
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
    return res.status(400).json({ error: 'limit must be an integer between 1 and 100.' });
  }

  const subcats = parseSubcats(req.query.subcats);
  if (Array.isArray(subcats) && subcats.length === 0) {
    return res.json({ count: 0, results: [] });
  }

  try {
    const result = await pool.query(
      `SELECT
         ${SERVICE_SELECT_FIELDS},
         ROUND(ST_Distance(
           s.geom::geography,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
         )) AS distance_m
       FROM services s
       JOIN subcategories sc ON sc.id = s.subcategory_id
       JOIN categories c ON c.id = s.category_id
       WHERE ($4::text[] IS NULL OR sc.slug = ANY($4::text[]))
       ORDER BY s.geom <-> ST_SetSRID(ST_MakePoint($1, $2), 4326)
       LIMIT $3`,
      [coords.lon, coords.lat, rawLimit, subcats]
    );
    res.json({ count: result.rows.length, results: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/institutions/search?q=..
app.get('/api/institutions/search', async (req, res, next) => {
  const q = String(req.query.q || '').trim();

  if (q.length < 2 || q.length > 100) {
    return res.status(400).json({ error: 'q must be between 2 and 100 characters.' });
  }

  try {
    const result = await pool.query(
      `SELECT
         id, name, institution_type, address, website,
         ST_Y(geom) AS lat, ST_X(geom) AS lon
       FROM educational_institutions
       WHERE name ILIKE $1
       ORDER BY name
       LIMIT 10`,
      [`%${q}%`]
    );
    res.json({ count: result.rows.length, results: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/categories — full taxonomy, with subcategories nested
app.get('/api/categories', async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         c.slug AS category_slug, c.label AS category_label, c.color,
         s.slug AS subcategory_slug, s.label AS subcategory_label,
         s.glyph, s.budget_eligible, s.osm_available
       FROM categories c
       JOIN subcategories s ON s.category_id = c.id
       ORDER BY c.label, s.label`
    );

    const grouped = {};
    for (const row of result.rows) {
      if (!grouped[row.category_slug]) {
        grouped[row.category_slug] = {
          slug: row.category_slug,
          label: row.category_label,
          color: row.color,
          subcategories: [],
        };
      }
      grouped[row.category_slug].subcategories.push({
        slug: row.subcategory_slug,
        label: row.subcategory_label,
        glyph: row.glyph,
        budgetEligible: row.budget_eligible,
        osmAvailable: row.osm_available,
      });
    }

    res.json({ categories: Object.values(grouped) });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// Multi-modal Routing Proxy (in-memory TTL cache + fallback)
// ------------------------------------------------------------
const ROUTE_CACHE_MAX = 500;
const ROUTE_CACHE_TTL_MS = 30 * 60 * 1000;
const routeCache = new Map();

const ROUTE_PROFILES = {
  driving: {
    base: 'https://router.project-osrm.org/route/v1/driving/',
    label: 'drive',
  },
  walking: {
    base: 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/',
    label: 'walk',
  },
  cycling: {
    base: 'https://routing.openstreetmap.de/routed-bike/route/v1/bike/',
    label: 'cycle',
  },
};

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function cacheRoute(key, value) {
  if (routeCache.size >= ROUTE_CACHE_MAX) {
    const oldestKey = routeCache.keys().next().value;
    routeCache.delete(oldestKey);
  }
  routeCache.set(key, { value, expiresAt: Date.now() + ROUTE_CACHE_TTL_MS });
}

function formatOsrmStep(step) {
  const m = step.maneuver || {};
  const type = m.type || 'continue';
  const mod = m.modifier ? ` ${m.modifier}` : '';
  const road = step.name ? ` onto ${step.name}` : '';
  let instruction = 'Continue';

  if (type === 'depart') instruction = `Head${mod}${step.name ? ` on ${step.name}` : ''}`;
  else if (type === 'arrive') instruction = 'Arrive at destination';
  else if (type === 'turn' || type === 'end of road' || type === 'fork') {
    instruction = `Turn${mod}${road}`;
  } else if (type === 'roundabout' || type === 'rotary') {
    instruction = `Take roundabout${m.exit ? ` (exit ${m.exit})` : ''}${road}`;
  } else if (type === 'merge') {
    instruction = `Merge${mod}${road}`;
  } else {
    instruction = `${type.replace(/_/g, ' ')}${mod}${road}`;
    instruction = instruction.charAt(0).toUpperCase() + instruction.slice(1);
  }

  return {
    instruction: instruction.trim(),
    distance_m: Math.round(step.distance || 0),
    duration_s: Math.round(step.duration || 0),
  };
}

// GET /api/route?fromLat=..&fromLon=..&toLat=..&toLon=..&mode=driving|walking|cycling
app.get('/api/route', async (req, res) => {
  const from = parseCoords(req.query.fromLat, req.query.fromLon);
  if (from.error) return res.status(400).json({ error: `from: ${from.error}` });

  const to = parseCoords(req.query.toLat, req.query.toLon);
  if (to.error) return res.status(400).json({ error: `to: ${to.error}` });

  const mode = String(req.query.mode || 'driving').toLowerCase();
  const profile = ROUTE_PROFILES[mode];
  if (!profile) {
    return res
      .status(400)
      .json({ error: 'mode must be one of: driving, walking, cycling.' });
  }

  const key = `${mode}:${from.lat.toFixed(5)},${from.lon.toFixed(5)}:${to.lat.toFixed(5)},${to.lon.toFixed(5)}`;
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ...cached.value, cached: true });
  }

  try {
    const url = `${profile.base}${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson&steps=true`;
    const upstream = await fetch(url, {
      headers: { 'User-Agent': 'Proximity-Ahmedabad-Student-WebGIS/2.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      throw new Error(`Upstream HTTP ${upstream.status}`);
    }
    const data = await upstream.json();
    const route = data.routes && data.routes[0];
    if (!route) {
      throw new Error('No route returned');
    }

    const rawSteps = route.legs?.[0]?.steps || [];
    const steps = rawSteps.map(formatOsrmStep);

    const payload = {
      mode,
      bucket: 'route',
      fallback: false,
      distance_km: Number((route.distance / 1000).toFixed(3)),
      eta_min: Math.max(1, Math.round(route.duration / 60)),
      geometry: route.geometry,
      steps,
      cached: false,
    };
    cacheRoute(key, payload);
    return res.json(payload);
  } catch (err) {
    const distanceKm = haversineKm(from.lat, from.lon, to.lat, to.lon);
    const fallback = {
      mode,
      bucket: 'direct',
      fallback: true,
      distance_km: Number(distanceKm.toFixed(3)),
      eta_min: null,
      geometry: {
        type: 'LineString',
        coordinates: [
          [from.lon, from.lat],
          [to.lon, to.lat],
        ],
      },
      steps: [],
      cached: false,
    };
    return res.json(fallback);
  }
});

// ------------------------------------------------------------
// Student Convenience / Proximity Score (0-100)
// ------------------------------------------------------------
const SCORE_WEIGHTS = {
  food: 18,
  transport: 18,
  study: 16,
  healthcare: 14,
  daily: 12,
  accommodation: 8,
  finance: 6,
  safety: 4,
  recreation: 4,
};

function scoreTier(total) {
  if (total >= 80) return 'Excellent';
  if (total >= 60) return 'Good';
  if (total >= 35) return 'Moderate';
  return 'Limited';
}

// GET /api/score?lat=..&lon=..&radius=2000
app.get('/api/score', async (req, res, next) => {
  const coords = parseCoords(req.query.lat, req.query.lon);
  if (coords.error) return res.status(400).json({ error: coords.error });

  const radiusMeters = req.query.radius === undefined ? 2000 : Number(req.query.radius);
  if (!Number.isFinite(radiusMeters) || radiusMeters < 200 || radiusMeters > 15000) {
    return res
      .status(400)
      .json({ error: 'radius must be a number between 200 and 15000 meters.' });
  }

  try {
    const result = await pool.query(
      `WITH origin AS (
         SELECT ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography AS geom
       ),
       stats AS (
         SELECT
           s.category_id,
           COUNT(*)::int AS count_within,
           ROUND(MIN(ST_Distance(s.geom::geography, o.geom)))::int AS nearest_m
         FROM services s
         CROSS JOIN origin o
         WHERE ST_DWithin(s.geom::geography, o.geom, $3)
         GROUP BY s.category_id
       )
       SELECT
         c.slug,
         c.label,
         c.color,
         COALESCE(st.count_within, 0)::int AS count_within,
         st.nearest_m
       FROM categories c
       LEFT JOIN stats st ON st.category_id = c.id
       ORDER BY c.label`,
      [coords.lon, coords.lat, radiusMeters]
    );

    let totalWeighted = 0;
    let totalWeight = 0;
    const categories = result.rows.map((row) => {
      const weight = SCORE_WEIGHTS[row.slug] || 0;
      totalWeight += weight;

      let catScore = 0;
      if (row.count_within > 0 && row.nearest_m != null) {
        // 70% proximity (full credit <=300m, linear decay to radius), 30% choice (caps at 5 places)
        const proxNorm =
          row.nearest_m <= 300
            ? 1
            : Math.max(0, 1 - (row.nearest_m - 300) / Math.max(1, radiusMeters - 300));
        const densityNorm = Math.min(1, row.count_within / 5);
        catScore = Math.round((proxNorm * 0.7 + densityNorm * 0.3) * 100);
      }

      const weightedContribution = (catScore * weight) / 100;
      totalWeighted += weightedContribution;

      return {
        slug: row.slug,
        label: row.label,
        color: row.color,
        weight,
        count: row.count_within,
        nearest_m: row.nearest_m,
        score: catScore,
        weighted_contribution: Number(weightedContribution.toFixed(1)),
      };
    });

    // Sort highest-weighted categories first for UI readability
    categories.sort((a, b) => b.weight - a.weight);

    const totalScore = totalWeight > 0 ? Math.round((totalWeighted / totalWeight) * 100) : 0;

    res.json({
      lat: coords.lat,
      lon: coords.lon,
      radius_m: radiusMeters,
      total_score: totalScore,
      tier: scoreTier(totalScore),
      categories,
      data_note: 'Scores reflect the places currently available in each category; coverage may vary by area.',
    });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// Spatial Analytics: Service Density Grid (PostGIS UTM 43N)
// ------------------------------------------------------------
// GET /api/analytics/density?lat=..&lon=..&radius=3000&cell_m=300&subcats=..
app.get('/api/analytics/density', async (req, res, next) => {
  const coords = parseCoords(req.query.lat, req.query.lon);
  if (coords.error) return res.status(400).json({ error: coords.error });

  const radiusMeters = req.query.radius === undefined ? 3000 : Number(req.query.radius);
  if (!Number.isFinite(radiusMeters) || radiusMeters < 200 || radiusMeters > 20000) {
    return res
      .status(400)
      .json({ error: 'radius must be a number between 200 and 20000 meters.' });
  }

  const cellM = req.query.cell_m === undefined ? 300 : Number(req.query.cell_m);
  if (!Number.isFinite(cellM) || cellM < 100 || cellM > 2000) {
    return res
      .status(400)
      .json({ error: 'cell_m must be a number between 100 and 2000 meters.' });
  }

  const subcats = parseSubcats(req.query.subcats);
  if (Array.isArray(subcats) && subcats.length === 0) {
    return res.json({
      type: 'FeatureCollection',
      metadata: { cell_m: cellM, radius_m: radiusMeters, max_count: 0, total_points: 0 },
      features: [],
    });
  }

  try {
    // EPSG:32643 = WGS84 / UTM zone 43N (projected meters for Ahmedabad)
    const result = await pool.query(
      `WITH snapped AS (
         SELECT
           ST_SnapToGrid(ST_Transform(s.geom, 32643), $4::float8, $4::float8) AS cell_pt,
           COUNT(*)::int AS cnt
         FROM services s
         JOIN subcategories sc ON sc.id = s.subcategory_id
         WHERE ST_DWithin(
           s.geom::geography,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           $3
         )
         AND ($5::text[] IS NULL OR sc.slug = ANY($5::text[]))
         GROUP BY cell_pt
       )
       SELECT
         cnt,
         ST_AsGeoJSON(
           ST_Transform(
             ST_MakeEnvelope(
               ST_X(cell_pt) - ($4::float8 / 2.0),
               ST_Y(cell_pt) - ($4::float8 / 2.0),
               ST_X(cell_pt) + ($4::float8 / 2.0),
               ST_Y(cell_pt) + ($4::float8 / 2.0),
               32643
             ),
             4326
           )
         ) AS geom_json
       FROM snapped
       ORDER BY cnt DESC`,
      [coords.lon, coords.lat, radiusMeters, cellM, subcats]
    );

    const maxCount = result.rows.reduce((m, r) => Math.max(m, r.cnt), 0);
    const totalPoints = result.rows.reduce((s, r) => s + r.cnt, 0);
    const cellAreaKm2 = (cellM * cellM) / 1e6;

    const features = result.rows.map((row) => ({
      type: 'Feature',
      geometry: JSON.parse(row.geom_json),
      properties: {
        count: row.cnt,
        density_per_km2: Number((row.cnt / cellAreaKm2).toFixed(1)),
        intensity: maxCount > 0 ? Number((row.cnt / maxCount).toFixed(3)) : 0,
      },
    }));

    res.json({
      type: 'FeatureCollection',
      metadata: {
        cell_m: cellM,
        radius_m: radiusMeters,
        max_count: maxCount,
        total_points: totalPoints,
        crs: 'EPSG:4326 (binned in EPSG:32643 / UTM 43N)',
      },
      features,
    });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// Export Filtered Results as GeoJSON or CSV
// ------------------------------------------------------------
function csvCell(val) {
  if (val == null) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// GET /api/services/export?format=geojson|csv&lat=..&lon=..&radius=..&subcats=..
app.get('/api/services/export', async (req, res, next) => {
  const format = String(req.query.format || 'geojson').toLowerCase();
  if (format !== 'geojson' && format !== 'csv') {
    return res.status(400).json({ error: 'format must be geojson or csv.' });
  }

  const coords = parseCoords(req.query.lat, req.query.lon);
  if (coords.error) return res.status(400).json({ error: coords.error });

  const radiusMeters = Number(req.query.radius);
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0 || radiusMeters > 50000) {
    return res
      .status(400)
      .json({ error: 'radius must be a number between 1 and 50000 meters.' });
  }

  const subcats = parseSubcats(req.query.subcats);
  if (Array.isArray(subcats) && subcats.length === 0) {
    if (format === 'geojson') {
      res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="proximity-services.geojson"');
      return res.send(JSON.stringify({ type: 'FeatureCollection', features: [] }, null, 2));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="proximity-services.csv"');
    return res.send('id,name,category,subcategory,distance_m,lat,lon,address,phone,website,opening_hours,operator_type,price_type,price_min,price_max,currency\n');
  }

  try {
    const result = await pool.query(
      `SELECT
         ${SERVICE_SELECT_FIELDS},
         ROUND(ST_Distance(
           s.geom::geography,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
         )) AS distance_m
       FROM services s
       JOIN subcategories sc ON sc.id = s.subcategory_id
       JOIN categories c ON c.id = s.category_id
       WHERE ST_DWithin(
         s.geom::geography,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3
       )
       AND ($4::text[] IS NULL OR sc.slug = ANY($4::text[]))
       ORDER BY distance_m`,
      [coords.lon, coords.lat, radiusMeters, subcats]
    );

    if (format === 'geojson') {
      const fc = {
        type: 'FeatureCollection',
        features: result.rows.map((r) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
          properties: {
            id: r.id,
            name: r.name,
            category: r.category,
            subcategory: r.subcategory,
            distance_m: Number(r.distance_m),
            address: r.address,
            phone: r.phone,
            website: r.website,
            opening_hours: r.opening_hours,
            operator_type: r.operator_type,
            description: r.description,
            price_type: r.price_type,
            price_min: r.price_min != null ? Number(r.price_min) : null,
            price_max: r.price_max != null ? Number(r.price_max) : null,
            currency: r.currency,
          },
        })),
      };
      res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="proximity-services.geojson"');
      return res.send(JSON.stringify(fc, null, 2));
    }

    const headers = [
      'id', 'name', 'category', 'subcategory', 'distance_m', 'lat', 'lon',
      'address', 'phone', 'website', 'opening_hours', 'operator_type',
      'price_type', 'price_min', 'price_max', 'currency',
    ];
    const lines = [headers.join(',')];
    for (const r of result.rows) {
      lines.push(headers.map((h) => csvCell(r[h])).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="proximity-services.csv"');
    return res.send(lines.join('\n') + '\n');
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// AI Natural-Language Search (Gemini optional + rule-based fallback)
// ------------------------------------------------------------
// POST /api/search/nl  body: { query: string, lat?: number, lon?: number }
app.post('/api/search/nl/suggest', async (req, res, next) => {
  const rawQuery = String(req.body?.query || '').trim();
  if (rawQuery.length < 3 || rawQuery.length > 300) {
    return res.status(400).json({ error: 'query must be between 3 and 300 characters.' });
  }

  try {
    const parsed = await parseNaturalLanguageQuery(rawQuery);
    const explicitAllServices = /\b(all services?|everything|all amenities|anything nearby|anything around)\b/i.test(rawQuery);
    const needsServiceSuggestion = parsed.subcats.length === 0 && !explicitAllServices;
    const fallbackSuggestions = [
      {label:'College / University', service:'colleges'},
      {label:'Library', service:'libraries'},
      {label:'Bookstore', service:'bookstores'},
      {label:'Stationery', service:'stationery'},
      {label:'Printing / Xerox', service:'printing'},
      {label:'Hostel', service:'hostels'},
      {label:'Restaurant', service:'restaurants'},
      {label:'Cafe', service:'cafes'},
      {label:'Fast Food', service:'fast food'},
      {label:'Grocery', service:'grocery stores'},
      {label:'Supermarket', service:'supermarkets'},
      {label:'Convenience Store', service:'convenience stores'},
      {label:'Laundry', service:'laundry'},
      {label:'Salon', service:'salons'},
      {label:'Gym', service:'gyms'},
      {label:'Bus Stop', service:'bus stops'},
      {label:'Metro Station', service:'metro stations'},
      {label:'Railway Station', service:'railway stations'},
      {label:'Fuel Station', service:'fuel stations'},
      {label:'Hospital', service:'hospitals'},
      {label:'Clinic', service:'clinics'},
      {label:'Pharmacy', service:'pharmacies'},
      {label:'Diagnostic Centre', service:'diagnostic centres'},
      {label:'Bank', service:'banks'},
      {label:'ATM', service:'ATMs'},
      {label:'Police Station', service:'police stations'},
      {label:'Fire Station', service:'fire stations'},
      {label:'Park', service:'parks'},
      {label:'Playground', service:'playgrounds'},
      {label:'Sports / Recreation', service:'sports and recreation'},
    ].map(({label, service}) => ({
      label,
      query: `${service} ${rawQuery}`.slice(0, 300),
    }));

    res.json({
      query: rawQuery,
      suggested_query: parsed.suggested_query || rawQuery,
      corrections: parsed.corrections || [],
      requires_service_suggestion: needsServiceSuggestion,
      suggestions: needsServiceSuggestion ? fallbackSuggestions : [],
      parsed: {
        subcats: parsed.subcats,
        location_name: parsed.location_name,
        radius_m: parsed.radius_m,
        travel_mode: parsed.travel_mode,
        limit: parsed.limit,
        max_price: parsed.max_price,
        operator_type: parsed.operator_type,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/search/nl', async (req, res, next) => {
  const rawQuery = String(req.body?.query || '').trim();
  if (rawQuery.length < 3 || rawQuery.length > 300) {
    return res.status(400).json({ error: 'query must be between 3 and 300 characters.' });
  }

  try {
    const parsed = await parseNaturalLanguageQuery(rawQuery);

    // 1. Resolve origin: named institution in PostGIS -> landmark coords -> request lat/lon -> CEPT default
    let origin = null;
    if (parsed.location_name) {
      const inst = await pool.query(
        `SELECT name, ST_Y(geom) AS lat, ST_X(geom) AS lon
         FROM educational_institutions
         WHERE name ILIKE $1
         ORDER BY length(name) ASC
         LIMIT 1`,
        [`%${parsed.location_name}%`]
      );
      if (inst.rows.length) {
        origin = {
          lat: Number(inst.rows[0].lat),
          lon: Number(inst.rows[0].lon),
          label: inst.rows[0].name,
          source: 'database',
        };
      } else if (parsed.fallback_coords) {
        origin = {
          lat: parsed.fallback_coords.lat,
          lon: parsed.fallback_coords.lon,
          label: parsed.location_name,
          source: 'landmark',
        };
      }
    }

    if (!origin && req.body?.lat != null && req.body?.lon != null) {
      const coords = parseCoords(req.body.lat, req.body.lon);
      if (!coords.error) {
        origin = { lat: coords.lat, lon: coords.lon, label: 'Selected point', source: 'user' };
      }
    }

    if (!origin) {
      origin = {
        lat: 23.0225,
        lon: 72.5714,
        label: 'Central Ahmedabad',
        source: 'default',
      };
    }

    // 2. Build parameterized PostGIS query
    const subcats = parsed.subcats.length ? parsed.subcats : null;
    const limit = parsed.limit || 50;
    const operatorFilter = parsed.operator_type ? `%${parsed.operator_type}%` : null;

    const result = await pool.query(
      `SELECT
         ${SERVICE_SELECT_FIELDS},
         ROUND(ST_Distance(
           s.geom::geography,
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
         )) AS distance_m
       FROM services s
       JOIN subcategories sc ON sc.id = s.subcategory_id
       JOIN categories c ON c.id = s.category_id
       WHERE ST_DWithin(
         s.geom::geography,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3
       )
       AND ($4::text[] IS NULL OR sc.slug = ANY($4::text[]))
       AND ($5::text IS NULL OR COALESCE(s.operator_type, '') ILIKE $5)
       AND ($6::numeric IS NULL OR (s.price_min IS NOT NULL AND s.price_min <= $6))
       ORDER BY distance_m
       LIMIT $7`,
      [origin.lon, origin.lat, parsed.radius_m, subcats, operatorFilter, parsed.max_price, limit]
    );

    res.json({
      query: rawQuery,
      parser: parsed.parser,
      parsed: {
        location_name: parsed.location_name,
        subcats: parsed.subcats,
        radius_m: parsed.radius_m,
        travel_mode: parsed.travel_mode,
        limit: parsed.limit,
        max_price: parsed.max_price,
        operator_type: parsed.operator_type,
      },
      explanation: parsed.explanation,
      origin,
      count: result.rows.length,
      results: result.rows,
    });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// 404 & Error handlers
// ------------------------------------------------------------
app.use((_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

app.use((err, _req, res, _next) => {
  if (err && err.message && err.message.includes('not allowed by CORS')) {
    return res.status(403).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// ------------------------------------------------------------
// Startup & Graceful Shutdown
// ------------------------------------------------------------
const PORT = Number(process.env.PORT) || 4000;
const server = app.listen(PORT, () => {
  console.log(`Proximity backend running on http://localhost:${PORT}`);
});

function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await pool.end();
    console.log('Server and database pool closed.');
    process.exit(0);
  });
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
