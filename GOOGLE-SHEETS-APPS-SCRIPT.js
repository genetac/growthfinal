/**
 * Maps SEO Scanner → Google Sheets receiver
 *
 * Setup:
 * 1. Create a Google Sheet and open Extensions → Apps Script.
 * 2. Paste this code and set SPREADSHEET_ID. Optionally set SHARED_TOKEN.
 * 3. Deploy → New deployment → Web app.
 * 4. Execute as: Me. Access: choose the least-open option that still allows
 *    your extension to call it. Copy the /exec URL into Maps Scanner Settings.
 */
const SPREADSHEET_ID = 'PASTE_YOUR_GOOGLE_SHEET_ID';
const SHEET_NAME = 'Leads';
const SHARED_TOKEN = ''; // Optional: the same token you enter in the extension.

function doPost(e) {
  try {
    const token = String((e.parameter && e.parameter.token) || '');
    // Apps Script does not consistently expose arbitrary request headers in every
    // deployment mode. If you want a token gate, append ?token=... to the web app URL.
    if (SHARED_TOKEN && token !== SHARED_TOKEN) return json({ ok: false, error: 'Unauthorized' });

    const payload = JSON.parse(e.postData && e.postData.contents ? e.postData.contents : '{}');
    if (payload.dryRun) return json({ ok: true, dryRun: true, received: (payload.leads || []).length });
    const leads = Array.isArray(payload.leads) ? payload.leads : [];
    const sheet = ensureSheet();
    const now = new Date().toISOString();
    const rows = leads.map((lead) => [
      now,
      lead.leadId || '',
      lead.business && lead.business.name || '',
      lead.pipeline && lead.pipeline.stage || 'new',
      lead.pipeline && lead.pipeline.owner || '',
      lead.pipeline && lead.pipeline.nextActionDate || '',
      lead.pipeline && lead.pipeline.nextAction || '',
      lead.audit && lead.audit.opportunityScore || '',
      lead.audit && lead.audit.seoScore || '',
      lead.audit && lead.audit.mobileScore || '',
      lead.audit && lead.audit.gbpCompleteness || '',
      lead.audit && lead.audit.rating || '',
      lead.audit && lead.audit.reviewCount || '',
      lead.business && lead.business.website || '',
      lead.business && lead.business.mapsUrl || '',
      lead.evidence && lead.evidence.confidence || '',
      lead.evidence && lead.evidence.capturedAt || '',
      JSON.stringify(lead.audit && lead.audit.topActions || []),
      JSON.stringify(lead.evidence && lead.evidence.sources || []),
      JSON.stringify(lead)
    ]);
    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    return json({ ok: true, inserted: rows.length });
  } catch (error) {
    return json({ ok: false, error: String(error && error.message || error) });
  }
}

function ensureSheet() {
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      'Exported at', 'Lead ID', 'Business', 'Stage', 'Owner', 'Next action date', 'Next action',
      'Opportunity', 'SEO', 'Mobile', 'GBP', 'Rating', 'Reviews', 'Website', 'Google Maps URL',
      'Evidence confidence', 'Scan time', 'Top actions JSON', 'Sources JSON', 'Full payload JSON'
    ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
