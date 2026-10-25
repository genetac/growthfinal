const path = require('node:path');
const config = require('./playwright.config.js');
module.exports = { ...config, testMatch: '**/*.consent.mjs', outputDir: path.resolve(__dirname, '../../artifacts/browser/consent-results'), reporter: [['list']] };
