/*
 * The phone app runs the same screens as the Windows app, in the browser. This stands in for the
 * Windows side: the phone always uses the cloud, and file jobs (Word docs, Excel, backups) stay on
 * the computers.
 */
(function () {
  'use strict';
  window.ASSET_BASE = './';
  const KEY = 'fct.initials';
  const VERSION = '1.2.0';

  function initials() {
    try {
      return localStorage.getItem(KEY) || '';
    } catch {
      return '';
    }
  }

  const onComputer = async () => ({ ok: false, error: 'Use a computer for this.' });

  window.chickenApi = {
    init: async () => ({ ok: true, data: null, settings: { initials: initials() }, info: { platform: 'phone', version: VERSION, warnings: [], notices: [] } }),
    apply: async () => ({ ok: false, error: 'Sign in first.' }),
    setInitials: async (value) => {
      const v = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 20);
      try {
        localStorage.setItem(KEY, v);
      } catch {
        // private browsing: kept until the app closes
      }
      return { ok: true, settings: { initials: v } };
    },
    reload: async () => location.reload(),
    onDataChanged: () => () => {},
    onWarning: () => () => {},
    exportExcel: onComputer,
    openExported: onComputer,
    backupNow: onComputer,
    restoreBackup: onComputer,
    openDataFolder: onComputer,
    openBackupsFolder: onComputer,
    chooseDataFolder: onComputer,
    useDefaultFolder: onComputer,
    createDocs: onComputer,
    openDocsFolder: onComputer,
    openDoc: onComputer,
    attachCloud: onComputer,
    pushMirror: onComputer,
  };

  // Keeps the app's own files on the phone so it opens without signal.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
