/* The Settings tab: initials, site names, statuses, data folder and backups. */
import { S, act, draft, setDraft, clearDraft, rerender } from './state.js';
import { h, icon, textOn, toast } from './ui.js';
import { exportExcel, backupNow, restoreBackup, chooseDataFolder, useDefaultFolder, openDataFolder, openBackupsFolder } from './actions.js';
import { cloudSettings, isPhone, inCloud } from './cloud.js';
import { localSong, chooseLocalSong, removeLocalSong } from './joy-song.js';

const L = window.Logic;

export function renderSettings() {
  return h(
    'div',
    { class: 'page settings-page' },
    h('div', { class: 'page-head' }, h('h1', { class: 'page-title' }, 'Settings')),
    initialsSection(),
    cloudSettings(),
    isPhone() ? songSection() : null,
    sitesSection(),
    statusesSection(),
    isPhone() ? null : dataSection(),
    h('p', { class: 'muted about' }, `Field Chicken Tracker ${S.info ? S.info.version : ''}`)
  );
}

function section(title, lead, ...body) {
  return h('section', { class: 'card set-section' }, h('h2', { class: 'card-title' }, title), lead && h('p', { class: 'set-lead' }, lead), body);
}

/** Phone: a sound file of the team's own for the chicken, kept on this phone. */
function songSection() {
  const cur = localSong();
  const pick = h('input', {
    class: 'song-input',
    type: 'file',
    accept: 'audio/*,.mp3,.m4a',
    'aria-label': 'Choose a sound file',
    onchange: async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const r = await chooseLocalSong(file);
      if (r.ok) toast(`The chicken now plays ${file.name}.`);
      else if (r.error) toast(r.error, { kind: 'error' });
      rerender();
    },
  });
  return section(
    'Chicken song',
    'Plays when you tap To make your day better. Choose the sound file on each phone once: it stays on the phone, works without signal and plays without ads. Without one, the YouTube video plays instead.',
    cur ? h('p', { class: 'cloud-who' }, icon('check'), h('strong', {}, cur.name), h('span', { class: 'muted' }, `${Math.max(1, Math.round(cur.size / 1024))} KB, on this phone`)) : null,
    h(
      'div',
      { class: 'button-row' },
      h('label', { class: ['btn', cur ? null : 'btn-primary', 'song-pick'] }, cur ? 'Choose a different file' : 'Choose a sound file', pick),
      cur
        ? h(
            'button',
            {
              class: 'btn btn-quiet',
              type: 'button',
              onclick: async () => {
                await removeLocalSong();
                toast('Removed. The chicken plays the YouTube video again.');
                rerender();
              },
            },
            'Remove'
          )
        : null
    ),
    h('p', { class: 'hint' }, 'To get the file onto the phone, AirDrop or email it to yourself and save it to Files.')
  );
}

function initialsSection() {
  const value = draft('initials', S.settings.initials);
  return section(
    'Your name or initials',
    isPhone()
      ? 'Added to each change in the history so the team can see who made it. Saved on this phone only.'
      : 'Added to each change in the history so the team can see who made it. Saved on this computer only.',
    h(
      'form',
      {
        class: 'inline',
        onsubmit: async (e) => {
          e.preventDefault();
          const r = await window.chickenApi.setInitials(draft('initials', S.settings.initials));
          if (r.ok) {
            S.settings = r.settings;
            clearDraft('initials');
            rerender();
            toast(S.settings.initials ? `Changes are now marked ${S.settings.initials}.` : 'Changes are no longer marked with a name.');
          }
        },
      },
      h('input', { class: 'input input-initials', 'aria-label': 'Your name or initials', 'data-key': 'initials', value, maxlength: '20', placeholder: 'TM', oninput: (e) => setDraft('initials', e.target.value) }),
      h('button', { class: 'btn', type: 'submit' }, 'Save')
    )
  );
}

function rowTools(onUp, onDown, upDisabled, downDisabled, label) {
  return [
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Move ${label} up`, title: 'Move up', disabled: upDisabled, onclick: onUp }, icon('up')),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Move ${label} down`, title: 'Move down', disabled: downDisabled, onclick: onDown }, icon('down')),
  ];
}

