/* File actions: Excel export, backups, restore and the data folder. */
import { S, rerender } from './state.js';
import { toast } from './ui.js';
import { beforeFileJob, inCloud, restoreViaCloud } from './cloud.js';

const api = () => window.chickenApi;

function failed(r, fallback) {
  if (!r.canceled) toast(r.error || fallback, { kind: 'error' });
}

export async function exportExcel() {
  await beforeFileJob();
  const r = await api().exportExcel();
  if (r.ok) toast(`Exported ${r.name}.`, { action: 'Open', onAction: () => api().openExported() });
  else failed(r, 'The export did not finish.');
}

export async function backupNow() {
  await beforeFileJob();
  const r = await api().backupNow();
  if (r.ok) toast(`Backup saved as ${r.name}.`);
  else failed(r, 'The backup was not saved.');
}

export async function restoreBackup() {
  await beforeFileJob();
  const r = await api().restoreBackup();
  if (r.ok && r.cloud) return restoreViaCloud(r);
  if (r.ok) {
    S.data = r.data;
    S.info = r.info;
    S.ui.sel = null;
    S.ui.drafts = {};
    rerender();
    toast('Backup restored. The data from before is in the Backups folder.');
  } else failed(r, 'The backup was not restored.');
}

export async function chooseDataFolder() {
  const r = await api().chooseDataFolder();
  afterFolderChange(r);
}

export async function useDefaultFolder() {
  const r = await api().useDefaultFolder();
  afterFolderChange(r);
}

function afterFolderChange(r) {
  // A folder whose data is in the cloud (or leaving one): start over in the right mode.
  if (r.ok && (inCloud() || (r.data && r.data.cloud))) return api().reload();
  if (r.ok) {
    S.data = r.data;
    S.info = r.info;
    S.ui.sel = null;
    S.ui.drafts = {};
    rerender();
    toast('Now using the data in the new folder.');
  } else failed(r, 'The folder was not changed.');
}

export async function openDataFolder() {
  const r = await api().openDataFolder();
  if (!r.ok) failed(r, 'The folder could not be opened.');
}

export async function openBackupsFolder() {
  const r = await api().openBackupsFolder();
  if (!r.ok) failed(r, 'The folder could not be opened.');
}
