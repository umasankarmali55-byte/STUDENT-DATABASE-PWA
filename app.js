/* Student Database PWA — Frontend Application */
const ORD = ['SV', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const GONE = ['Transferred out', 'Passed out'];
const CACHE_KEY = 'sdbBootstrapCache_v1';

let COLS = [
  'Class', 'Name', 'Gender', 'Social Category', 'DOB', 'Mother Name', 'Father Name',
  'AADHAAR No.', 'Name As per AADHAAR', 'Address', 'Pincode', 'Mobile No.',
  'Mother Tongue', 'Minority Group', 'BPL Beneficiary', 'Type of Impairments',
  'Disability Certificate', 'Disability Percentage (in %)', 'Admission No.',
  'Admission Date', 'Initialised at SDMS', 'Student State Code', 'Is Repeater',
  'Entry Status', 'AADHAAR Validation Status', 'APAAR ID', 'APAAR Status'
];

let rows = [];
let moves = [];
let undoInfo = { available: false, label: null };
let school = 'Govt. U.G. High School, Malda';
let session = '2026–27';
let isOffline = false;

let sel = new Set();
let F = {};
let sort = { k: 'Class', d: 1 };
let genderArrange = 'none';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const na = (v) => !v || /^(na|nan|none|-|0)$/i.test(String(v).trim());
const pd = (s) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s || '');
  return m ? new Date(+m[3], m[2] - 1, +m[1]) : null;
};
const age = (s) => {
  const d = pd(s);
  if (!d) return null;
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a;
};
const rk = (c) => {
  const i = ORD.indexOf(c);
  return i < 0 ? 99 : i;
};
const apst = (r) => (r['APAAR Status'] === 'Failed' ? 'Failed' : na(r['APAAR ID']) ? 'Pending' : 'Generated');
const pct = (a, b) => (b ? Math.round((a * 100) / b) + '%' : '–');
const uniq = (k) => [...new Set(rows.map((r) => r[k]).filter((v) => v))].sort();
const today = () => new Date().toLocaleDateString('en-GB');
const head = (t) => `<h1>${esc(school)}</h1><h4>${esc(t)} — Session ${esc(session)}</h4>`;

/* ---------- Data & API ---------- */
function setConnectionState(offline) {
  isOffline = offline;
  const pill = $('#dbPill');
  const txt = $('#dbStatusText');
  if (!pill || !txt) return;
  pill.classList.toggle('offline', offline);
  txt.textContent = offline ? 'Offline Cache' : 'SQLite Connected';
  pill.title = offline
    ? 'Working from offline browser cache. Reconnect to sync edits.'
    : 'Connected to local SQLite database';
}

let undoSnapshot = null;

function saveLocalCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ school, session, cols: COLS, students: rows, moves, undo: undoInfo }));
  } catch (e) {}
}

function applyBootstrap(data) {
  if (!data) return;
  if (Array.isArray(data.cols) && data.cols.length) COLS = data.cols;
  school = data.school || school;
  session = data.session || session;
  rows = Array.isArray(data.students) ? data.students : [];
  moves = Array.isArray(data.moves) ? data.moves : [];
  undoInfo = data.undo || { available: false, label: null };
  calc();
  saveLocalCache();
}

function initFromSeed() {
  const seed = window.SEED_DATA;
  if (!seed) return false;
  const students = (seed.students || []).map((s, idx) => ({ ...s, _id: s._id || idx + 1 }));
  applyBootstrap({
    school: seed.school || school,
    session: seed.session || session,
    cols: seed.cols || COLS,
    students,
    moves: [],
    undo: { available: false, label: null }
  });
  return true;
}

function calc() {
  const dupMap = {};
  rows.forEach((r) => {
    const k = (r.Name + '|' + r.DOB).toUpperCase();
    dupMap[k] = (dupMap[k] || 0) + 1;
  });
  rows.forEach((r) => {
    const x = [];
    if (na(r['AADHAAR No.'])) x.push('No Aadhaar');
    else if (!/^Verified/.test(r['AADHAAR Validation Status'])) x.push('Aadhaar not verified');
    const ap = apst(r);
    if (ap !== 'Generated') x.push('APAAR ' + ap.toLowerCase());
    if (!/^\d{10,}$/.test(r['Student State Code'] || '')) x.push('State code missing');
    if (na(r['Mobile No.'])) x.push('No mobile');
    const a = age(r.DOB);
    const i = ORD.indexOf(r.Class);
    if (a == null) x.push('DOB invalid');
    else if (i >= 0 && Math.abs(a - (5 + i)) >= 3) x.push('Age/class mismatch');
    if (dupMap[(r.Name + '|' + r.DOB).toUpperCase()] > 1) x.push('Possible duplicate');
    r._x = x;
  });
}

function localApi(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const snapLocal = (label) => {
    undoSnapshot = {
      label,
      students: JSON.stringify(rows.map(({ _x, ...rest }) => rest)),
      moves: JSON.stringify(moves)
    };
    undoInfo = { available: true, label };
  };

  if (method === 'POST' && path === '/api/students') {
    snapLocal('Add student');
    const clean = {};
    COLS.forEach((c) => (clean[c] = String(body[c] ?? '').trim()));
    clean._id = Date.now();
    rows.push(clean);
    calc();
    saveLocalCache();
    return { student: clean };
  }
  const m = /^\/api\/students\/(\d+)$/.exec(path);
  if (m) {
    const id = Number(m[1]);
    const idx = rows.findIndex((r) => r._id === id);
    if (idx < 0) throw new Error('Student not found');
    if (method === 'PUT') {
      snapLocal('Edit student');
      COLS.forEach((c) => (rows[idx][c] = String(body[c] ?? '').trim()));
      calc();
      saveLocalCache();
      return { student: rows[idx] };
    }
    if (method === 'DELETE') {
      snapLocal('Delete student');
      rows.splice(idx, 1);
      calc();
      saveLocalCache();
      return { ok: true };
    }
  }
  if (method === 'POST' && path === '/api/students/move') {
    const ids = new Set(body.ids || []);
    const toClass = body.toClass;
    const remark = body.remark || '';
    snapLocal(`Move ${ids.size} student(s) to ${toClass}`);
    const fromSet = new Set();
    const names = [];
    rows.forEach((r) => {
      if (ids.has(r._id)) {
        fromSet.add(r.Class || 'Unknown');
        names.push(r.Name || `#${r._id}`);
        r.Class = toClass;
        if (remark && toClass === 'Transferred out') {
          r['Entry Status'] = r['Entry Status'] ? `${r['Entry Status']} (${remark})` : remark;
        }
      }
    });
    moves.unshift({
      moved_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      from_classes: [...fromSet].join(', '),
      to_class: toClass,
      count: names.length,
      remark,
      student_names: names.slice(0, 12)
    });
    moves = moves.slice(0, 30);
    calc();
    saveLocalCache();
    return { count: names.length };
  }
  if (method === 'POST' && path === '/api/students/promote-all') {
    snapLocal('Year-end promote all');
    let promoted = 0;
    let passedOut = 0;
    rows.forEach((r) => {
      if (GONE.includes(r.Class)) return;
      const i = ORD.indexOf(r.Class);
      if (i >= 0 && i < ORD.length - 1) {
        r.Class = ORD[i + 1];
        promoted++;
      } else if (i === ORD.length - 1) {
        r.Class = 'Passed out';
        passedOut++;
      }
    });
    calc();
    saveLocalCache();
    return { promoted, passedOut };
  }
  if (method === 'POST' && path === '/api/students/import') {
    snapLocal(`Bulk import (${body.mode || 'merge'})`);
    let added = 0;
    let updated = 0;
    const records = body.records || [];
    if (body.mode === 'replace') {
      rows = records.map((rec, i) => {
        const clean = { _id: Date.now() + i };
        COLS.forEach((c) => (clean[c] = String(rec[c] ?? '').trim()));
        added++;
        return clean;
      });
    } else {
      const keyOf = (o) => {
        const adm = String(o['Admission No.'] || '').trim().toUpperCase();
        return adm ? `ADM:${adm}` : `ND:${String(o.Name || '').trim().toUpperCase()}|${String(o.DOB || '').trim()}`;
      };
      const mp = new Map(rows.map((r) => [keyOf(r), r]));
      records.forEach((rec, i) => {
        const clean = {};
        COLS.forEach((c) => (clean[c] = String(rec[c] ?? '').trim()));
        const existing = mp.get(keyOf(clean));
        if (existing) {
          Object.assign(existing, clean);
          updated++;
        } else {
          clean._id = Date.now() + i;
          rows.push(clean);
          added++;
        }
      });
    }
    calc();
    saveLocalCache();
    return { added, updated };
  }
  if (method === 'POST' && path === '/api/settings') {
    if (body.school !== undefined) school = String(body.school).trim() || school;
    if (body.session !== undefined) session = String(body.session).trim() || session;
    saveLocalCache();
    return { ok: true };
  }
  if (method === 'POST' && path === '/api/undo') {
    if (!undoSnapshot) throw new Error('Nothing to undo');
    const undone = undoSnapshot.label;
    rows = JSON.parse(undoSnapshot.students);
    moves = JSON.parse(undoSnapshot.moves);
    undoSnapshot = null;
    undoInfo = { available: false, label: null };
    calc();
    saveLocalCache();
    return { undone };
  }
  if (method === 'POST' && path === '/api/reset') {
    snapLocal('Before reset');
    initFromSeed();
    return { ok: true };
  }
  throw new Error('Offline action not supported');
}

async function api(path, options = {}) {
  if (location.protocol === 'file:') {
    setConnectionState(true);
    return localApi(path, options);
  }
  try {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    setConnectionState(false);
    if (data.bootstrap) applyBootstrap(data.bootstrap);
    return data;
  } catch (err) {
    if (path !== '/api/bootstrap' && (isOffline || err instanceof TypeError)) {
      setConnectionState(true);
      return localApi(path, options);
    }
    throw err;
  }
}

async function loadInitial() {
  if (location.protocol !== 'file:') {
    try {
      const data = await api('/api/bootstrap');
      applyBootstrap(data);
      setConnectionState(false);
      render();
      return;
    } catch (err) {
      // Fallback to offline cache or seed data below
    }
  }
  setConnectionState(true);
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached && Array.isArray(cached.students) && cached.students.length) {
      applyBootstrap(cached);
      render();
      return;
    }
  } catch (e) {}
  if (initFromSeed()) {
    render();
  } else {
    $('#main').innerHTML = `<div class="box"><h2>Unable to load data</h2><p>Start the server with <code>node server.js</code> and open <code>http://localhost:3000</code>.</p></div>`;
  }
}

let toastTimer;
function toast(msg, showUndo = false) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (showUndo && undoInfo.available ? ' <button class="b g" style="padding:3px 10px;margin-left:6px" onclick="undo()">Undo</button>' : '');
  t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.style.display = 'none';
  }, showUndo ? 6500 : 2800);
}

