// ==========================================
// Meeting → Notion Agent Pro — entry point
// ==========================================
// Files in this project:
//   Code.js              this file: doGet only
//   CapacityStandards.js mirror of the Capacity Board's Notion rules (projects,
//                        brands, contacts, scope items, service types, work-type defaults)
//   MeetingInputs.js     turn Drive files (audio / image / PDF / Word / text) into text
//   MeetingAnalyze.js    prompt + analysis + creating Projects/Tasks in Notion
//   MeetingFollowUp.js   follow-up work (General / Operation / PM) -> GEM Task Hub
//   Auth.js              the ONLY functions the page may call: each checks the
//                        GEM Task Hub login first (PM / COO / CEO only) and logs
//   AuthClient.html      gets the login from NinaAgent Hub (inserted into Index)
// Rule: exactly one doGet in the whole project, and it lives here.

function doGet(e) {
  // AuthClient (login from NinaAgent Hub) goes in at the MA_AUTH marker.
  const page = maWithAuthClient_(HtmlService.createHtmlOutputFromFile('Index').getContent(),
    HtmlService.createHtmlOutputFromFile('AuthClient').getContent());
  return HtmlService.createHtmlOutput(page)
    .setTitle('Meeting → Notion Agent Pro (GAS)')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Put the login script into the page: at the MA_AUTH marker, or right after
// <body> when the marker is gone (Apps Script may drop HTML comments).
// A function replacer, so "$" in the script is never treated as a pattern.
function maWithAuthClient_(html, client) {
  if (html.indexOf('<!--MA_AUTH-->') !== -1) return html.replace('<!--MA_AUTH-->', () => client);
  const body = html.match(/<body[^>]*>/i);
  if (!body) throw new Error('Index.html has no <body> for the login script');
  return html.replace(body[0], tag => tag + client);
}
