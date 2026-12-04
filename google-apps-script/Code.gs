/**
 * Magic Bus India Foundation - Budget Monitoring System
 * Public Read-Only Google Apps Script Data Gateway
 *
 * Deployment Settings:
 *   - Execute as: Me (Owner of Drive folder)
 *   - Who has access: Anyone
 *
 * Security Guarantees:
 *   - Strictly read-only: NO upload, delete, rename, move, or write operations exist.
 *   - Locked to FOLDER_ID ('112eWkpJaq_W3FOxvDN_pWYEkBVRW-KID').
 *   - File downloads verify direct parent membership inside FOLDER_ID and Excel file extensions.
 *
 * Version Maintenance:
 *   - Update APP_SCRIPT_VERSION below (or set Script Property APP_SCRIPT_VERSION in Apps Script Project Settings)
 *     whenever you publish a new Apps Script Web App deployment version.
 */

var FOLDER_ID = '112eWkpJaq_W3FOxvDN_pWYEkBVRW-KID';
var APP_SCRIPT_VERSION = '4.0.0';
var DEVELOPER_NAME = 'Sanju Kr. Mallik';
var SUPPORTED_EXTENSIONS = ['.xlsx', '.xls', '.xlsm'];
var MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB binary limit (~33.3 MB Base64 JSON within 50 MB Apps Script limit)

/**
 * Resolves the active Apps Script version string (Script Property override or APP_SCRIPT_VERSION constant)
 */
function getAppScriptVersion() {
  try {
    var propVersion = PropertiesService.getScriptProperties().getProperty('APP_SCRIPT_VERSION');
    if (propVersion && String(propVersion).trim()) {
      return String(propVersion).trim();
    }
  } catch (err) {
    // Fallback to constant
  }
  return APP_SCRIPT_VERSION;
}

/**
 * HTTP GET Entry Point
 * Supported query params:
 *   - action=manifest (default) : returns live Excel file metadata list in FOLDER_ID
 *   - action=file&fileId=...    : returns Base64 contents of a single verified Excel file in FOLDER_ID
 *   - action=health             : lightweight service, version & folder status check
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || 'manifest').toLowerCase().trim();
    var callback = sanitizeCallbackName(params.callback);

    if (action === 'health') {
      return buildJsonResponse(handleHealthCheck(), callback);
    }

    if (action === 'manifest') {
      return buildJsonResponse(handleGetManifest(), callback);
    }

    if (action === 'file') {
      var fileId = String(params.fileId || '').trim();
      return buildJsonResponse(handleGetFile(fileId), callback);
    }

    return buildJsonResponse(
      {
        ok: false,
        version: getAppScriptVersion(),
        developer: DEVELOPER_NAME,
        error: 'Unsupported action. Allowed read-only actions: manifest, file, health.',
      },
      callback
    );
  } catch (err) {
    return buildJsonResponse(
      {
        ok: false,
        version: getAppScriptVersion(),
        developer: DEVELOPER_NAME,
        error: err && err.message ? String(err.message) : 'Unexpected Apps Script gateway error.',
      },
      null
    );
  }
}

/**
 * Lightweight endpoint health check
 */
