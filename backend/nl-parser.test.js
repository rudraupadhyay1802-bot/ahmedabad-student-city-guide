const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRuleBased } = require('./nl-parser');

test('corrects a misspelled service while preserving its location', () => {
  const parsed = parseRuleBased('libary near CEPT');

  assert.equal(parsed.suggested_query, 'library near CEPT');
  assert.deepEqual(parsed.subcats, ['library']);
  assert.equal(parsed.location_name, 'CEPT');
  assert.deepEqual(parsed.corrections, [{ from: 'libary', to: 'library' }]);
});

test('corrects service typos without changing travel instructions', () => {
  const parsed = parseRuleBased('restuarants within 2 km walking near Navrangpura');

  assert.equal(parsed.suggested_query, 'restaurants within 2 km walking near Navrangpura');
  assert.ok(parsed.subcats.includes('restaurant'));
  assert.equal(parsed.travel_mode, 'walking');
  assert.equal(parsed.radius_m, 2000);
});

test('leaves an unclear service query open for suggestions', () => {
  const parsed = parseRuleBased('something nearby');

  assert.deepEqual(parsed.subcats, []);
  assert.deepEqual(parsed.corrections, []);
});

test('does not interpret changing prices as a search filter', () => {
  const parsed = parseRuleBased('cafes under ₹500 near CEPT');

  assert.ok(parsed.subcats.includes('cafe'));
  assert.equal(parsed.location_name, 'CEPT');
  assert.equal(parsed.max_price, null);
});
