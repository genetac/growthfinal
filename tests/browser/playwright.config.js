const path = require('node:path');
module.exports = {
  testDir: __dirname, testMatch: '**/*.spec.mjs', timeout: 60000,
  expect: { timeout: 10000 }, workers: 1, fullyParallel: false, retries: 0,
  outputDir: path.resolve(__dirname, '../../artifacts/browser/results'),
  reporter: [['list'], ['html', { outputFolder: path.resolve(__dirname, '../../artifacts/browser/report'), open: 'never' }]],
};