function handleHealthCheck() {
  var folder = getConfiguredFolder();
  var manifest = readExcelFilesManifest(folder);
  return {
    ok: true,
    service: 'Magic Bus Budget Monitoring System Data Gateway',
    version: getAppScriptVersion(),
    developer: DEVELOPER_NAME,
    folderId: FOLDER_ID,
    folderName: folder.getName(),
    excelFileCount: manifest.length,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Always returns live sorted Excel file metadata directly from Google Drive
 * so file additions, edits, or deletions sync automatically without cache delay.
 */
function handleGetManifest() {
  var folder = getConfiguredFolder();
  var files = readExcelFilesManifest(folder);
  return {
    ok: true,
    version: getAppScriptVersion(),
    developer: DEVELOPER_NAME,
    folderId: FOLDER_ID,
    folderName: folder.getName(),
    fileCount: files.length,
    files: files,
    cached: false,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Returns Base64 content for a single Excel file ONLY if it resides directly inside FOLDER_ID
 */
function handleGetFile(fileId) {
  if (!fileId || !/^[a-zA-Z0-9_-]{10,128}$/.test(fileId)) {
    return {
      ok: false,
      error: 'Invalid or missing fileId parameter.',
    };
  }

  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (err) {
    return {
      ok: false,
      error: 'Requested file could not be accessed.',
    };
  }

  if (file.isTrashed()) {
    return {
      ok: false,
      error: 'Requested file is trashed and unavailable.',
    };
  }

  if (!isDirectChildOfFolder(file, FOLDER_ID)) {
    return {
      ok: false,
      error: 'Access denied: file does not belong to the configured Budget Dashboard folder.',
    };
  }

  var name = file.getName();
  if (!isSupportedExcelFilename(name)) {
    return {
      ok: false,
      error: 'Unsupported file type. Only .xlsx, .xls, and .xlsm files are served.',
    };
  }

  var size = Number(file.getSize() || 0);
  if (size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error:
        'File "' +
        name +
        '" exceeds the 25 MB Apps Script transfer limit (' +
        Math.round(size / (1024 * 1024)) +
        ' MB).',
    };
  }

  var blob = file.getBlob();
  var bytes = blob.getBytes();
  var base64 = Utilities.base64Encode(bytes);
  var modifiedTime = file.getLastUpdated().toISOString();
  var mimeType = blob.getContentType() || getDefaultMimeType(name);

  return {
    ok: true,
    version: getAppScriptVersion(),
    developer: DEVELOPER_NAME,
    folderId: FOLDER_ID,
    file: {
      id: file.getId(),
      name: name,
      mimeType: mimeType,
      modifiedTime: modifiedTime,
      size: String(size),
      md5Checksum: buildVersionSignature(modifiedTime, size),
      base64: base64,
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Helper: resolves configured Google Drive folder or throws descriptive error
 */
function getConfiguredFolder() {
  try {
    return DriveApp.getFolderById(FOLDER_ID);
  } catch (err) {
    throw new Error(
      'Unable to open configured Google Drive folder (' +
        FOLDER_ID +
        '). Verify folder exists and script owner has read access.'
    );
  }
}

/**
 * Helper: enumerates supported non-trashed Excel files directly inside folder
 */
function readExcelFilesManifest(folder) {
  var iterator = folder.getFiles();
  var files = [];

  while (iterator.hasNext()) {
    var file = iterator.next();
    if (file.isTrashed()) continue;

    var name = file.getName();
    if (!isSupportedExcelFilename(name)) continue;

    var modifiedTime = file.getLastUpdated().toISOString();
    var size = String(file.getSize() || 0);
    var mimeType = file.getMimeType() || getDefaultMimeType(name);

    files.push({
      id: file.getId(),
      name: name,
      mimeType: mimeType,
      modifiedTime: modifiedTime,
      size: size,
      md5Checksum: buildVersionSignature(modifiedTime, size),
    });
  }

  files.sort(function (a, b) {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return files;
}

/**
 * Security helper: ensures a Drive file is a direct child of expectedFolderId
 */
function isDirectChildOfFolder(file, expectedFolderId) {
  var parents = file.getParents();
  while (parents.hasNext()) {
    var parent = parents.next();
    if (parent.getId() === expectedFolderId) {
      return true;
    }
  }
  return false;
}

function isSupportedExcelFilename(filename) {
  var lower = String(filename || '').toLowerCase().trim();
  for (var i = 0; i < SUPPORTED_EXTENSIONS.length; i++) {
    if (lower.slice(-SUPPORTED_EXTENSIONS[i].length) === SUPPORTED_EXTENSIONS[i]) {
      return true;
    }
  }
  return false;
}

function getDefaultMimeType(filename) {
  var lower = String(filename || '').toLowerCase();
  if (lower.slice(-4) === '.xls') {
    return 'application/vnd.ms-excel';
  }
  if (lower.slice(-5) === '.xlsm') {
    return 'application/vnd.ms-excel.sheet.macroEnabled.12';
  }
  return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
}

function buildVersionSignature(modifiedTime, size) {
  return 'v1|' + String(modifiedTime || '') + '|' + String(size || '0');
}

function sanitizeCallbackName(raw) {
  var str = String(raw || '').trim();
  if (/^[a-zA-Z_$][a-zA-Z0-9_$.]{0,63}$/.test(str)) {
    return str;
  }
  return null;
}

function buildJsonResponse(payload, callback) {
  var json = JSON.stringify(payload);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + json + ');').setMimeType(
      ContentService.MimeType.JAVASCRIPT
    );
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
