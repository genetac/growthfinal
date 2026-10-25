const config = require('./playwright.config.js');
const path = require('node:path');
module.exports = { ...config, testMatch: '**/live-discovery.live.mjs', outputDir: path.resolve(__dirname, '../../artifacts/browser/live-results'), reporter: [['list']] };