function sitesSection() {
  const sites = S.data.sites;
  return section(
    'Sites',
    'Start each name with the site number, like 017 Ryall. The number, area and plate color are used on the weekly docs, in this order. A site can be removed once its birds are removed.',
    h(
      'ol',
      { class: 'set-list' },
      sites.map((site, i) => {
        const key = `site-name:${site.id}`;
        const filled = site.slots.filter(Boolean).length;
        const info = L.siteInfo(site, i);
        const areas = [...L.AREAS];
        if (info.area && !areas.some((a) => a.toLowerCase() === info.area.toLowerCase())) areas.push(info.area);
        const save = () => {
          const v = draft(key, site.name);
          if (v.trim() === site.name) {
            clearDraft(key);
            return;
          }
          act({ type: 'site.rename', siteId: site.id, name: v }, (res) => {
            if (res.ok) clearDraft(key);
          });
        };
        return h(
          'li',
          { class: 'set-row' },
          h('input', {
            type: 'color',
            class: 'color-input',
            'aria-label': `Plate color for ${site.name}`,
            title: 'Color on the ELISA plate',
            'data-key': `site-color:${site.id}`,
            value: info.color.toLowerCase(),
            onchange: (e) => act({ type: 'site.update', siteId: site.id, color: e.target.value }),
          }),
          h('input', {
            class: 'input',
            'aria-label': `Name of site ${i + 1}`,
            'data-key': key,
            value: draft(key, site.name),
            maxlength: '60',
            oninput: (e) => setDraft(key, e.target.value),
            onblur: save,
            onkeydown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            },
          }),
          h(
            'select',
            {
              class: 'input input-select input-area',
              'aria-label': `Area for ${site.name}`,
              title: 'Area on the plate key',
              'data-key': `site-area:${site.id}`,
              onchange: (e) => act({ type: 'site.update', siteId: site.id, area: e.target.value }),
            },
            areas.map((a) => h('option', { value: a, selected: info.area.toLowerCase() === a.toLowerCase() }, a)),
            h('option', { value: '', selected: !info.area }, 'No area')
          ),
          h('span', { class: 'muted set-meta' }, `${filled} of ${site.slots.length} spots filled`),
          h(
            'div',
            { class: 'row-tools' },
            rowTools(() => act({ type: 'site.move', siteId: site.id, dir: -1 }), () => act({ type: 'site.move', siteId: site.id, dir: 1 }), i === 0, i === sites.length - 1, site.name),
            h(
              'button',
              {
                class: 'icon-btn',
                type: 'button',
                'aria-label': `Remove ${site.name}`,
                title: filled ? 'Remove the birds at this site first' : 'Remove site',
                disabled: filled > 0 || sites.length <= 1,
                onclick: () => act({ type: 'site.remove', siteId: site.id }, (res) => res.ok && toast(`Removed ${site.name}.`)),
              },
              icon('trash')
            )
          )
        );
      })
    ),
    h('button', { class: 'btn', type: 'button', onclick: () => act({ type: 'site.add' }, (res) => res.ok && toast('Added a site with 2 rows of 3 spots.')) }, icon('plus'), 'Add site')
  );
}

