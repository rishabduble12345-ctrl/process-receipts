const test = require('node:test'), assert = require('node:assert');
test('data is consistent', () => assert.deepStrictEqual(require('../scripts/check-data').run(), []));