async function undo() {
  try {
    const res = await api('/api/undo', { method: 'POST' });
    sel.clear();
    render();
    toast(`Undone: ${res.undone || 'last change'}`);
  } catch (err) {
    toast(err.message || 'Nothing to undo');
  }
}

/* ---------- Navigation ---------- */
const IC = {
  dash: '<svg viewBox="0 0 24 24"><path d="M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16"/></svg>',
  rep: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5"/></svg>',
  data: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>'
};

const PAGES = [
  ['dash', 'Dashboard'],
  ['list', 'Students'],
  ['move', 'Move students'],
  ['rep', 'Reports'],
  ['data', 'Data & backup']
];

function go(h, f) {
  F = f || {};
  sel.clear();
  $('#sidebar')?.classList.remove('open');
  if (location.hash.slice(1) === h) render();
  else location.hash = h;
}

function render() {
  const p = location.hash.slice(1) || 'dash';
  $('#nav').innerHTML = PAGES.map(
    ([h, t]) => `<a href="#${h}" class="${h === p ? 'on' : ''}" onclick="F={};document.getElementById('sidebar').classList.remove('open')">${IC[h]}<span>${t}</span></a>`
  ).join('');
  $('#sch').textContent = school;
  if ($('#schMobile')) $('#schMobile').textContent = school;
  $('#main').innerHTML = ({ dash, list, rep, data, move }[p] || dash)();
  if (p === 'list') draw();
  if (p === 'move') mdraw();
  if (p === 'rep') runRep();
}

addEventListener('hashchange', render);

/* ---------- Dashboard ---------- */
function dash() {
  const R = rows.filter((r) => !GONE.includes(r.Class));
  if (!R.length) {
    return `<section class="hero"><div><h2>${esc(school)}</h2><div class="big">0</div><p>No active student records yet. Import an Excel/JSON file or add a student to get started.</p><button onclick="go('data')">Import or restore data</button><button class="o" onclick="go('list');setTimeout(()=>openS(),40)">Add student</button></div><div></div></section>`;
  }
  const n = R.length;
  const c = (f) => R.filter(f).length;
  const cnt = (L, k, v) => L.filter((r) => r[k] === v).length;
  const B = cnt(R, 'Gender', 'Male');
  const G = n - B;
  const cl = ORD.filter((x) => R.some((r) => r.Class === x));
  const cats = [
    ['SC', 'var(--c1)'],
    ['ST', 'var(--c3)'],
    ['OBC', 'var(--c4)'],
    ['GENERAL', 'var(--c5)']
  ];
  const pc = (a) => (n ? Math.round((a * 100) / n) : 0);
  const mx = Math.max(1, ...cl.map((x) => cnt(R, 'Class', x)));
  const K = [
    ['BPL beneficiaries', c((r) => r['BPL Beneficiary'] === 'YES')],
    ['Minority students', c((r) => r['Minority Group'] && !/NA/.test(r['Minority Group']))],
    ['Divyang students', c((r) => r['Disability Certificate'] === 'YES')],
    ['APAAR generated', pc(c((r) => apst(r) === 'Generated')) + '%', pc(c((r) => apst(r) === 'Generated'))],
    ['Aadhaar verified', pc(c((r) => /^Verified/.test(r['AADHAAR Validation Status']))) + '%', pc(c((r) => /^Verified/.test(r['AADHAAR Validation Status'])))],
    ['Records with flags', c((r) => r._x.length)]
  ];
  const iss = {};
  R.forEach((r) => r._x.forEach((x) => (iss[x] = (iss[x] || 0) + 1)));
  const im = Math.max(1, ...Object.values(iss));
  const rowsT = cl
    .map((x) => {
      const L = R.filter((r) => r.Class === x);
      const m = cnt(L, 'Gender', 'Male');
      return `<tr style="cursor:pointer" onclick="go('list',{Class:['${x}']})"><td><b>${x}</b></td><td class="n">${m}</td><td class="n">${L.length - m}</td><td class="n"><b>${L.length}</b></td>${cats
        .map(([k]) => `<td class="n">${cnt(L, 'Social Category', k)}</td>`)
        .join('')}</tr>`;
    })
    .join('');

  return `<section class="hero">
    <div>
      <h2>${esc(school)}</h2>
      <div class="big">${n}</div>
      <p>students enrolled across ${cl.length} classes (${esc(session)})</p>
      <button onclick="go('list');setTimeout(()=>openS(),40)">+ Add student</button>
      <button class="o" onclick="go('rep')">Open reports</button>
    </div>
    <div class="split">
      <div class="sp"><span>Boys</span><b>${B}</b></div>
      <div class="sp"><span>Girls</span><b>${G}</b></div>
      <div class="gbar"><i style="width:${pc(B)}%"></i></div>
      <small>${pc(B)}% boys and ${n ? 100 - pc(B) : 0}% girls</small>
    </div>
  </section>
  <div class="cards">${K.map(([a, b, p]) => `<div class="card"><span>${a}</span><b>${b}</b>${p != null ? `<i class="pg" style="--p:${p}%"></i>` : ''}</div>`).join('')}</div>
  <div class="g2">
    <div class="box">
      <h3 style="margin-top:0">Strength by class</h3>
      ${cl
        .map((x) => {
          const L = R.filter((r) => r.Class === x);
          const m = cnt(L, 'Gender', 'Male');
          return `<div class="cb" onclick="go('list',{Class:['${x}']})"><em>${x}</em><div class="trk"><i class="m" style="width:${(m / mx) * 100}%"></i><i class="f" style="width:${((L.length - m) / mx) * 100}%"></i></div><b>${L.length}</b></div>`;
        })
        .join('')}
      <div class="lg" style="margin:14px 0 0"><span><i style="background:var(--c1)"></i>Boys</span><span><i style="background:var(--c2)"></i>Girls</span></div>
    </div>
    <div class="box">
      <h3 style="margin-top:0">Social category</h3>
      <div class="stack">${cats.map(([k, col]) => `<i style="flex:${cnt(R, 'Social Category', k)};background:${col}"></i>`).join('')}</div>
      <div class="lg">${cats.map(([k, col]) => `<span><i style="background:${col}"></i>${k === 'GENERAL' ? 'General' : k}<b>${cnt(R, 'Social Category', k)}</b></span>`).join('')}</div>
      <h3>Records that need attention</h3>
      <div class="bars">${
        Object.entries(iss)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `<div onclick="go('list',{issue:'${k}'})"><em>${esc(k)}</em><i style="width:${(v / im) * 100}%"></i><b>${v}</b></div>`)
          .join('') || 'All records look complete.'
      }</div>
    </div>
  </div>
  <div class="box">
    <h3 style="margin-top:0">Class-wise table</h3>
    <div style="overflow:auto">
      <table>
        <thead><tr><th>Class</th><th class="n">Boys</th><th class="n">Girls</th><th class="n">Total</th>${cats.map(([k]) => `<th class="n">${k === 'GENERAL' ? 'Gen' : k}</th>`).join('')}</tr></thead>
        <tbody>${rowsT}</tbody>
      </table>
    </div>
  </div>`;
}

/* ---------- Students List ---------- */
function fsel(k, l, o) {
  return `<select onchange="F['${k}']=this.value;draw()"><option value="">${l}</option>${o.map((v) => `<option ${F[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
}

function list() {
  const clsOpts = [...new Set([...ORD, ...uniq('Class')])].filter((x) => rows.some((r) => r.Class === x));
  return `<h2>Students <span class="tag" id="cnt"></span></h2>
  <div class="bar">
    <input id="q" type="search" placeholder="Search name, parent, admission no., mobile, APAAR…" value="${esc(F.q || '')}" oninput="F.q=this.value;draw()">
    ${msel('cl', 'Class', clsOpts)}
    ${fsel('Gender', 'Gender', ['Male', 'Female'])}
    ${fsel('Social Category', 'Category', uniq('Social Category'))}
    ${fsel('Minority Group', 'Minority', uniq('Minority Group'))}
    ${fsel('BPL Beneficiary', 'BPL', ['YES', 'NO'])}
    ${fsel('apaar', 'APAAR', ['Generated', 'Pending', 'Failed'])}
    ${fsel('issue', 'Issue', [...new Set(rows.flatMap((r) => r._x))].sort())}
    <select aria-label="Organise students by gender" onchange="genderArrange=this.value;draw()">
      <option value="none" ${genderArrange === 'none' ? 'selected' : ''}>Gender: Default</option>
      <option value="male" ${genderArrange === 'male' ? 'selected' : ''}>Boys first</option>
      <option value="female" ${genderArrange === 'female' ? 'selected' : ''}>Girls first</option>
      <option value="groups" ${genderArrange === 'groups' ? 'selected' : ''}>Separate Boys / Girls</option>
    </select>
    <button class="b g" onclick="go('list')">Clear</button>
    <button class="b g" onclick="openPrintCols()">Print list…</button>
    <button class="b g" onclick="openExcelExport('filtered')">Export Excel</button>
    <button class="b" onclick="openS()">+ Add student</button>
  </div>
  <div id="bulk"></div>
  <div class="tw" id="tb"></div>`;
}

function view() {
  const q = (F.q || '').toLowerCase();
  const L = rows.filter(
    (r) =>
      (!q || [r.Name, r['Father Name'], r['Mother Name'], r['Admission No.'], r['Mobile No.'], r['APAAR ID'], r['AADHAAR No.']].join(' ').toLowerCase().includes(q)) &&
      ['Gender', 'Social Category', 'Minority Group', 'BPL Beneficiary'].every((k) => !F[k] || r[k] === F[k]) &&
      (!fcl().length || fcl().includes(r.Class)) &&
      (!F.apaar || apst(r) === F.apaar) &&
      (!F.issue || r._x.includes(F.issue))
  );
  const k = sort.k;
  const g = (r) => (k === 'Class' ? rk(r.Class) : k === 'Age' ? pd(r.DOB) || 0 : k === 'Issues' ? r._x.length : r[k] || '');
  return L.sort((a, b) => {
    if (genderArrange === 'male' || genderArrange === 'female') {
      const first = genderArrange === 'male' ? 'Male' : 'Female';
      const ga = a.Gender === first ? 0 : 1;
      const gb = b.Gender === first ? 0 : 1;
      if (ga !== gb) return ga - gb;
    }
    const x = g(a);
    const y = g(b);
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y));
    return (c || String(a.Name).localeCompare(String(b.Name))) * sort.d;
  });
}

function so(k) {
  sort = { k, d: sort.k === k ? -sort.d : 1 };
  draw();
}

