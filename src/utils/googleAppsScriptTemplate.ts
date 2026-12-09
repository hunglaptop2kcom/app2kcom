export const GOOGLE_DRIVE_APPS_SCRIPT_TEMPLATE = `const CONFIG = {
  API_KEY: 'REPLACE_WITH_A_LONG_RANDOM_SECRET',
  FOLDER_ID: 'REPLACE_WITH_YOUR_DRIVE_FOLDER_ID',
};

function doPost(e) {
  let request = {};
  try {
    request = JSON.parse((e.postData && e.postData.contents) || '{}');
    if (request.apiKey !== CONFIG.API_KEY) throw new Error('Invalid API key');
    if (!request.requestId) throw new Error('Missing request ID');

    const folder = DriveApp.getFolderById(CONFIG.FOLDER_ID);
    let file;
    let resultFile;

    if (request.action === 'backup') {
      const name = String(request.name || '2kcom-backup.json').replace(/[^a-zA-Z0-9._-]/g, '-');
      file = folder.createFile(name, String(request.content || ''), MimeType.JSON);
      resultFile = {
        id: file.getId(),
        name: file.getName(),
        modifiedTime: file.getLastUpdated().toISOString(),
        viewUrl: file.getUrl(),
      };
    } else if (request.action === 'image') {
      if (!/^image\\/(jpeg|png|webp)$/.test(String(request.mimeType || ''))) {
        throw new Error('Unsupported image type');
      }
      const extension = request.mimeType === 'image/png' ? 'png' : request.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const blob = Utilities.newBlob(
        Utilities.base64Decode(String(request.base64 || '')),
        request.mimeType,
        '2kcom-photo-' + request.requestId + '.' + extension
      );
      file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      resultFile = {
        id: file.getId(),
        name: file.getName(),
        modifiedTime: file.getLastUpdated().toISOString(),
        viewUrl: file.getUrl(),
        imageUrl: 'https://drive.google.com/uc?export=view&id=' + encodeURIComponent(file.getId()),
      };
    } else {
      throw new Error('Unknown action');
    }

    CacheService.getScriptCache().put(
      'result:' + request.requestId,
      JSON.stringify({ ok: true, file: resultFile }),
      300
    );
    return ContentService.createTextOutput('Accepted');
  } catch (error) {
    if (request.requestId) {
      CacheService.getScriptCache().put(
        'result:' + request.requestId,
        JSON.stringify({ ok: false, error: String(error.message || error) }),
        300
      );
    }
    return ContentService.createTextOutput('Failed');
  }
}

function doGet(e) {
  const params = e.parameter || {};
  const callback = String(params.callback || '');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return ContentService.createTextOutput('Invalid callback');
  }
  if (params.action !== 'result') {
    return ContentService.createTextOutput(callback + '({ok:false,error:"Unknown action"})')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  const saved = CacheService.getScriptCache().get('result:' + String(params.requestId || ''));
  const result = saved || JSON.stringify({ ok: false, error: 'Request result was not found' });
  return ContentService.createTextOutput(callback + '(' + result + ')')
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}`;
