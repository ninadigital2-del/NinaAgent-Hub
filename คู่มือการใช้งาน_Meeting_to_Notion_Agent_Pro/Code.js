// ==========================================
// Meeting → Notion Agent Pro — entry point
// ==========================================
// Files in this project:
//   Code.js              this file: doGet only
//   CapacityStandards.js mirror of the Capacity Board's Notion rules (projects,
//                        brands, contacts, scope items, service types, work-type defaults)
//   MeetingInputs.js     turn Drive files (audio / image / PDF / Word / text) into text
//   MeetingAnalyze.js    prompt + analysis + creating Projects/Tasks in Notion
//   Auth.js              the ONLY functions the page may call: each checks the
//                        GEM Task Hub login first (PM / COO / CEO only) and logs
//   AuthClient.html      gets the login from NinaAgent Hub (inserted into Index)
// Rule: exactly one doGet in the whole project, and it lives here.

function doGet(e) {
  // AuthClient (login from NinaAgent Hub) goes in at the MA_AUTH marker.
  const page = HtmlService.createHtmlOutputFromFile('Index').getContent()
    .replace('<!--MA_AUTH-->', HtmlService.createHtmlOutputFromFile('AuthClient').getContent());
  return HtmlService.createHtmlOutput(page)
    .setTitle('Meeting → Notion Agent Pro (GAS)')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
