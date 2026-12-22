// ============================================================
// Natural-language query parser for Proximity
// Uses Gemini REST API when GEMINI_API_KEY is configured, and
// falls back seamlessly to a deterministic rule-based parser.
// ============================================================

const SUBCAT_SYNONYMS = {
  college: ['college', 'colleges', 'university', 'universities', 'campus', 'institute'],
  library: ['library', 'libraries', 'reading room', 'quiet'],
  bookstore: ['bookstore', 'bookstores', 'bookshop', 'book store', 'books'],
  stationery: ['stationery', 'stationary', 'pens', 'notebooks', 'supplies'],
  printing: ['printing', 'print', 'xerox', 'photocopy', 'copy shop', 'copyshop'],
  hostel: ['hostel', 'hostels', 'dorm', 'dormitory', 'stay', 'accommodation'],
  restaurant: ['restaurant', 'restaurants', 'dining', 'dinner', 'lunch', 'meal', 'eat', 'food'],
  cafe: ['cafe', 'cafes', 'coffee', 'tea', 'chai', 'hangout'],
  fastfood: ['fast food', 'fastfood', 'snacks', 'burger', 'pizza', 'street food'],
  grocery: ['grocery', 'groceries', 'kirana', 'vegetables', 'veggies'],
  supermarket: ['supermarket', 'supermarkets', 'mart', 'hypermarket'],
  convenience: ['convenience', 'general store', 'corner shop'],
  laundry: ['laundry', 'dry clean', 'wash', 'ironing'],
  salon: ['salon', 'salons', 'barber', 'haircut', 'hair'],
  gym: ['gym', 'gyms', 'fitness', 'workout'],
  busstop: ['bus stop', 'bus stops', 'bus', 'brts', 'amts', 'transit'],
  metro: ['metro', 'subway', 'metro station'],
  railway: ['railway', 'train', 'railway station', 'train station'],
  fuel: ['fuel', 'petrol', 'diesel', 'gas station', 'cng'],
  hospital: ['hospital', 'hospitals', 'emergency'],
  clinic: ['clinic', 'clinics', 'doctor', 'physician', 'dentist'],
  pharmacy: ['pharmacy', 'pharmacies', 'medical', 'chemist', 'medicine', 'meds'],
  diagnostic: ['diagnostic', 'lab', 'laboratory', 'pathology', 'blood test', 'test'],
  bank: ['bank', 'banks', 'banking'],
  atm: ['atm', 'atms', 'cash'],
  police: ['police', 'police station', 'cop', 'safety'],
  fire: ['fire station', 'fire', 'fire brigade'],
  park: ['park', 'parks', 'garden', 'gardens', 'walk'],
  playground: ['playground', 'playgrounds', 'ground'],
  sportsrec: ['sports', 'stadium', 'badminton', 'cricket', 'recreation'],
};

const ALLOWED_SUBCATS = new Set(Object.keys(SUBCAT_SYNONYMS));

const SERVICE_WORD_TO_SUBCATS = new Map();
for (const [slug, synonyms] of Object.entries(SUBCAT_SYNONYMS)) {
  for (const synonym of synonyms) {
    for (const word of synonym.split(/[^a-z]+/i).filter((part) => part.length >= 4)) {
      if (!SERVICE_WORD_TO_SUBCATS.has(word)) SERVICE_WORD_TO_SUBCATS.set(word, new Set());
      SERVICE_WORD_TO_SUBCATS.get(word).add(slug);
    }
  }
}

const QUERY_WORDS = new Set([
  'walk', 'walking', 'foot', 'drive', 'driving', 'cycle', 'cycling', 'bike',
  'bicycle', 'car', 'auto', 'within', 'under', 'in', 'radius', 'near',
  'around', 'from', 'by', 'close', 'to', 'of', 'top', 'first', 'nearest',
  'closest', 'and', 'or', 'the', 'a', 'an', 'at', 'min', 'mins', 'minute',
  'minutes', 'km', 'kms', 'kilometer', 'kilometers', 'kilometre', 'kilometres',
  'meter', 'meters', 'metre', 'metres', 'less', 'than', 'below', 'max',
  'rs', 'inr', 'government', 'govt', 'public', 'private',
]);

