const config = require('./playwright.config.js');
const path = require('node:path');
module.exports = { ...config, testMatch: '**/*.download.mjs', outputDir: path.resolve(__dirname, '../../artifacts/browser/download-results'), reporter: [['list']] };