function draw() {
  const L = view();
  $('#cnt').textContent = L.length + ' of ' + rows.length;
  const H = [
    ['Class', 'Class'],
    ['Name', 'Name'],
    ['Gender', 'Gender'],
    ['Social Category', 'Cat.'],
    ['Age', 'DOB (age)'],
    ['Father Name', 'Father'],
    ['Mobile No.', 'Mobile'],
    ['Admission No.', 'Adm. No.'],
    ['Issues', 'Flags']
  ];
  const rowHtml = (r, i) =>
    `<tr onclick="openS(${r._id})" style="cursor:pointer"><td onclick="event.stopPropagation()"><input type="checkbox" ${sel.has(r._id) ? 'checked' : ''} onchange="tg(${r._id},this.checked)"></td><td>${i + 1}</td><td>${esc(r.Class)}</td><td><span class="av ${r.Gender === 'Female' ? 'f' : 'm'}">${esc((r.Name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))}</span><b>${esc(r.Name)}</b></td><td>${esc(r.Gender)}</td><td><span class="tag">${esc(r['Social Category'])}</span></td><td>${esc(r.DOB)} <small style="color:var(--mu)">(${ageYM(r.DOB, new Date()) || '?'})</small></td><td>${esc(r['Father Name'])}</td><td>${esc(r['Mobile No.'])}</td><td>${esc(r['Admission No.'])}</td><td>${r._x.length ? `<span class="tag w" title="${esc(r._x.join(', '))}">${r._x.length}</span>` : '<span class="tag">ok</span>'}</td></tr>`;

  let body = '';
  if (genderArrange === 'groups') {
    for (const g of ['Male', 'Female']) {
      const G = L.filter((r) => r.Gender === g);
      body += `<tr class="gender-group"><td colspan="11"><strong>${g === 'Male' ? '♂ Male Students' : '♀ Female Students'}</strong><span class="tag">${G.length} students</span></td></tr>` + G.map((r, i) => rowHtml(r, i)).join('');
    }
    const other = L.filter((r) => !['Male', 'Female'].includes(r.Gender));
    if (other.length) {
      body += `<tr class="gender-group"><td colspan="11"><strong>Other / Unspecified</strong><span class="tag">${other.length} students</span></td></tr>` + other.map((r, i) => rowHtml(r, i)).join('');
    }
  } else {
    body = L.map(rowHtml).join('');
  }

  $('#tb').innerHTML = `<table><thead><tr><th><input type="checkbox" onchange="selAll(this.checked)"></th><th>#</th>${H.map(([k, t]) => `<th onclick="so('${k}')">${t}${sort.k === k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead><tbody>${body || '<tr><td colspan="11">No students match these filters.</td></tr>'}</tbody></table>`;
  bulk();
}

function tg(id, v) {
  v ? sel.add(id) : sel.delete(id);
  bulk();
}

function selAll(v) {
  view().forEach((r) => (v ? sel.add(r._id) : sel.delete(r._id)));
  draw();
}

function bulk() {
  $('#bulk').innerHTML = sel.size
    ? `<div class="bar box" style="margin:0 0 12px"><b>${sel.size} selected</b><select id="bc"><option value="">Move to class…</option>${ORD.map((x) => `<option>${x}</option>`).join('')}</select><button class="b g" onclick="bulkCls()">Apply</button><button class="b g" onclick="openExcelExport('selected')">Export Excel</button><button class="b g" onclick="openPrintCols('selected')">Print list…</button><button class="b d" onclick="bulkDel()">Delete</button></div>`
    : '';
}

async function bulkCls() {
  const c = $('#bc').value;
  if (!c) return;
  try {
    await api('/api/students/move', { method: 'POST', body: JSON.stringify({ ids: [...sel], toClass: c, remark: 'Bulk class update' }) });
    sel.clear();
    draw();
    toast(`Moved to ${c}`, true);
  } catch (err) {
    toast(err.message);
  }
}

async function bulkDel() {
  if (!confirm('Delete ' + sel.size + ' student record(s)?')) return;
  try {
    for (const id of [...sel]) {
      await api(`/api/students/${id}`, { method: 'DELETE' });
    }
    sel.clear();
    draw();
    toast('Deleted selected students', true);
  } catch (err) {
    toast(err.message);
  }
}

/* ---------- Student Modal Form ---------- */
const GRP = [
  ['Basic details', ['Class', 'Name', 'Gender', 'Social Category', 'DOB', 'Father Name', 'Mother Name', 'Mother Tongue', 'Minority Group', 'BPL Beneficiary']],
  ['Contact', ['Address', 'Pincode', 'Mobile No.']],
  ['Identity (Aadhaar / APAAR)', ['AADHAAR No.', 'Name As per AADHAAR', 'AADHAAR Validation Status', 'APAAR ID', 'APAAR Status', 'Student State Code']],
  ['School record', ['Admission No.', 'Admission Date', 'Initialised at SDMS', 'Is Repeater', 'Entry Status']],
  ['Disability', ['Type of Impairments', 'Disability Certificate', 'Disability Percentage (in %)']]
];

function openS(id) {
  const r = id ? rows.find((x) => x._id === id) : { Class: fcl().length === 1 ? fcl()[0] : '' };
  const m = $('#modal');
  m.hidden = false;
  m.dataset.id = id || '';
  const dl = (k) => {
    const o = k === 'Class' ? ORD : uniq(k);
    return o.length && o.length <= 14 ? `<datalist id="dl${COLS.indexOf(k)}">${o.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>` : '';
  };
  m.innerHTML = `<div class="mb">
    <div class="bar"><h2 style="flex:1;margin:0">${id ? esc(r.Name) : 'New student'}</h2><button class="b g" onclick="closeM()">Close</button></div>
    ${id && r._x.length ? `<p>${r._x.map((x) => `<span class="tag w">${esc(x)}</span>`).join(' ')}</p>` : ''}
    ${GRP.map(
      ([t, ks]) =>
        `<h3>${t}</h3><div class="fg">${ks
          .map(
            (k) =>
              `<label>${k}<input data-k="${esc(k)}" list="dl${COLS.indexOf(k)}" value="${esc(r[k] || '')}" ${k === 'DOB' ? 'oninput="agehint(this)"' : ''}>${dl(k)}${
                k === 'DOB' ? `<small class="agehint">${r.DOB ? 'Age: ' + (ageYM(r.DOB, new Date()) || 'check date') : 'Format dd/mm/yyyy'}</small>` : ''
              }</label>`
          )
          .join('')}</div>`
    ).join('')}
    <div class="bar" style="margin-top:16px">
      <button class="b" onclick="saveS()">Save student</button>
      ${id ? `<button class="b g" onclick="bona(${id})">Bonafide certificate</button><button class="b g" onclick="idc([${id}])">ID card</button><button class="b g" onclick="closeM();mvOne(${id})">Move student</button><button class="b d" onclick="delS(${id})">Delete</button>` : ''}
    </div>
  </div>`;
}

function closeM() {
  $('#modal').hidden = true;
}

async function saveS() {
  const m = $('#modal');
  const id = +m.dataset.id;
  const o = {};
  m.querySelectorAll('[data-k]').forEach((i) => (o[i.dataset.k] = i.value.trim()));
  ['Name', 'Father Name', 'Mother Name'].forEach((k) => (o[k] = (o[k] || '').toUpperCase()));
  if (!o.Name || !o.Class) return toast('Name and Class are required');
  if (o.DOB && !pd(o.DOB)) return toast('DOB must be in dd/mm/yyyy format');
  try {
    if (id) {
      await api(`/api/students/${id}`, { method: 'PUT', body: JSON.stringify(o) });
    } else {
      await api('/api/students', { method: 'POST', body: JSON.stringify(o) });
    }
    closeM();
    render();
    toast('Saved', true);
  } catch (err) {
    toast(err.message);
  }
}

async function delS(id) {
  if (!confirm('Delete this student record?')) return;
  try {
    await api(`/api/students/${id}`, { method: 'DELETE' });
    closeM();
    render();
    toast('Deleted', true);
  } catch (err) {
    toast(err.message);
  }
}

/* ---------- Move Students ---------- */
let MV = { from: '', q: '', g: '', sel: new Set() };

function mvOne(id) {
  const r = rows.find((x) => x._id === id);
  MV = { from: r ? r.Class : '', q: '', g: '', sel: new Set([id]) };
  go('move');
}

function move() {
  const fr = [...ORD, ...GONE].filter((x) => rows.some((r) => r.Class === x));
  return `<h2>Move students</h2>
  <p style="color:var(--mu);margin:-8px 0 16px">Change class, or record a transfer or pass-out. Every move is logged in SQLite and can be undone.</p>
  <div class="g2 mv">
    <div class="box">
      <div class="bar">
        <select onchange="MV.from=this.value;MV.sel.clear();render()">
          <option value="">Choose current class…</option>
          ${fr.map((x) => `<option ${MV.from === x ? 'selected' : ''}>${x}</option>`).join('')}
        </select>
        <input type="search" placeholder="Search name" value="${esc(MV.q)}" oninput="MV.q=this.value;mdraw()">
        <select onchange="MV.g=this.value;mdraw()">
          <option value="">Boys and girls</option>
          <option ${MV.g === 'Male' ? 'selected' : ''}>Male</option>
          <option ${MV.g === 'Female' ? 'selected' : ''}>Female</option>
        </select>
      </div>
      <div class="tw" id="mt" style="max-height:60vh"></div>
    </div>
    <div>
      <div class="box" style="margin-top:0" id="mp"></div>
      <div class="box"><h3 style="margin-top:0">Recent moves</h3><div id="ml"></div></div>
    </div>
  </div>`;
}

function mlist() {
  const q = MV.q.toLowerCase();
  return rows
    .filter((r) => r.Class === MV.from && (!MV.g || r.Gender === MV.g) && (!q || r.Name.toLowerCase().includes(q)))
    .sort((a, b) => a.Name.localeCompare(b.Name));
}

function mtg(id, v) {
  v ? MV.sel.add(id) : MV.sel.delete(id);
  mdraw();
}

function mall(v) {
  mlist().forEach((r) => (v ? MV.sel.add(r._id) : MV.sel.delete(r._id)));
  mdraw();
}

function mdraw() {
  const L = MV.from ? mlist() : [];
  $('#mt').innerHTML = MV.from
    ? `<table><thead><tr><th><input type="checkbox" onchange="mall(this.checked)"></th><th>Name</th><th>Gender</th><th>Father</th><th>Adm. No.</th></tr></thead><tbody>${
        L.map(
          (r) =>
            `<tr onclick="mtg(${r._id},${!MV.sel.has(r._id)})" style="cursor:pointer"><td onclick="event.stopPropagation()"><input type="checkbox" ${MV.sel.has(r._id) ? 'checked' : ''} onchange="mtg(${r._id},this.checked)"></td><td><span class="av ${r.Gender === 'Female' ? 'f' : 'm'}">${esc((r.Name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))}</span><b>${esc(r.Name)}</b></td><td>${esc(r.Gender)}</td><td>${esc(r['Father Name'])}</td><td>${esc(r['Admission No.'])}</td></tr>`
        ).join('') || '<tr><td colspan="5">No students match.</td></tr>'
      }</tbody></table>`
    : '<p style="padding:20px;color:var(--mu)">Choose a class to see its students.</p>';

  const o = ORD.filter((x) => x !== MV.from);
  $('#mp').innerHTML = `<h3 style="margin-top:0">${MV.sel.size} selected${MV.from ? ' from ' + MV.from : ''}</h3>
    <div class="fg" style="grid-template-columns:1fr">
      <label>Move to<select id="md"><option value="">Choose destination…</option>${o.map((x) => `<option>${x}</option>`).join('')}<option value="Transferred out">Transferred out (left school)</option><option value="Passed out">Passed out</option></select></label>
      <label>Remark, such as TC number (optional)<input id="mr"></label>
    </div>
    <div class="bar" style="margin-top:14px"><button class="b" ${MV.sel.size ? '' : 'disabled'} onclick="domove()">Move ${MV.sel.size || ''} students</button></div>
    <p style="color:var(--mu);font-size:12px;margin:0">Transferred out and passed-out students are excluded from dashboard and reports.</p>`;

  $('#ml').innerHTML =
    moves
      .slice(0, 12)
      .map(
        (e) =>
          `<div class="ml"><b>${esc((e.student_names || []).join(', ') || `${e.count} student(s)`)}</b><span>${esc(e.from_classes)} → ${esc(e.to_class)}</span><small>${esc(e.moved_at)}${e.remark ? ' – ' + esc(e.remark) : ''}</small></div>`
      )
      .join('') || '<p style="color:var(--mu);margin:0">No moves yet.</p>';
}

async function domove() {
  const to = $('#md').value;
  const n = MV.sel.size;
  if (!to || !n) return toast('Choose students and a destination');
  if (!confirm(`Move ${n} student(s) from ${MV.from} to ${to}?`)) return;
  try {
    await api('/api/students/move', {
      method: 'POST',
      body: JSON.stringify({ ids: [...MV.sel], toClass: to, remark: $('#mr').value.trim() })
    });
    MV.sel.clear();
    render();
    toast(`${n} student(s) moved to ${to}`, true);
  } catch (err) {
    toast(err.message);
  }
}

/* ---------- Printing ---------- */
function printDoc(h, wide) {
  $('#pg').textContent = `@page{size:A4 ${wide ? 'landscape' : 'portrait'};margin:10mm}`;
  $('#pa').innerHTML = `<div class="doc">${h}</div>`;
  print();
}

function bona(id) {
  const r = rows.find((x) => x._id === id);
  if (!r) return;
  const f = r.Gender === 'Female';
  printDoc(
    `<div style="padding:20px;font-size:15px;line-height:2">${head('BONAFIDE CERTIFICATE')}<p style="margin-top:30px">This is to certify that <b>${esc(r.Name)}</b>, ${f ? 'daughter' : 'son'} of Sri <b>${esc(r['Father Name'])}</b> and Smt <b>${esc(r['Mother Name'])}</b>, is a bonafide student of this school and is studying in Class <b>${esc(r.Class)}</b> during the academic session ${esc(session)} (Admission No. ${esc(r['Admission No.'])}).</p><p>As per school records, ${f ? 'her' : 'his'} date of birth is <b>${esc(r.DOB)}</b> and ${f ? 'she' : 'he'} belongs to the <b>${esc(r['Social Category'])}</b> category.</p><p>This certificate is issued on request for whatever purpose it may serve.</p><p style="margin-top:60px">Date: ${today()}<span style="float:right">Headmaster / Headmistress<br>(Seal &amp; signature)</span></p></div>`,
    false
  );
}

function idc(ids) {
  printDoc(
    ids
      .map((id) => {
        const r = rows.find((x) => x._id === id);
        if (!r) return '';
        return `<div class="id"><b>${esc(school)}</b><br>STUDENT IDENTITY CARD ${esc(session)}<hr><div class="ph">Photo</div><b style="font-size:12px">${esc(r.Name)}</b><br>Class: ${esc(r.Class)} &nbsp; Adm: ${esc(r['Admission No.'])}<br>DOB: ${esc(r.DOB)}<br>Father: ${esc(r['Father Name'])}<br>Mobile: ${esc(r['Mobile No.'])}<br>Address: ${esc(r.Address)}<div style="margin-top:3mm;text-align:right">Headmaster</div></div>`;
      })
      .join(''),
    false
  );
}

const tbl = (h, b) => `<table><thead><tr>${h.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/* ---------- Auto age + Report ordering ---------- */
let AGEON = '';
let SRT = ['cls', 'nameA', 'none'];
let SRTP = 'def';
const isoToday = () => {
  const t = new Date();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
};
const aon = () => {
  const [y, m, d] = (AGEON || isoToday()).split('-').map(Number);
  return new Date(y, m - 1, d);
};
function ageYM(s, on) {
  const b = pd(s);
  if (!b) return '';
  const n = on || aon();
  let y = n.getFullYear() - b.getFullYear();
  let m = n.getMonth() - b.getMonth();
  if (n.getDate() < b.getDate()) m--;
  if (m < 0) {
    y--;
    m += 12;
  }
  return y < 0 ? '' : y + ' yrs ' + m + ' mths';
}
const cv = (r, c, i) => (c === 'Sl' ? i + 1 : c === 'Age' ? ageYM(r.DOB) : r[c]);
function agehint(i) {
  const s = i.parentNode.querySelector('.agehint');
  if (!s) return;
  s.textContent = !i.value ? 'Format dd/mm/yyyy' : pd(i.value) ? 'Age: ' + (ageYM(i.value, new Date()) || 'date is in the future') : 'Use dd/mm/yyyy';
}

const CATS = ['SC', 'ST', 'OBC', 'GENERAL'];
const SK = {
  none: ['(none)', null],
  cls: ['Class order', (r) => rk(r.Class)],
  fem: ['Girls first', (r) => (r.Gender === 'Female' ? 0 : 1)],
  boy: ['Boys first', (r) => (r.Gender === 'Male' ? 0 : 1)],
  cat: ['Category: SC, ST, OBC, General', (r) => { const i = CATS.indexOf(r['Social Category']); return i < 0 ? 9 : i; }],
  nameA: ['Name A to Z', (r) => r.Name || ''],
  nameZ: ['Name Z to A', (r) => r.Name || '', -1],
  dobO: ['Oldest first (DOB)', (r) => (pd(r.DOB) ? pd(r.DOB).getTime() : 1e15)],
  dobY: ['Youngest first (DOB)', (r) => (pd(r.DOB) ? pd(r.DOB).getTime() : -1e15), -1],
  adm: ['Admission no.', (r) => r['Admission No.'] || ''],
  fat: ["Father's name A to Z", (r) => r['Father Name'] || '']
};
const PRE = {
  def: ['Class, then name A to Z', ['cls', 'nameA', 'none']],
  gf: ['Girls first (within each class)', ['cls', 'fem', 'nameA']],
  bf: ['Boys first (within each class)', ['cls', 'boy', 'nameA']],
  cat: ['Category-wise (within each class)', ['cls', 'cat', 'nameA']],
  gfc: ['Girls first, then category-wise', ['cls', 'fem', 'cat']],
  cgf: ['Category-wise, then girls first', ['cls', 'cat', 'fem']],
  allg: ['All girls first (whole school)', ['fem', 'cls', 'nameA']],
  name: ['Name A to Z (ignore class)', ['nameA', 'none', 'none']],
  old: ['Oldest first (within each class)', ['cls', 'dobO', 'nameA']],
  yng: ['Youngest first (within each class)', ['cls', 'dobY', 'nameA']],
  adm: ['Admission no.', ['adm', 'none', 'none']]
};

try {
  const s = JSON.parse(localStorage.getItem('sdbSort') || 'null');
  if (s && s.l && s.l.length === 3 && s.l.every((k) => SK[k])) {
    SRT = s.l;
    SRTP = s.p || 'cus';
  }
} catch (e) {}

function cmpFor(lv) {
  const f = [...lv.filter((k) => SK[k] && SK[k][1]), 'cls', 'nameA'].map((k) => SK[k]);
  return (a, b) => {
    for (const x of f) {
      const d = x[2] || 1;
      const p = x[1](a);
      const q = x[1](b);
      const c = typeof p === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true });
      if (c) return c * d;
    }
    return 0;
  };
}

const sopts = (v) => Object.entries(SK).map(([k, x]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${x[0]}</option>`).join('');
const popts = (v) => Object.entries(PRE).map(([k, x]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${x[0]}</option>`).join('') + `<option value="cus" ${v === 'cus' ? 'selected' : ''}>Custom order</option>`;

function saveSort() {
  try {
    localStorage.setItem('sdbSort', JSON.stringify({ l: SRT, p: SRTP }));
  } catch (e) {}
}

function presetSetP(v) {
  if (PRE[v]) {
    SRT = [...PRE[v][1]];
    SRTP = v;
    saveSort();
  }
}

function presetSet(v) {
  if (!PRE[v]) return;
  presetSetP(v);
  ['s1', 's2', 's3'].forEach((id, i) => ($('#' + id).value = SRT[i]));
  runRep();
}

function sortSet() {
  SRT = ['s1', 's2', 's3'].map((id) => $('#' + id).value);
  const m = Object.entries(PRE).find(([, x]) => x[1].join() === SRT.join());
  SRTP = m ? m[0] : 'cus';
  $('#rsp').value = SRTP;
  saveSort();
  runRep();
}

const ordHtml = () =>
  `<div class="report-column-panel" id="ordPanel"><div class="report-column-title"><b>Organise order</b><small>Pick a ready-made order, or set your own sort levels.</small></div><div class="report-controls"><label class="report-field"><span>Ready-made order</span><select id="rsp" onchange="presetSet(this.value)">${popts(SRTP)}</select></label><label class="report-field"><span>Sort by</span><select id="s1" onchange="sortSet()">${sopts(SRT[0])}</select></label><label class="report-field"><span>Then by</span><select id="s2" onchange="sortSet()">${sopts(SRT[1])}</select></label><label class="report-field"><span>Then by</span><select id="s3" onchange="sortSet()">${sopts(SRT[2])}</select></label><label class="report-field"><span>Age as on</span><input type="date" id="rao" value="${AGEON || isoToday()}" onchange="AGEON=this.value;runRep()"></label></div></div>`;

/* ---------- Multi-class & Individual Student Selection ---------- */
let RCL = [];
const fcl = () => [].concat(F.Class || []);
const MS = {
  cl: { g: fcl, s: (v) => { F.Class = v; }, d: () => draw() },
  rc: { g: () => RCL, s: (v) => { RCL = v; }, d: () => runRep() }
};
const msLab = (id) => {
  const a = MS[id].g();
  return a.length === 0 ? 'All classes' : a.length <= 3 ? 'Class ' + a.join(', ') : a.length + ' classes selected';
};

function msel(id, label, opts) {
  const a = MS[id].g();
  const G = [
    ['I–V', ['I', 'II', 'III', 'IV', 'V']],
    ['VI–VIII', ['VI', 'VII', 'VIII']],
    ['IX–X', ['IX', 'X']]
  ]
    .map(([n, l]) => [n, l.filter((x) => opts.includes(x))])
    .filter((g) => g[1].length);

  return `<div class="ms" id="ms-${id}"><button type="button" class="ms-b" onclick="msT('${id}')">${msLab(id)}</button><div class="ms-p" hidden><div class="ms-q"><button type="button" onclick="msSet('${id}',[...document.querySelectorAll('#ms-${id} .ms-p input')].map(i=>i.value))">Select all</button>${G.map(([n, l]) => `<button type="button" onclick='msSet("${id}",${JSON.stringify(l)})'>${n}</button>`).join('')}<button type="button" onclick="msSet('${id}',[])">Clear</button></div><div class="ms-g">${opts.map((x) => `<label><input type="checkbox" value="${esc(x)}" ${a.includes(x) ? 'checked' : ''} onchange="msChg('${id}')"> ${esc(x)}</label>`).join('')}</div></div></div>`;
}

function msT(id) {
  const p = $('#ms-' + id + ' .ms-p');
  const o = p.hidden;
  document.querySelectorAll('.ms-p').forEach((x) => (x.hidden = true));
  p.hidden = !o;
}

function msChg(id) {
  MS[id].s([...document.querySelectorAll('#ms-' + id + ' .ms-p input:checked')].map((i) => i.value));
  $('#ms-' + id + ' .ms-b').textContent = msLab(id);
  MS[id].d();
}

function msSet(id, arr) {
  document.querySelectorAll('#ms-' + id + ' .ms-p input').forEach((i) => (i.checked = arr.includes(i.value)));
  msChg(id);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.ms')) document.querySelectorAll('.ms-p').forEach((x) => (x.hidden = true));
});

let RSEL = new Set();
let RSEL_ONLY = false;
let RSQ = '';
const rsVis = () => repRows(true).filter((r) => RSEL.has(r._id));
const rsN = () => ($('#rk') ? rsVis().length : RSEL.size);
const rsLab = () => {
  const n = rsN();
  return n ? n + (n > 1 ? ' students' : ' student') + ' selected' : 'All students';
};
function rsHtml() {
  return `<div class="report-field"><span>Individual students</span><div class="ms" id="ms-rs"><button type="button" class="ms-b" onclick="rsT()">${rsLab()}</button><div class="ms-p" hidden style="min-width:340px"><input type="search" id="rsq" placeholder="Search name or admission no." oninput="RSQ=this.value;rsList()"><div class="ms-q" style="margin:8px 0"><button type="button" onclick="rsAll()">Select all shown</button><button type="button" onclick="RSEL.clear();rsList();rsDone()">Clear selection</button></div><div class="rs-l" id="rsl"></div></div></div></div>`;
}
const rsShown = () => {
  const q = RSQ.toLowerCase();
  return repRows(true).filter((r) => !q || (r.Name + ' ' + r['Admission No.']).toLowerCase().includes(q));
};
function rsT() {
  const p = $('#ms-rs .ms-p');
  const o = p.hidden;
  document.querySelectorAll('.ms-p').forEach((x) => (x.hidden = true));
  p.hidden = !o;
  if (!p.hidden) {
    rsList();
    $('#rsq').focus();
  }
}
function rsList() {
  $('#rsl').innerHTML =
    rsShown()
      .map((r) => `<label><input type="checkbox" ${RSEL.has(r._id) ? 'checked' : ''} onchange="rsTg(${r._id},this.checked)"> <span>${esc(r.Name)}</span><small>${esc(r.Class)} · ${r.Gender === 'Female' ? 'Girl' : 'Boy'}</small></label>`)
      .join('') || '<p style="margin:8px;color:var(--mu)">No students match the current filters.</p>';
}
function rsDone() {
  RSEL_ONLY = RSEL.size > 0;
  $('#ms-rs .ms-b').textContent = rsLab();
  runRep();
}
function rsTg(id, v) {
  v ? RSEL.add(id) : RSEL.delete(id);
  rsDone();
}
function rsAll() {
  rsShown().forEach((r) => RSEL.add(r._id));
  rsList();
  rsDone();
}

function repRowToggle(id, checked) {
  if (checked) RSEL.add(id);
  else RSEL.delete(id);
  const tr = document.querySelector(`#rp tr[data-sid="${id}"]`);
  if (tr) {
    tr.classList.toggle('rep-row-sel', checked);
    const cb = tr.querySelector('.rep-chk-col input');
    if (cb) cb.checked = checked;
  }
  if ($('#ms-rs')) $('#ms-rs .ms-b').textContent = rsLab();
  updateRepSelBar();
}

function repRowClick(id, event) {
  if (event && event.target && event.target.closest('input,button,a')) return;
  repRowToggle(id, !RSEL.has(id));
}

function repSelAllVisible(checked) {
  const rowsInTable = [...document.querySelectorAll('#rp tr[data-sid]')];
  const selectAll = checked !== undefined ? checked : rowsInTable.some((tr) => !RSEL.has(+tr.dataset.sid));
  rowsInTable.forEach((tr) => {
    const id = +tr.dataset.sid;
    if (selectAll) RSEL.add(id);
    else RSEL.delete(id);
    tr.classList.toggle('rep-row-sel', selectAll);
    const cb = tr.querySelector('.rep-chk-col input');
    if (cb) cb.checked = selectAll;
  });
  if ($('#ms-rs')) $('#ms-rs .ms-b').textContent = rsLab();
  updateRepSelBar();
}

function repClearSel() {
  RSEL.clear();
  RSEL_ONLY = false;
  if ($('#ms-rs')) $('#ms-rs .ms-b').textContent = rsLab();
  runRep();
}

function repToggleSelectedOnly() {
  if (!RSEL.size) {
    RSEL_ONLY = false;
    return;
  }
  RSEL_ONLY = !RSEL_ONLY;
  runRep();
}

function updateRepSelBar() {
  const bar = $('#repSelBar');
  if (!bar) return;
  const t = $('#rt')?.value;
  if (t === 'str') {
    bar.innerHTML = '';
    return;
  }
  const n = rsN();
  if (!n) {
    bar.innerHTML = `<span class="rep-sel-hint">Tip: Click any student row below to select multiple students.</span>`;
    return;
  }
  bar.innerHTML = `<div class="rep-sel-actions">
    <span class="tag">${n} ${n === 1 ? 'student' : 'students'} selected</span>
    <button type="button" class="b g compact" onclick="repToggleSelectedOnly()">${RSEL_ONLY ? 'Show all rows' : 'Show selected only'}</button>
    <button type="button" class="b g compact" onclick="repSelAllVisible(true)">Select all shown</button>
    <button type="button" class="b g compact" onclick="repClearSel()">Clear</button>
    <button type="button" class="b compact" onclick="printRep(true)">Print selected</button>
    <button type="button" class="b report-excel compact" onclick="exportRepExcel(true)">Export selected (.xlsx)</button>
    <button type="button" class="b g compact" onclick="idc([...RSEL])">ID cards</button>
  </div>`;
}

/* ---------- Report Column Order ---------- */
const RC = ['Sl', 'Class', 'Name', 'Gender', 'Social Category', 'DOB', 'Age', 'Father Name', 'Mother Name', 'Mobile No.', 'Admission No.', 'Address', 'AADHAAR No.', 'APAAR ID', 'Student State Code', 'Mother Tongue', 'BPL Beneficiary'];
const DEF = ['Sl', 'Class', 'Name', 'Gender', 'Social Category', 'DOB', 'Age', 'Father Name', 'Mobile No.'];

function colState() {
  let s = {};
  try {
    s = JSON.parse(localStorage.getItem('sdbCols') || '{}');
  } catch (e) {}
  const o = (s.o || []).filter((c) => RC.includes(c));
  RC.forEach((c) => {
    if (!o.includes(c)) o.push(c);
  });
  return { o, c: s.c || DEF };
}
function colsSave() {
  const el = $('#cols') || $('#pcols');
  if (!el) return;
  try {
    localStorage.setItem(
      'sdbCols',
      JSON.stringify({
        o: [...el.querySelectorAll('input')].map((i) => i.value),
        c: [...el.querySelectorAll('input:checked')].map((i) => i.value)
      })
    );
  } catch (e) {}
}
const colDone = () => ($('#cols') ? runRep() : colsSave());
function colMv(b, d) {
  const l = b.closest('label');
  const s = d < 0 ? l.previousElementSibling : l.nextElementSibling;
  if (s) d < 0 ? l.parentNode.insertBefore(l, s) : l.parentNode.insertBefore(s, l);
  colDone();
}
function colReset() {
  try {
    localStorage.removeItem('sdbCols');
  } catch (e) {}
  render();
  toast('Column order reset');
}
let dragEl = null;
document.addEventListener('dragstart', (e) => {
  const l = e.target.closest && e.target.closest('#cols label,#pcols label');
  if (l) {
    dragEl = l;
    e.dataTransfer.effectAllowed = 'move';
    l.classList.add('dg');
  }
});
document.addEventListener('dragover', (e) => {
  if (dragEl && e.target.closest && e.target.closest('#cols label,#pcols label')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  const l = e.target.closest && e.target.closest('#cols label,#pcols label');
  if (dragEl && l && l !== dragEl) {
    e.preventDefault();
    l.parentNode.insertBefore(dragEl, dragEl.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING ? l.nextSibling : l);
  }
});
document.addEventListener('dragend', () => {
  if (dragEl) {
    dragEl.classList.remove('dg');
    dragEl = null;
    colDone();
  }
});

const colLabels = (st) =>
  st.o
    .map(
      (c) =>
        `<label draggable="true"><span class="gr">⠿</span><input type="checkbox" value="${c}" ${st.c.includes(c) ? 'checked' : ''} onchange="colsSave()"> <span>${c === 'Sl' ? 'Sl. No.' : c}</span><button type="button" class="mvb" title="Move earlier" onclick="colMv(this,-1);event.preventDefault()">◀</button><button type="button" class="mvb" title="Move later" onclick="colMv(this,1);event.preventDefault()">▶</button></label>`
    )
    .join('');

/* ---------- Reports ---------- */
function rep() {
  return `<section class="report-page">
    <div class="report-title"><div><h2>Reports &amp; Analytics</h2><p>Prepare clear student reports, apply filters, preview, print or export to Excel.</p></div><span class="report-badge">SESSION ${esc(session)}</span></div>
    <div class="report-panel">
      <div class="report-controls">
        <label class="report-field"><span>Report type</span><select id="rt" onchange="runRep()"><option value="list">Custom student list</option><option value="str">Strength statement (class × category)</option><option value="bd">Birthday list</option><option value="pend">Pending Aadhaar / APAAR list</option><option value="iss">All data issues</option></select></label>
        <div class="report-field"><span>Class</span>${msel('rc', 'Classes', ORD.filter((x) => rows.some((r) => r.Class === x)))}</div>
        <label class="report-field"><span>Social category</span><select id="rk" onchange="runRep()"><option value="">All categories</option>${uniq('Social Category').map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>
        <label class="report-field"><span>Gender</span><select id="rg" onchange="runRep()"><option value="">Boys &amp; girls</option><option>Male</option><option>Female</option></select></label>
        ${rsHtml()}
        <label class="report-field" id="reportMonthField"><span>Birthday month</span><select id="rm" onchange="runRep()">${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => `<option value="${i}" ${i === new Date().getMonth() ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      </div>
      <div class="report-column-panel" id="colsPanel">
        <div class="report-column-title"><b>Choose and arrange columns</b><small>Tick the columns to print. Drag a column, or use the arrows, to change the order.</small><button type="button" class="b g" style="margin-left:auto;padding:5px 11px" onclick="colReset()">Reset order</button></div>
        <div class="report-columns" id="cols">${((st) => st.o.map((c) => `<label draggable="true"><span class="gr">⠿</span><input type="checkbox" value="${c}" ${st.c.includes(c) ? 'checked' : ''} onchange="runRep()"> <span>${c === 'Sl' ? 'Sl. No.' : c}</span><button type="button" class="mvb" title="Move earlier" onclick="colMv(this,-1);event.preventDefault()">◀</button><button type="button" class="mvb" title="Move later" onclick="colMv(this,1);event.preventDefault()">▶</button></label>`).join(''))(colState())}</div>
      </div>
      ${ordHtml()}
      <div class="report-actions">
        <button class="b" onclick="printRep()">Print / Save as PDF</button>
        <button class="b report-excel" onclick="exportRepExcel()">Export report to Excel (.xlsx)</button>
        <span class="report-hint">Excel export uses the report type and filters selected above.</span>
      </div>
    </div>
    <div class="report-preview">
      <div class="report-preview-head"><div><b>Report preview</b><span id="rpStatus">Preparing report…</span></div><span class="preview-label">READABLE PREVIEW</span></div>
      <div id="repSelBar" class="rep-sel-bar"></div>
      <div class="report-scroll"><div class="doc" id="rp"></div></div>
    </div>
  </section>`;
}

function repRows(base) {
  return rows
    .filter(
      (r) =>
        !GONE.includes(r.Class) &&
        (!RCL.length || RCL.includes(r.Class)) &&
        (!$('#rk').value || r['Social Category'] === $('#rk').value) &&
        (!$('#rg').value || r.Gender === $('#rg').value) &&
        (base || !RSEL_ONLY || !RSEL.size || RSEL.has(r._id))
    )
    .sort(cmpFor(SRT));
}

const repTbl = (h, list, cellsFn, forPrint = false) => {
  const allChecked = list.length > 0 && list.every((r) => RSEL.has(r._id));
  const chkHead = forPrint ? '' : `<th class="rep-chk-col"><input type="checkbox" ${allChecked ? 'checked' : ''} onchange="repSelAllVisible(this.checked)" title="Select all shown"></th>`;
  const rowsHtml = list
    .map((r, i) => {
      const cells = cellsFn(r, i).map((x) => `<td>${esc(x)}</td>`).join('');
      if (forPrint) return `<tr>${cells}</tr>`;
      const isSel = RSEL.has(r._id);
      return `<tr data-sid="${r._id}" class="rep-row ${isSel ? 'rep-row-sel' : ''}" onclick="repRowClick(${r._id}, event)"><td class="rep-chk-col" onclick="event.stopPropagation()"><input type="checkbox" ${isSel ? 'checked' : ''} onchange="repRowToggle(${r._id}, this.checked)"></td>${cells}</tr>`;
    })
    .join('');
  return `<table><thead><tr>${chkHead}${h.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
};

function buildRepHtml(onlySelected = false, forPrint = false) {
  const t = $('#rt').value;
  let R = repRows();
  if (onlySelected && RSEL.size) R = R.filter((r) => RSEL.has(r._id));
  const cs = [...document.querySelectorAll('#cols input:checked')].map((i) => i.value);
  let h = '';
  land = false;

  if (t === 'list') {
    land = cs.length > 6;
    h = head('Student list' + (RCL.length ? ' — Class ' + RCL.join(', ') : '')) + repTbl(cs.map((c) => (c === 'Sl' ? 'Sl. No.' : c)), R, (r, i) => cs.map((c) => cv(r, c, i)), forPrint) + `<p>Total: ${R.length}</p>`;
  } else if (t === 'str') {
    land = true;
    const cats = ['SC', 'ST', 'OBC', 'GENERAL'];
    const cell = (L, g) => cats.map((k) => L.filter((r) => r['Social Category'] === k && r.Gender === g).length);
    const rowOf = (n, L) => [n, ...cell(L, 'Male'), ...cell(L, 'Female'), L.length, L.filter((r) => r['Minority Group'] && !/NA/.test(r['Minority Group'])).length];
    h = head('Enrollment strength') + tbl(['Class', ...cats.map((c) => c + ' B'), ...cats.map((c) => c + ' G'), 'Total', 'Minority'], [...ORD.filter((x) => R.some((r) => r.Class === x)).map((x) => rowOf(x, R.filter((r) => r.Class === x))), rowOf('Total', R)]) + `<p>B = boys, G = girls. As on ${today()}.</p>`;
  } else if (t === 'bd') {
    const m = +$('#rm').value;
    const L = R.filter((r) => pd(r.DOB)?.getMonth() === m).sort((a, b) => pd(a.DOB).getDate() - pd(b.DOB).getDate());
    h = head('Birthdays') + repTbl(['Date', 'Name', 'Class', 'Turning'], L, (r) => [r.DOB.slice(0, 5), r.Name, r.Class, new Date().getFullYear() - pd(r.DOB).getFullYear()], forPrint);
  } else {
    const pe = t === 'pend';
    const L = R.filter((r) => (pe ? r._x.some((x) => /Aadhaar|APAAR/.test(x)) : r._x.length));
    land = true;
    h = head(pe ? 'Pending Aadhaar / APAAR' : 'Data issues') + repTbl(['Sl', 'Class', 'Name', 'Father', 'Mobile', 'Issues'], L, (r, i) => [i + 1, r.Class, r.Name, r['Father Name'], r['Mobile No.'], (pe ? r._x.filter((x) => /Aadhaar|APAAR/.test(x)) : r._x).join(', ')], forPrint) + `<p>Total: ${L.length}</p>`;
  }
  return { h, count: R.length };
}

let land = false;
function runRep() {
  colsSave();
  if ($('#ms-rs')) $('#ms-rs .ms-b').textContent = rsLab();
  const t = $('#rt').value;
  $('#colsPanel').style.display = t === 'list' ? '' : 'none';
  $('#ordPanel').style.display = ['list', 'pend', 'iss'].includes(t) ? '' : 'none';
  $('#reportMonthField').style.display = t === 'bd' ? '' : 'none';
  const { h, count } = buildRepHtml(false, false);
  const reportNames = { list: 'Custom student list', str: 'Strength statement', bd: 'Birthday list', pend: 'Pending Aadhaar / APAAR', iss: 'All data issues' };
  $('#rpStatus').textContent = `${reportNames[t]} · ${count} matching student records${RCL.length ? ' · Class ' + RCL.join(', ') : ''}${$('#rk').value ? ' · ' + $('#rk').value : ''}${$('#rg').value ? ' · ' + $('#rg').value : ''}`;
  $('#rp').innerHTML = h;
  updateRepSelBar();
}

function exportRepExcel(onlySelected = false) {
  const t = $('#rt').value;
  let R = repRows();
  if (onlySelected && RSEL.size) R = R.filter((r) => RSEL.has(r._id));
  let headers = [];
  let data = [];
  let file = 'Student_Report';
  if (t === 'list') {
    const cs = [...document.querySelectorAll('#cols input:checked')].map((i) => i.value);
    headers = cs.map((c) => (c === 'Sl' ? 'Sl. No.' : c));
    data = R.map((r, i) => cs.map((c) => cv(r, c, i) ?? ''));
    file = onlySelected ? 'Selected_Students_Report' : 'Custom_Student_List';
  } else if (t === 'str') {
    const cats = ['SC', 'ST', 'OBC', 'GENERAL'];
    const cell = (L, g) => cats.map((k) => L.filter((r) => r['Social Category'] === k && r.Gender === g).length);
    const rowOf = (n, L) => [n, ...cell(L, 'Male'), ...cell(L, 'Female'), L.length, L.filter((r) => r['Minority Group'] && !/NA/.test(r['Minority Group'])).length];
    headers = ['Class', ...cats.map((c) => c + ' B'), ...cats.map((c) => c + ' G'), 'Total', 'Minority'];
    data = [...ORD.filter((x) => R.some((r) => r.Class === x)).map((x) => rowOf(x, R.filter((r) => r.Class === x))), rowOf('Total', R)];
    file = 'Class_Strength_Report';
  } else if (t === 'bd') {
    const m = +$('#rm').value;
    const L = R.filter((r) => pd(r.DOB)?.getMonth() === m).sort((a, b) => pd(a.DOB).getDate() - pd(b.DOB).getDate());
    headers = ['Date', 'Name', 'Class', 'Turning'];
    data = L.map((r) => [r.DOB.slice(0, 5), r.Name, r.Class, new Date().getFullYear() - pd(r.DOB).getFullYear()]);
    file = 'Birthday_Report';
  } else {
    const pe = t === 'pend';
    const L = R.filter((r) => (pe ? r._x.some((x) => /Aadhaar|APAAR/.test(x)) : r._x.length));
    headers = ['Sl', 'Class', 'Name', 'Father', 'Mobile', 'Issues'];
    data = L.map((r, i) => [i + 1, r.Class, r.Name, r['Father Name'], r['Mobile No.'], (pe ? r._x.filter((x) => /Aadhaar|APAAR/.test(x)) : r._x).join(', ')]);
    file = pe ? 'Pending_Aadhaar_APAAR_Report' : 'Data_Issues_Report';
  }
  if (!data.length) return toast('No records in this report to export');
  xlsx(R, file, { reportHeaders: headers, reportData: data });
  toast(`${data.length} report rows exported to Excel`);
}

function printRep(onlySelected = false) {
  const { h } = buildRepHtml(onlySelected, true);
  openPrintSettings(h, land, onlySelected ? 'Selected Students Report' : 'Report / Student List');
}

function openPrintSettings(html, wide, title = 'Print document') {
  const m = $('#modal');
  m.dataset.printHtml = html;
  m.dataset.printLand = wide ? '1' : '0';
  m.innerHTML = `<div class="mb"><h2 style="margin-top:0">PDF / Print settings</h2><p style="color:var(--mu)">${esc(title)} · Use the browser print window and choose “Save as PDF”.</p>
  <div class="fg">
    <label>Paper size<select id="psize"><option>A4</option><option>A3</option><option>Letter</option><option>Legal</option></select></label>
    <label>Orientation<select id="porient"><option value="portrait" ${wide ? '' : 'selected'}>Portrait</option><option value="landscape" ${wide ? 'selected' : ''}>Landscape</option></select></label>
    <label>Print mode<select id="pmode"><option value="normal">Normal – readable size</option><option value="compact">Compact – fit more rows</option></select></label>
    <label>Top margin (mm)<input id="ptop" type="number" min="0" max="40" value="10"></label>
    <label>Bottom margin (mm)<input id="pbot" type="number" min="0" max="40" value="10"></label>
    <label>Left margin (mm)<input id="pleft" type="number" min="0" max="40" value="10"></label>
    <label>Right margin (mm)<input id="pright" type="number" min="0" max="40" value="10"></label>
  </div>
  <div class="bar" style="justify-content:flex-end;margin-top:16px"><button class="b g" onclick="closeM()">Cancel</button><button class="b" onclick="printConfigured()">Continue to Print / Save PDF</button></div></div>`;
  m.hidden = false;
}

function printConfigured() {
  const m = $('#modal');
  const v = (id) => Math.max(0, Math.min(40, +$('#' + id).value || 0));
  const size = $('#psize').value;
  const ori = $('#porient').value;
  const mode = $('#pmode').value;
  const css = `@page{size:${size} ${ori};margin:${v('ptop')}mm ${v('pright')}mm ${v('pbot')}mm ${v('pleft')}mm}` + (mode === 'compact' ? `.doc{font-size:9px!important}.doc th,.doc td{font-size:8px!important;padding:2px 3px!important}` : '');
  $('#pg').textContent = css;
  $('#pa').innerHTML = `<div class="doc">${m.dataset.printHtml}</div>`;
  closeM();
  print();
}

function openPrintCols(def) {
  const L = view();
  const m = $('#modal');
  m.innerHTML = `<div class="mb"><div class="bar"><h2 style="flex:1;margin:0">Print student list</h2><button class="b g" onclick="closeM()">Close</button></div>
  <div class="fg">
    <label>Students to print<select id="pcs"><option value="filtered" ${def === 'selected' ? '' : 'selected'}>Current filtered list (${L.length})</option><option value="selected" ${def === 'selected' ? 'selected' : ''} ${sel.size ? '' : 'disabled'}>Selected students (${sel.size})</option></select></label>
    <label>Paper size<select id="pps"><option>A4</option><option>A3</option><option>Letter</option><option>Legal</option></select></label>
    <label>Orientation<select id="pco"><option value="portrait">Portrait</option><option value="landscape" selected>Landscape</option></select></label>
    <label>List heading<input id="pht" placeholder="Student list"></label>
    <label>Order<select id="pso" onchange="presetSetP(this.value)">${popts(SRTP)}</select></label>
    <label>Age as on<input type="date" id="pao" value="${AGEON || isoToday()}"></label>
  </div>
  <h3 style="margin:18px 0 4px">Arrange columns</h3><p style="margin:0 0 10px;color:var(--mu);font-size:12.5px">Tick the columns to print. Drag a column, or use the arrows, to change the order.</p>
  <div class="report-columns" id="pcols">${colLabels(colState())}</div>
  <div class="bar" style="justify-content:flex-end;margin-top:16px"><button class="b g" onclick="try{localStorage.removeItem('sdbCols')}catch(e){}openPrintCols($('#pcs').value)">Reset order</button><button class="b" onclick="doPrintCols()">Print / Save as PDF</button></div></div>`;
  m.hidden = false;
}

function doPrintCols() {
  const cs = [...document.querySelectorAll('#pcols input:checked')].map((i) => i.value);
  if (!cs.length) return toast('Tick at least one column');
  colsSave();
  AGEON = $('#pao').value || '';
  const L = ($('#pcs').value === 'selected' ? rows.filter((r) => sel.has(r._id)) : view()).slice().sort(cmpFor(SRT));
  if (!L.length) return toast('No students to print');
  $('#pg').textContent = `@page{size:${$('#pps').value} ${$('#pco').value};margin:10mm}`;
  $('#pa').innerHTML = `<div class="doc">${head($('#pht').value || 'Student list') + tbl(cs.map((c) => (c === 'Sl' ? 'Sl. No.' : c)), L.map((r, i) => cs.map((c) => cv(r, c, i))))}<p>Total: ${L.length}</p></div>`;
  closeM();
  print();
}

function openExcelExport(defaultScope = 'filtered') {
  const L = view();
  const m = $('#modal');
  m.innerHTML = `<div class="mb"><div class="bar"><h2 style="flex:1;margin:0">Excel export settings</h2><button class="b g" onclick="closeM()">Close</button></div>
  <p style="color:var(--mu)">Export filtered, selected, or all student records to Excel (.xlsx).</p>
  <div class="fg">
    <label>Records to export<select id="exscope"><option value="filtered" ${defaultScope === 'filtered' ? 'selected' : ''}>Current filtered results (${L.length})</option><option value="selected" ${defaultScope === 'selected' ? 'selected' : ''} ${sel.size ? '' : 'disabled'}>Selected students (${sel.size})</option><option value="all">All students (${rows.length})</option></select></label>
    <label>Paper size<select id="exsize"><option value="9">A4</option><option value="8">A3</option><option value="1">Letter</option><option value="5">Legal</option></select></label>
    <label>Orientation<select id="exorient"><option value="portrait">Portrait</option><option value="landscape" selected>Landscape</option></select></label>
    <label>Print layout<select id="exfit"><option value="width">Fit all columns to one page wide</option><option value="normal">Normal size</option></select></label>
    <label>Top margin (mm)<input id="extop" type="number" min="0" max="40" value="10"></label>
    <label>Bottom margin (mm)<input id="exbot" type="number" min="0" max="40" value="10"></label>
    <label>Left margin (mm)<input id="exleft" type="number" min="0" max="40" value="10"></label>
    <label>Right margin (mm)<input id="exright" type="number" min="0" max="40" value="10"></label>
  </div>
  <div class="bar" style="justify-content:flex-end;margin-top:16px"><button class="b g" onclick="closeM()">Cancel</button><button class="b" onclick="exportExcelConfigured()">Export .xlsx</button></div></div>`;
  m.hidden = false;
}

function exportExcelConfigured() {
  const scope = $('#exscope').value;
  const L = scope === 'all' ? rows.slice() : scope === 'selected' ? rows.filter((r) => sel.has(r._id)) : view();
  if (!L.length) return toast('No student records to export');
  const v = (id) => Math.max(0, Math.min(40, Number($('#' + id).value) || 0));
  const opts = { paperSize: $('#exsize').value, orientation: $('#exorient').value, fit: $('#exfit').value === 'width', top: v('extop'), bottom: v('exbot'), left: v('exleft'), right: v('exright') };
  closeM();
  xlsx(L, scope === 'filtered' ? 'Filtered_Students' : scope === 'selected' ? 'Selected_Students' : 'All_Students', opts);
  toast(`${L.length} student records exported to Excel`);
}

/* ---------- Data & Backup ---------- */
function data() {
  return `<h2>Data &amp; backup</h2>
  <div class="box"><p>Stored in local SQLite database (${rows.length} students) with offline browser cache. Export backups regularly.</p>
    <div class="bar"><button class="b" onclick="xlsx(rows,'Student_Database_2026-27')">Export Excel (.xlsx)</button><button class="b g" onclick="csv()">Export CSV</button><button class="b g" onclick="jsn()">Backup (.json)</button></div>
  </div>
  <div class="box bulk-upload-box">
    <div class="bulk-upload-heading"><div><h3 style="margin:0">Bulk student upload</h3><p>Download the Excel template, enter multiple student records, then upload the completed workbook.</p></div><span class="bulk-icon">XLSX</span></div>
    <div class="bar"><button class="b" onclick="downloadBulkTemplate()">Download sample Excel template</button><span class="tag">27 required column headings</span></div>
    <div class="bulk-steps"><div><b>1</b><span>Download the template</span></div><div><b>2</b><span>Fill one student per row</span></div><div><b>3</b><span>Upload the completed file</span></div></div>
    <div class="bar"><label class="report-field"><span>Import method</span><select id="im"><option value="merge">Merge – update matching Admission No., add new</option><option value="replace">Replace everything</option></select></label><label class="report-field"><span>Choose Excel / JSON file</span><input type="file" id="imf" accept=".xlsx,.json" onchange="imp(this.files[0])"></label></div>
    <div class="bulk-notes"><b>Important instructions</b><ul><li>Do not rename, remove or reorder the 27 column headings.</li><li>Enter DOB and Admission Date as <b>DD/MM/YYYY</b>.</li><li>Use class values SV, I, II, III, IV, V, VI, VII, VIII, IX or X.</li><li>Use Gender as <b>Male</b> or <b>Female</b>; Social Category as SC, ST, OBC or GENERAL.</li></ul></div>
  </div>
  <div class="box"><h3 style="margin-top:0">Year-end</h3><div class="bar"><button class="b g" onclick="promo()">Promote all students to next class</button><button class="b g" ${undoInfo.available ? '' : 'disabled'} onclick="undo()">Undo last change</button></div><p style="color:var(--mu);margin:0">SV→I … IX→X; Class X becomes “Passed out” and is excluded from reports.</p></div>
  <div class="box"><h3 style="margin-top:0">Settings</h3><div class="bar"><input id="sn" value="${esc(school)}" style="min-width:260px" placeholder="School name"><input id="ss" value="${esc(session)}" style="width:130px" placeholder="Session"><button class="b" onclick="saveSettings()">Save settings</button><button class="b d" onclick="resetDb()">Reset to sample data</button></div></div>`;
}

async function saveSettings() {
  try {
    await api('/api/settings', { method: 'POST', body: JSON.stringify({ school: $('#sn').value, session: $('#ss').value }) });
    render();
    toast('Settings saved');
  } catch (err) {
    toast(err.message);
  }
}

async function promo() {
  if (!confirm('Promote every active student to the next class?')) return;
  try {
    const res = await api('/api/students/promote-all', { method: 'POST' });
    render();
    toast(`Promoted ${res.promoted || 0}, Passed out ${res.passedOut || 0}`, true);
  } catch (err) {
    toast(err.message);
  }
}

async function resetDb() {
  if (!confirm('Discard all edits and restore the original sample data?')) return;
  try {
    await api('/api/reset', { method: 'POST' });
    render();
    toast('Original data restored', true);
  } catch (err) {
    toast(err.message);
  }
}

async function imp(f) {
  if (!f) return;
  try {
    let L;
    if (/\.json$/i.test(f.name)) {
      L = JSON.parse(await f.text());
    } else {
      const a = await readXlsx(await f.arrayBuffer());
      const h = a[0].map((x) => String(x || '').trim());
      L = a.slice(1).map((r) => {
        const o = {};
        h.forEach((k, i) => {
          if (COLS.includes(k)) o[k] = String(r[i] ?? '');
        });
        return o;
      });
    }
    L = L.filter((o) => o.Name && String(o.Name).trim());
    if (!L.length) return toast('No student rows found – check the column headings');
    const mode = $('#im').value;
    const res = await api('/api/students/import', { method: 'POST', body: JSON.stringify({ records: L, mode }) });
    render();
    toast(`Imported: ${res.added} added, ${res.updated} updated`, true);
  } catch (err) {
    toast(err.message || 'Could not read this file');
  }
}

function dl(b, n) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = n;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const cleanRow = (r) => COLS.map((k) => String(r[k] ?? ''));
function csv() {
  dl(new Blob(['\ufeff' + [COLS, ...rows.map(cleanRow)].map((r) => r.map((v) => '"' + v.replace(/"/g, '""') + '"').join(',')).join('\r\n')], { type: 'text/csv' }), 'Student_Database_2026-27.csv');
}
function jsn() {
  dl(new Blob([JSON.stringify(rows, (k, v) => (k === '_x' ? undefined : v))], { type: 'application/json' }), 'student_backup_' + new Date().toISOString().slice(0, 10) + '.json');
}
function downloadBulkTemplate() {
  const sample = { Class: 'VII', Name: 'SAMPLE STUDENT', Gender: 'Male', 'Social Category': 'OBC', DOB: '15/08/2013', 'Mother Name': 'SAMPLE MOTHER', 'Father Name': 'SAMPLE FATHER', 'AADHAAR No.': 'NA', 'Name As per AADHAAR': 'SAMPLE STUDENT', Address: 'Village, Post, Block, District', Pincode: '764056', 'Mobile No.': '9000000000', 'Mother Tongue': 'Odia', 'Minority Group': 'NA', 'BPL Beneficiary': 'NO', 'Type of Impairments': 'NA', 'Disability Certificate': 'NO', 'Disability Percentage (in %)': '0', 'Admission No.': 'DEMO-001', 'Admission Date': '01/04/2026', 'Initialised at SDMS': '2026-27', 'Student State Code': 'NA', 'Is Repeater': 'NO', 'Entry Status': 'Completed', 'AADHAAR Validation Status': 'Not Defined', 'APAAR ID': 'NA', 'APAAR Status': 'NA' };
  xlsx([sample], 'Student_Bulk_Upload_Template');
  toast('Sample Excel template downloaded');
}

/* ---------- Minimal zero-dependency XLSX reader / writer ---------- */
async function inflate(b) {
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
async function unzip(buf) {
  const u = new Uint8Array(buf);
  const dv = new DataView(buf);
  const td = new TextDecoder();
  let e = u.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const o = {};
  for (let i = 0; i < n; i++) {
    const m = dv.getUint16(p + 10, true);
    const cs = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true);
    const xl = dv.getUint16(p + 30, true);
    const cl = dv.getUint16(p + 32, true);
    const lo = dv.getUint32(p + 42, true);
    const nm = td.decode(u.subarray(p + 46, p + 46 + nl));
    const s = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    const d = u.subarray(s, s + cs);
    o[nm] = m === 0 ? d : await inflate(d);
    p += 46 + nl + xl + cl;
  }
  return o;
}
async function readXlsx(buf) {
  const z = await unzip(buf);
  const td = new TextDecoder();
  const P = (s) => new DOMParser().parseFromString(s, 'text/xml');
  const T = (n) => [...n.getElementsByTagName('t')].map((t) => t.textContent).join('');
  const ss = z['xl/sharedStrings.xml'] ? [...P(td.decode(z['xl/sharedStrings.xml'])).getElementsByTagName('si')].map(T) : [];
  const nm = Object.keys(z).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  const out = [];
  for (const r of P(td.decode(z[nm])).getElementsByTagName('row')) {
    const a = [];
    for (const c of r.getElementsByTagName('c')) {
      let ci = 0;
      for (const ch of c.getAttribute('r').replace(/\d/g, '')) ci = ci * 26 + ch.charCodeAt(0) - 64;
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0];
      a[ci - 1] = t === 's' ? ss[+v.textContent] : t === 'inlineStr' ? T(c) : v ? v.textContent : '';
    }
    out.push(a);
  }
  return out;
}
function crc(u) {
  const t = crc.t || (crc.t = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let x = -1;
  for (const b of u) x = t[(x ^ b) & 255] ^ (x >>> 8);
  return (x ^ -1) >>> 0;
}
function zip(files) {
  const te = new TextEncoder();
  const P = [];
  const C = [];
  let off = 0;
  for (const [n, s] of Object.entries(files)) {
    const nb = te.encode(n);
    const d = te.encode(s);
    const c = crc(d);
    const h = new DataView(new ArrayBuffer(30));
    const g = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nb.length, true);
    P.push(h.buffer, nb, d);
    g.setUint32(0, 0x02014b50, true); g.setUint16(4, 20, true); g.setUint16(6, 20, true); g.setUint32(16, c, true); g.setUint32(20, d.length, true); g.setUint32(24, d.length, true); g.setUint16(28, nb.length, true); g.setUint32(42, off, true);
    C.push(g.buffer, nb);
    off += 30 + nb.length + d.length;
  }
  const cs = C.reduce((a, b) => a + b.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, C.length / 2, true); e.setUint16(10, C.length / 2, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...P, ...C, e.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xlsx(L, name, opts = {}) {
  const cn = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
  const x = (v) => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const makeSheet = (headers, data, widths, tableName, tableId) => {
    const all = [headers, ...data];
    const last = cn(headers.length - 1);
    const ref = `A1:${last}${all.length}`;
    const rowsXml = all.map((r, i) => `<row r="${i + 1}"${i === 0 ? ' ht="30" customHeight="1"' : ''}>${r.map((v, j) => `<c r="${cn(j)}${i + 1}" t="inlineStr" s="${i === 0 ? 1 : i % 2 ? 2 : 0}"><is><t xml:space="preserve">${x(v)}</t></is></c>`).join('')}</row>`).join('');
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${opts.fit ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rowsXml}</sheetData>${opts.paperSize ? `<pageMargins left="${(opts.left ?? 10) / 25.4}" right="${(opts.right ?? 10) / 25.4}" top="${(opts.top ?? 10) / 25.4}" bottom="${(opts.bottom ?? 10) / 25.4}" header="0.3" footer="0.3"/><pageSetup paperSize="${opts.paperSize}" orientation="${opts.orientation || 'landscape'}"${opts.fit ? ' fitToWidth="1" fitToHeight="0"' : ''}/>` : ''}<tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`;
    const tableXml = `<?xml version="1.0" encoding="UTF-8"?><table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${tableId}" name="${tableName}" displayName="${tableName}" ref="${ref}" totalsRowShown="0"><autoFilter ref="${ref}"/><tableColumns count="${headers.length}">${headers.map((h, i) => `<tableColumn id="${i + 1}" name="${x(h) || 'Column ' + (i + 1)}"/>`).join('')}</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
    const rel = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table${tableId}.xml"/></Relationships>`;
    return { sheetXml, tableXml, rel };
  };
  const exportHeaders = opts.reportHeaders || COLS;
  const studentRows = opts.reportData || L.map(cleanRow);
  const widths = exportHeaders.map((c) => Math.min(36, Math.max(14, String(c).length + 4)));
  const metrics = [
    ['Total students', L.length],
    ['Boys', L.filter((r) => r.Gender === 'Male').length],
    ['Girls', L.filter((r) => r.Gender === 'Female').length],
    ['BPL beneficiaries', L.filter((r) => /^YES$/i.test(r['BPL Beneficiary'] || '')).length],
    ['Minority', L.filter((r) => r['Minority Group'] && !/NA/i.test(r['Minority Group'])).length],
    ['Divyang', L.filter((r) => r['Type of Impairments'] && !/^NA$/i.test(r['Type of Impairments'])).length],
    ['APAAR generated', L.filter((r) => r['APAAR Status'] === 'Generated').length],
    ['Aadhaar verified', L.filter((r) => /Verified/i.test(r['AADHAAR Validation Status'] || '')).length]
  ];
  const a = makeSheet(exportHeaders, studentRows, widths, 'StudentRecords', 1);
  const b = makeSheet(['Metric', 'Count'], metrics, [30, 16], 'SummaryTable', 2);
  const content = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/><Override PartName="/xl/tables/table2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/></Types>';
  const styles = '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2457A6"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" fillId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const wb = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Student Data" sheetId="1" r:id="rId1"/><sheet name="Summary" sheetId="2" r:id="rId2"/></sheets></workbook>';
  const rel = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  dl(zip({ '[Content_Types].xml': content, '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>', 'xl/workbook.xml': wb, 'xl/_rels/workbook.xml.rels': rel, 'xl/styles.xml': styles, 'xl/worksheets/sheet1.xml': a.sheetXml, 'xl/worksheets/_rels/sheet1.xml.rels': a.rel, 'xl/tables/table1.xml': a.tableXml, 'xl/worksheets/sheet2.xml': b.sheetXml, 'xl/worksheets/_rels/sheet2.xml.rels': b.rel, 'xl/tables/table2.xml': b.tableXml }), name + '.xlsx');
}

/* ---------- Theme, Mobile Drawer & PWA Install ---------- */
(() => {
  const d = document.documentElement;
  let t;
  try { t = localStorage.getItem('sdbTheme'); } catch (e) {}
  d.dataset.theme = t || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  const toggleTheme = () => {
    d.dataset.theme = d.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('sdbTheme', d.dataset.theme); } catch (e) {}
  };
  if ($('#themeBtn')) $('#themeBtn').onclick = toggleTheme;
  if ($('#themeBtnMobile')) $('#themeBtnMobile').onclick = toggleTheme;
  if ($('#menuBtn')) $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeM();
});

let deferredInstallPrompt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

function instHelp() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const and = /Android/.test(ua);
  const steps = ios
    ? ['Open this page in <b>Safari</b>. Installing does not work from other iPhone browsers.', 'Tap the <b>Share</b> button.', 'Choose <b>Add to Home Screen</b>, then tap <b>Add</b>.']
    : and
      ? ['Open this page in <b>Chrome</b>.', 'Tap the <b>⋮</b> menu at the top right.', 'Tap <b>Install app</b> (or Add to Home screen), then <b>Install</b>.']
      : ['Open this page in <b>Chrome</b> or <b>Edge</b>.', 'Click the <b>install icon</b> at the right end of the address bar, or open the browser menu and choose <b>Install Student Database</b>.', 'Click <b>Install</b>.'];
  $('#modal').innerHTML = `<div class="mb"><h2 style="margin:0 0 6px">Install Student Database</h2><p style="color:var(--mu);margin:0 0 12px">Follow these steps on this device:</p><ol style="line-height:1.9">${steps.map((x) => `<li>${x}</li>`).join('')}</ol><div class="bar" style="justify-content:flex-end"><button class="b" onclick="closeM()">Got it</button></div></div>`;
  $('#modal').hidden = false;
}

async function triggerInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
  } else {
    instHelp();
  }
}

if ($('#inst')) $('#inst').onclick = triggerInstall;
if ($('#instMobile')) $('#instMobile').onclick = triggerInstall;

addEventListener('appinstalled', () => {
  $('#inst')?.remove();
  $('#instMobile')?.remove();
  toast('App installed');
});

if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) {
  $('#inst')?.remove();
  $('#instMobile')?.remove();
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

loadInitial();