function editDistance(left, right) {
  const rows = left.length + 1;
  const cols = right.length + 1;
  const distances = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i += 1) distances[i][0] = i;
  for (let j = 0; j < cols; j += 1) distances[0][j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const substitutionCost = left[i - 1] === right[j - 1] ? 0 : 1;
      distances[i][j] = Math.min(
        distances[i - 1][j] + 1,
        distances[i][j - 1] + 1,
        distances[i - 1][j - 1] + substitutionCost
      );
      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        distances[i][j] = Math.min(distances[i][j], distances[i - 2][j - 2] + 1);
      }
    }
  }
  return distances[left.length][right.length];
}

function normalizeServiceTypos(rawQuery) {
  const corrections = [];
  const query = String(rawQuery || '').replace(/\b[A-Za-z]{4,}\b/g, (original) => {
    const word = original.toLowerCase();
    if (QUERY_WORDS.has(word) || SERVICE_WORD_TO_SUBCATS.has(word)) return original;

    const maxDistance = word.length >= 6 ? 2 : 1;
    let bestDistance = maxDistance + 1;
    let bestWords = [];
    for (const candidate of SERVICE_WORD_TO_SUBCATS.keys()) {
      if (Math.abs(candidate.length - word.length) > maxDistance) continue;
      const distance = editDistance(word, candidate);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestWords = [candidate];
      } else if (distance === bestDistance) {
        bestWords.push(candidate);
      }
    }

    if (bestDistance > maxDistance) return original;
    const bestSubcats = new Set(
      bestWords.flatMap((candidate) => [...SERVICE_WORD_TO_SUBCATS.get(candidate)])
    );
    if (bestSubcats.size !== 1) return original;

    const replacement = bestWords.sort((a, b) => a.localeCompare(b))[0];
    corrections.push({ from: original, to: replacement });
    return replacement;
  });
  return { query, corrections };
}

// Speeds (meters/min) for converting time expressions like "10 min walk" -> radius
const MODE_SPEED_M_PER_MIN = {
  walking: 80,
  cycling: 250,
  driving: 500,
};