function statusesSection() {
  const list = S.data.statuses;
  const used = L.flockCounts(S.data).byStatus;
  return section(
    'Statuses',
    'Each status has its own color on the board. New birds start as New. Birds with a status set to skip bleeding get SKIP on the bleed tube labels and an empty well on the ELISA plate.',
    h(
      'ol',
      { class: 'set-list' },
      list.map((st, i) => {
        const key = `status-label:${st.id}`;
        const count = used[st.id] || 0;
        const save = () => {
          const v = draft(key, st.label);
          if (v.trim() === st.label) {
            clearDraft(key);
            return;
          }
          act({ type: 'status.update', id: st.id, label: v }, (res) => {
            if (res.ok) clearDraft(key);
          });
        };
        return h(
          'li',
          { class: 'set-row' },
          h('input', {
            type: 'color',
            class: 'color-input',
            'aria-label': `Color for ${st.label}`,
            'data-key': `status-color:${st.id}`,
            value: st.color.toLowerCase(),
            onchange: (e) => act({ type: 'status.update', id: st.id, color: e.target.value }),
          }),
          h('input', {
            class: 'input',
            'aria-label': `Name of status ${i + 1}`,
            'data-key': key,
            value: draft(key, st.label),
            maxlength: '60',
            oninput: (e) => setDraft(key, e.target.value),
            onblur: save,
            onkeydown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            },
          }),
          h('span', { class: 'status-preview', style: { '--c': st.color, '--fg': textOn(st.color) } }, st.label),
          h('span', { class: 'muted set-meta' }, count === 1 ? '1 bird' : `${count} birds`),
          h(
            'label',
            { class: 'check' },
            h('input', {
              type: 'checkbox',
              'data-key': `status-skip:${st.id}`,
              checked: L.statusSkips(st),
              onchange: (e) => act({ type: 'status.update', id: st.id, skip: e.target.checked }),
            }),
            'Skip bleeding'
          ),
          h(
            'div',
            { class: 'row-tools' },
            rowTools(() => act({ type: 'status.move', id: st.id, dir: -1 }), () => act({ type: 'status.move', id: st.id, dir: 1 }), i === 0, i === list.length - 1, st.label),
            h(
              'button',
              {
                class: 'icon-btn',
                type: 'button',
                'aria-label': `Remove ${st.label}`,
                title: count ? 'Change the birds with this status first' : 'Remove status',
                disabled: count > 0 || list.length <= 1,
                onclick: () => act({ type: 'status.remove', id: st.id }),
              },
              icon('trash')
            )
          )
        );
      })
    ),
    h('button', { class: 'btn', type: 'button', onclick: () => act({ type: 'status.add' }) }, icon('plus'), 'Add status')
  );
}

function dataSection() {
  const info = S.info || {};
  return section(
    'Data and backups',
    null,
    h('h3', { class: 'set-sub' }, 'Where the data is saved'),
    h('p', { class: 'path-box', title: info.dataFile }, info.dataDir),
    h(
      'div',
      { class: 'button-row' },
      h('button', { class: 'btn', type: 'button', onclick: openDataFolder }, icon('folder'), 'Open folder'),
      h('button', { class: 'btn', type: 'button', onclick: chooseDataFolder }, 'Use a different folder'),
      info.isDefaultDir ? null : h('button', { class: 'btn btn-quiet', type: 'button', onclick: useDefaultFolder }, 'Use this computer’s Documents folder')
    ),
    h(
      'p',
      { class: 'hint' },
      inCloud()
        ? 'The data is kept in the cloud. This folder holds a full copy, the daily backups and the weekly docs.'
        : 'To share the data between computers, pick the same shared network folder on each computer. Changes made on another computer show up here within a few seconds.'
    ),
    h('h3', { class: 'set-sub' }, 'Backups'),
    h(
      'p',
      { class: 'set-lead' },
      inCloud()
        ? 'A backup of the cloud data is saved each day in the Backups folder inside the data folder. The newest 60 are kept. Restoring a backup changes the data for the whole team.'
        : 'A backup is saved automatically each day in the Backups folder inside the data folder. The newest 60 are kept.'
    ),
    h(
      'div',
      { class: 'button-row' },
      h('button', { class: 'btn', type: 'button', onclick: backupNow }, icon('save'), 'Back up now'),
      h('button', { class: 'btn', type: 'button', onclick: restoreBackup }, icon('restore'), 'Restore from a backup'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: openBackupsFolder }, icon('folder'), 'Open Backups folder')
    ),
    h('p', { class: 'hint' }, 'Back up now saves a copy anywhere you choose, like a flash drive.'),
    h('h3', { class: 'set-sub' }, 'Excel'),
    h('div', { class: 'button-row' }, h('button', { class: 'btn', type: 'button', onclick: exportExcel }, icon('sheet'), 'Export to Excel')),
    h('p', { class: 'hint' }, 'One workbook with the flock, a summary by site, food stock, the food log and the full change log.')
  );
}
