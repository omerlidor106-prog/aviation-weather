// Map labels must be centred on their point: the page is right-to-left, and without this rule
// every label moves left by its own width.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('map labels sit in a left-to-right box', () => {
  assert.match(readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8'), /\.leaflet-marker-icon\{direction:ltr\}/);
});