const LANDMARK_HINTS = [
  { pattern: /\bcept\b/i, query: 'CEPT' },
  { pattern: /\bgujarat\s+university\b|\bgu\b/i, query: 'Gujarat University' },
  { pattern: /\biim\s*(ahmedabad|a)?\b/i, query: 'IIM' },
  { pattern: /\bnid\b/i, query: 'NID' },
  { pattern: /\bld\s+(college|engineering)\b/i, query: 'L. D.' },
  { pattern: /\bhl\s+(college|commerce)\b/i, query: 'H. L.' },
  { pattern: /\bst\.?\s*xavier'?s?\b/i, query: 'Xavier' },
  { pattern: /\bnavrangpura\b/i, query: 'Navrangpura', lat: 23.037, lon: 72.561 },
  { pattern: /\bellis\s*bridge\b|\bellisbridge\b/i, query: 'Ellisbridge', lat: 23.021, lon: 72.568 },
  { pattern: /\bc\.?g\.?\s*road\b/i, query: 'CG Road', lat: 23.030, lon: 72.559 },
  { pattern: /\bvastrapur\b/i, query: 'Vastrapur', lat: 23.035, lon: 72.529 },
  { pattern: /\bashram\s*road\b/i, query: 'Ashram Road', lat: 23.034, lon: 72.571 },
  { pattern: /\bpaldi\b/i, query: 'Paldi', lat: 23.012, lon: 72.562 },
  { pattern: /\bmaninagar\b/i, query: 'Maninagar', lat: 22.996, lon: 72.601 },
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function parseRuleBased(rawQuery) {
  const normalized = normalizeServiceTypos(String(rawQuery || '').trim());
  const q = normalized.query;
  const lower = q.toLowerCase();

  // 1. Travel mode
  let travelMode = 'driving';
  if (/\b(walk|walking|foot|on foot)\b/.test(lower)) travelMode = 'walking';
  else if (/\b(cycle|cycling|bike|bicycle)\b/.test(lower)) travelMode = 'cycling';
  else if (/\b(drive|driving|car|auto)\b/.test(lower)) travelMode = 'driving';

  // 2. Radius from explicit distance or travel-time phrase
  let radiusM = 2000;
  const distMatch = lower.match(/\b(?:within|under|in|radius(?:\s+of)?)\s*(\d+(?:\.\d+)?)\s*(km|kilometers?|m|meters?|metres?)\b/)
    || lower.match(/\b(\d+(?:\.\d+)?)\s*(km|kilometers?|m|meters?|metres?)\b/);
  const timeMatch = lower.match(/\b(\d+)\s*(?:min|mins|minutes?)\s*(walk|walking|cycle|cycling|bike|drive|driving)?\b/);

  if (distMatch) {
    const num = parseFloat(distMatch[1]);
    const unit = distMatch[2];
    radiusM = unit.startsWith('k') ? Math.round(num * 1000) : Math.round(num);
  } else if (timeMatch) {
    const mins = parseInt(timeMatch[1], 10);
    const modeWord = timeMatch[2] || '';
    if (/walk/.test(modeWord)) travelMode = 'walking';
    else if (/cycle|bike/.test(modeWord)) travelMode = 'cycling';
    else if (/driv/.test(modeWord)) travelMode = 'driving';
    radiusM = Math.round(mins * (MODE_SPEED_M_PER_MIN[travelMode] || 80));
  }
  radiusM = clamp(radiusM, 200, 15000);

  // 3. Nearest limit
  let limit = null;
  const limitMatch = lower.match(/\b(?:nearest|closest|top|first)\s+(\d{1,2})\b/);
  if (limitMatch) {
    limit = clamp(parseInt(limitMatch[1], 10), 1, 50);
  }

  // 4. Operator type
  let operatorType = null;
  if (/\b(government|govt|public)\b/.test(lower)) operatorType = 'government';
  else if (/\bprivate\b/.test(lower)) operatorType = 'private';

  // 5. Location hint (resolved before subcat synonyms so "Gujarat University"
  //    doesn't accidentally add "college" to the service type filter)
  let locationName = null;
  let fallbackCoords = null;
  let cleanedForSubcats = lower;
  for (const hint of LANDMARK_HINTS) {
    if (hint.pattern.test(q)) {
      locationName = hint.query;
      cleanedForSubcats = cleanedForSubcats.replace(new RegExp(hint.pattern.source, 'gi'), ' ');
      if (hint.lat != null && hint.lon != null) {
        fallbackCoords = { lat: hint.lat, lon: hint.lon };
      }
      break;
    }
  }
  if (!locationName) {
    const nearMatch = q.match(/\b(?:near|around|from|by|close to|of)\s+([A-Za-z][A-Za-z0-9.\s'-]{2,35})$/i);
    if (nearMatch) {
      locationName = nearMatch[1].trim();
      cleanedForSubcats = cleanedForSubcats.replace(locationName.toLowerCase(), ' ');
    }
  }

  // 6. Subcategories via synonym matching (word-boundary safe)
  const matchedSubcats = new Set();
  for (const [slug, synonyms] of Object.entries(SUBCAT_SYNONYMS)) {
    for (const term of synonyms) {
      // Avoid matching "walk" inside "10 min walk" as park
      if (slug === 'park' && term === 'walk') continue;
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'i');
      if (re.test(cleanedForSubcats)) {
        matchedSubcats.add(slug);
        break;
      }
    }
  }
  // If user asked broadly for "food", include restaurant + cafe + fastfood
  if (/\bfood\b/.test(cleanedForSubcats)) {
    matchedSubcats.add('restaurant');
    matchedSubcats.add('cafe');
    matchedSubcats.add('fastfood');
  }

  const subcats = [...matchedSubcats];
  const parts = [];
  parts.push(subcats.length ? `types: ${subcats.join(', ')}` : 'all service types');
  parts.push(`within ${radiusM >= 1000 ? `${(radiusM / 1000).toFixed(1)} km` : `${radiusM} m`} (${travelMode})`);
  if (locationName) parts.push(`near ${locationName}`);
  if (operatorType) parts.push(`operator: ${operatorType}`);
  if (limit != null) parts.push(`top ${limit}`);

  return {
    parser: 'rule-based',
    location_name: locationName,
    fallback_coords: fallbackCoords,
    subcats,
    radius_m: radiusM,
    travel_mode: travelMode,
    limit,
    max_price: null,
    operator_type: operatorType,
    explanation: `Parsed ${parts.join(' · ')}`,
    suggested_query: q,
    corrections: normalized.corrections,
  };
}

async function parseWithGemini(rawQuery) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemPrompt = [
    'You convert a student\'s proximity search query in Ahmedabad, India into strict JSON.',
    `Allowed subcats: ${[...ALLOWED_SUBCATS].join(', ')}.`,
    'If travel time is given (e.g. "10 min walk"), estimate radius_m using walk=80m/min, cycle=250m/min, drive=500m/min.',
    'If no radius is mentioned, use 2000.',
    'Return ONLY a JSON object with keys:',
    'location_name (string|null), subcats (string[]), radius_m (integer 200..15000),',
    'travel_mode ("driving"|"walking"|"cycling"), limit (integer 1..50 | null),',
    'operator_type ("government"|"private"|null), explanation (short string).',
  ].join(' ');

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        { role: 'user', parts: [{ text: `${systemPrompt}\n\nQuery: "${rawQuery}"` }] },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty Gemini response');

  const json = JSON.parse(text);
  const subcats = Array.isArray(json.subcats)
    ? json.subcats.filter((s) => ALLOWED_SUBCATS.has(s))
    : [];
  const mode = ['driving', 'walking', 'cycling'].includes(json.travel_mode)
    ? json.travel_mode
    : 'driving';

  return {
    parser: 'gemini',
    location_name: typeof json.location_name === 'string' && json.location_name.trim()
      ? json.location_name.trim()
      : null,
    fallback_coords: null,
    subcats,
    radius_m: clamp(Math.round(Number(json.radius_m) || 2000), 200, 15000),
    travel_mode: mode,
    limit: json.limit != null ? clamp(parseInt(json.limit, 10) || 10, 1, 50) : null,
    max_price: null,
    operator_type: ['government', 'private'].includes(json.operator_type)
      ? json.operator_type
      : null,
    explanation: typeof json.explanation === 'string' && json.explanation.trim()
      ? json.explanation.trim()
      : 'Parsed using Gemini AI',
  };
}

async function parseNaturalLanguageQuery(rawQuery) {
  const normalized = normalizeServiceTypos(rawQuery);
  if (process.env.GEMINI_API_KEY) {
    try {
      const aiResult = await parseWithGemini(normalized.query);
      if (aiResult) {
        return {
          ...aiResult,
          suggested_query: normalized.query,
          corrections: normalized.corrections,
        };
      }
    } catch (err) {
      console.warn('Gemini NL parse failed, falling back to rule-based parser:', err.message);
    }
  }
  return parseRuleBased(rawQuery);
}

module.exports = {
  parseNaturalLanguageQuery,
  parseRuleBased,
  normalizeServiceTypos,
  ALLOWED_SUBCATS,
};
