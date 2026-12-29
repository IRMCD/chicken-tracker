/* Small DOM and formatting helpers shared by every screen. */
const L = window.Logic;

const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'readOnly', 'open']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
      else if (k === 'style') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sv == null) continue;
          if (sk.startsWith('--')) el.style.setProperty(sk, sv);
          else el.style[sk] = sv;
        }
      } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (PROPS.has(k)) el[k] = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  plus: ['M12 5v14', 'M5 12h14'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  search: ['M20 20l-4.2-4.2', 'circle:11,11,6.5'],
  print: ['M7 9V3.5h10V9', 'M6.5 17H4.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2', 'M7 14h10v6.5H7z'],
  pencil: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  trash: ['M4 7h16', 'M9.5 7V4.5h5V7', 'M6.5 7l1 13h9l1-13', 'M10 11v5.5', 'M14 11v5.5'],
  up: ['M6 15l6-6 6 6'],
  down: ['M6 9l6 6 6-6'],
  folder: ['M3.5 6.5a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z'],
  sheet: ['M5 3.5h10l4 4v13H5z', 'M15 3.5v4h4', 'M8.5 12h7', 'M8.5 15.5h7', 'M12 10.5v8'],
  save: ['M5 3.5h11l3.5 3.5v13.5H5z', 'M8 3.5v5h7.5v-5', 'M8 20.5v-6h8v6'],
  restore: ['M4 12a8 8 0 1 0 2.4-5.7', 'M4 4.5v4.5h4.5', 'M12 8v4.5l3 2'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  alert: ['M12 9v4.5', 'M12 17h.01', 'M10.3 4.2L2.6 17.8A2 2 0 0 0 4.3 20.8h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  truck: ['M3 6.5h11v9H3z', 'M14 9.5h4l3 3v3h-7z', 'circle:7,17.5,1.8', 'circle:17,17.5,1.8'],
  minus: ['circle:12,12,8.5', 'M8 12h8'],
  doc: ['M6 3.5h8l4 4v13H6z', 'M14 3.5v4h4', 'M9 12h6', 'M9 15.5h6'],
  clipboard: ['M9 3.5h6v3H9z', 'M7.5 5H5.5v15.5h13V5h-2', 'M9 13.5l2.2 2.2 4-4.2'],
  cloud: ['M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5z'],
  cloudOff: ['M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5z', 'M4 4l16 16'],
  user: ['circle:12,8.5,3.5', 'M5 20a7 7 0 0 1 14 0'],
  phone: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11 18h2'],
  share: ['M12 15V4', 'M8 7.5l4-4 4 4', 'M6 11H5v9.5h14V11h-1'],
};

export function icon(name, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  for (const d of ICONS[name] || []) {
    let node;
    if (d.startsWith('circle:')) {
      const [cx, cy, r] = d.slice(7).split(',');
      node = document.createElementNS(SVG_NS, 'circle');
      node.setAttribute('cx', cx);
      node.setAttribute('cy', cy);
      node.setAttribute('r', r);
    } else {
      node = document.createElementNS(SVG_NS, 'path');
      node.setAttribute('d', d);
    }
    svg.append(node);
  }
  return svg;
}

/** White or dark text, whichever reads better on this color. */
export function textOn(hex) {
  const v = String(hex || '#6B7A8C').replace('#', '');
  const ch = [0, 2, 4]
    .map((i) => parseInt(v.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.0731 ? '#FFFFFF' : '#1D2A38';
}

export function today() {
  return L.localDate();
}

export function fmtShort(day) {
  return L.fmtDateShort(day, today());
}

export function fmtLong(day) {
  return L.fmtDate(day);
}

export function fmtTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function fmtStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

let fieldSeq = 0;

/** A label above a control. */
export function field(label, control, hint) {
  if (!control.id) control.id = 'f' + ++fieldSeq;
  return h('div', { class: 'field' }, h('label', { class: 'field-label', for: control.id }, label), control, hint && h('p', { class: 'hint' }, hint));
}

/** A date field limited to today or earlier. It is outlined when the date is not today. */
export function dateInput(key, value, onChange, extra = {}) {
  const max = today();
  const update = (e) => {
    e.target.classList.toggle('is-not-today', !!e.target.value && e.target.value !== max);
    onChange(e.target.value);
  };
  return h('input', {
    type: 'date',
    class: ['input', 'input-date', value && value !== max && 'is-not-today'],
    value,
    max,
    'data-key': key,
    required: true,
    onchange: update,
    oninput: update,
    ...extra,
  });
}

export function statusDot(status, label) {
  return h('span', { class: 'pill' }, h('span', { class: 'pill-dot', style: { '--c': status ? status.color : '#8A96A3' } }), label || (status ? status.label : 'Unknown'));
}

// ---------- toasts ----------

export function toast(message, opts = {}) {
  const root = document.getElementById('toasts');
  let timer = null;
  const close = () => {
    clearTimeout(timer);
    el.remove();
  };
  const el = h(
    'div',
    { class: ['toast', opts.kind && 'toast-' + opts.kind], role: opts.kind === 'error' ? 'alert' : 'status' },
    opts.kind === 'error' ? icon('alert') : null,
    h('span', { class: 'toast-msg' }, message),
    opts.action &&
      h(
        'button',
        {
          class: 'toast-action',
          onclick: () => {
            close();
            opts.onAction();
          },
        },
        opts.actionIcon ? icon(opts.actionIcon, 16) : null,
        opts.action
      ),
    h('button', { class: 'toast-close', 'aria-label': 'Dismiss', onclick: close }, icon('x', 16))
  );
  root.append(el);
  while (root.children.length > 3) root.firstElementChild.remove();
  timer = setTimeout(close, opts.timeout || (opts.kind === 'error' ? 9000 : 5000));
  return close;
}

// ---------- confirm dialog ----------

export function confirmDialog({ title, body, confirm = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const done = (value) => {
      dlg.close();
      dlg.remove();
      resolve(value);
    };
    const ok = h('button', { class: ['btn', danger ? 'btn-danger' : 'btn-primary'], type: 'button', onclick: () => done(true) }, confirm);
    const dlg = h(
      'dialog',
      { class: 'dialog', 'aria-labelledby': 'dlg-title' },
      h('h2', { id: 'dlg-title', class: 'dialog-title' }, title),
      body && h('p', { class: 'dialog-body' }, body),
      h('div', { class: 'dialog-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => done(false) }, cancel), ok)
    );
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(false);
    });
    document.body.append(dlg);
    dlg.showModal();
    ok.focus();
  });
}
