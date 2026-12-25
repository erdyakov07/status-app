/* Статусы сотрудников — логика приложения */
(function () {
  'use strict';

  // ---------- Константы и настройки ----------

  const STATUS = {
    working: { label: 'Работаю' },
    break: { label: 'На перерыве' },
    dayoff: { label: 'Выходной' },
    unknown: { label: 'Не отмечен' },
  };
  const PICKABLE = ['working', 'break', 'dayoff'];
  // Порядок статусов в списке: сначала работают, потом перерыв, выходной, в конце не отмеченные
  const STATUS_ORDER = { working: 0, break: 1, dayoff: 2, unknown: 3 };
  // Подразделения: код (хранится в базе) -> подпись на экране
  const DEPARTMENT = {
    rm: { label: 'РМ' },
    em: { label: 'ЕМ' },
    picking: { label: 'Пикинг' },
    receiving: { label: 'Приемка' },
  };
  const DEPT_ORDER = ['rm', 'em', 'picking', 'receiving'];
  const DEPT_NONE_LABEL = 'Не назначено';
  const DEPT_RESET_HOUR = 23; // подразделения сбрасываются каждый день в 23:00 по местному времени
  const EMPLOYEE_COUNT = 30;
  const POLL_MS = 15000;
  const LS_ME = 'statusApp.employeeId';
  const LS_DEMO = 'statusApp.demoData';
  const LS_DEMO_PINS = 'statusApp.demoPins';
  const EMP_COLUMNS = 'id, name, status, updated_at, department, department_changed_by, department_updated_at';

  const cfg = window.APP_CONFIG || {};
  const supabaseUrl = String(cfg.SUPABASE_URL || '').trim();
  const supabaseKey = String(cfg.SUPABASE_ANON_KEY || '').trim();
  const useSupabase = Boolean(
    supabaseUrl && supabaseKey && window.supabase && typeof window.supabase.createClient === 'function'
  );

  // ---------- Ссылки на элементы ----------

  const el = {
    demoBanner: document.getElementById('demoBanner'),
    syncPill: document.getElementById('syncPill'),
    syncText: document.getElementById('syncText'),
    meCard: document.getElementById('meCard'),
    meName: document.getElementById('meName'),
    changeMe: document.getElementById('changeMe'),
    statusPicker: document.getElementById('statusPicker'),
    summary: document.getElementById('summary'),
    listState: document.getElementById('listState'),
    employeeList: document.getElementById('employeeList'),
    chooser: document.getElementById('chooser'),
    chooserTitle: document.getElementById('chooserTitle'),
    chooserSubtitle: document.getElementById('chooserSubtitle'),
    chooserSearch: document.getElementById('chooserSearch'),
    chooserList: document.getElementById('chooserList'),
    chooserCancel: document.getElementById('chooserCancel'),
    deptChooser: document.getElementById('deptChooser'),
    deptTitle: document.getElementById('deptTitle'),
    deptSubtitle: document.getElementById('deptSubtitle'),
    deptOptions: document.getElementById('deptOptions'),
    deptCancel: document.getElementById('deptCancel'),
    pinModal: document.getElementById('pinModal'),
    pinTitle: document.getElementById('pinTitle'),
    pinSubtitle: document.getElementById('pinSubtitle'),
    pinForm: document.getElementById('pinForm'),
    pinInputLabel: document.getElementById('pinInputLabel'),
    pinInput: document.getElementById('pinInput'),
    pinRepeatWrap: document.getElementById('pinRepeatWrap'),
    pinRepeat: document.getElementById('pinRepeat'),
    pinError: document.getElementById('pinError'),
    pinSubmit: document.getElementById('pinSubmit'),
    pinCancel: document.getElementById('pinCancel'),
    toast: document.getElementById('toast'),
  };

  // ---------- Состояние ----------

  const state = {
    mode: useSupabase ? 'supabase' : 'demo',
    employees: [],
    meId: readStoredMe(),
    filter: null, // статус, по которому отфильтрован список (null — показывать всех)
    loading: true,
    loadError: null,
    saving: false,
    refreshing: false,
    // null — ещё подключаемся, true — realtime работает, false — realtime недоступен (остаётся опрос)
    realtimeConnected: null,
    chooserOpen: false,
    chooserCanCancel: false,
    deptTarget: null, // id сотрудника, которому сейчас меняем подразделение
    pinTarget: null, // id сотрудника, для которого открыто окно PIN
    pinMode: null, // 'setup' — придумать PIN, 'login' — ввести существующий
    pinBusy: false,
    pinOnSuccess: null,
    pinOnCancel: null,
  };

  let realtimeStarted = false;
  let pollingStarted = false;
  let toastTimer = null;
  let deptResetTimer = null;
  let resettingDepartments = false;
  let checkingChoice = false;
  let checkingStoredPin = false;
  let pinWarned = false;
  // id сотрудников, для которых изменение подразделения ещё сохраняется (оптимистичное обновление)
  const deptSaving = new Set();

  function readStoredMe() {
    try {
      const raw = localStorage.getItem(LS_ME);
      const id = raw ? Number(raw) : NaN;
      return Number.isInteger(id) && id > 0 ? id : null;
    } catch (e) {
      return null;
    }
  }

  function storeMe(id) {
    try {
      if (id == null) localStorage.removeItem(LS_ME);
      else localStorage.setItem(LS_ME, String(id));
    } catch (e) {
      /* localStorage может быть недоступен — не страшно */
    }
  }

  function normalizeEmployee(row) {
    const id = Number(row && row.id);
    const status = row && STATUS[row.status] ? row.status : 'unknown';
    const department = row && DEPARTMENT[row.department] ? row.department : '';
    const changedBy = Number(row && row.department_changed_by);
    return {
      id,
      name: String((row && row.name) || 'Сотрудник'),
      status,
      updated_at: row && row.updated_at ? row.updated_at : null,
      department,
      department_changed_by: Number.isInteger(changedBy) && changedBy > 0 ? changedBy : null,
      department_updated_at: row && row.department_updated_at ? row.department_updated_at : null,
    };
  }

  function statusClass(status) {
    return 'st-' + (STATUS[status] ? status : 'unknown');
  }

  function statusLabel(status) {
    return (STATUS[status] || STATUS.unknown).label;
  }

  function statusRank(status) {
    return Object.prototype.hasOwnProperty.call(STATUS_ORDER, status) ? STATUS_ORDER[status] : 3;
  }

  // Сравнение имён по алфавиту; числа внутри имён идут по порядку (№2 раньше №10)
  function compareNames(a, b) {
    return a.name.localeCompare(b.name, 'ru', { numeric: true });
  }

  // Сортировка для основного списка: по статусу, внутри группы — по имени
  function sortEmployees(list) {
    return list.slice().sort((a, b) => statusRank(a.status) - statusRank(b.status) || compareNames(a, b));
  }

  // ---------- Хранилище: демо-режим (localStorage) ----------

  const demoStore = {
    bc: null,
    onChange: null,

    defaultList() {
      return Array.from({ length: EMPLOYEE_COUNT }, (_, i) => ({
        id: i + 1,
        name: 'Сотрудник №' + (i + 1),
        status: 'unknown',
        updated_at: null,
        department: '',
        department_changed_by: null,
        department_updated_at: null,
      }));
    },

    load() {
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(LS_DEMO) || 'null');
      } catch (e) {
        saved = null;
      }
      const base = this.defaultList();
      if (!Array.isArray(saved)) return base;
      const byId = new Map(saved.map((e) => [Number(e && e.id), e]));
      return base.map((b) => normalizeEmployee(Object.assign({}, b, byId.get(b.id) || {}, { name: b.name })));
    },

    save(list) {
      try {
        localStorage.setItem(LS_DEMO, JSON.stringify(list));
      } catch (e) {
        /* ignore */
      }
    },

    // PIN-коды в демо-режиме храним только в этом браузере (без синхронизации)
    pins() {
      try {
        const raw = JSON.parse(localStorage.getItem(LS_DEMO_PINS) || '{}');
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      } catch (e) {
        return {};
      }
    },

    async hasPin(id) {
      const pins = this.pins();
      return typeof pins[id] === 'string' && /^\d{4}$/.test(pins[id]);
    },

    async setPin(id, pin) {
      if (!/^\d{4}$/.test(pin)) throw new Error('PIN должен состоять из 4 цифр');
      const pins = this.pins();
      if (typeof pins[id] === 'string') throw new Error('PIN уже установлен');
      pins[id] = pin;
      try {
        localStorage.setItem(LS_DEMO_PINS, JSON.stringify(pins));
      } catch (e) {
        /* ignore */
      }
      return true;
    },

    async verifyPin(id, pin) {
      const pins = this.pins();
      return typeof pins[id] === 'string' && pins[id] === pin;
    },

    async updateStatus(id, status) {
      const list = this.load();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], { status, updated_at: new Date().toISOString() });
      list[idx] = updated;
      this.save(list);
      if (this.bc) this.bc.postMessage({ type: 'changed' });
      return updated;
    },

    async updateDepartment(id, department, changedBy) {
      const list = this.load();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], {
        department,
        department_changed_by: changedBy,
        department_updated_at: new Date().toISOString(),
      });
      list[idx] = updated;
      this.save(list);
      if (this.bc) this.bc.postMessage({ type: 'changed' });
      return updated;
    },

    // Сброс подразделений, назначенных до cutoffIso (23:00)
    async resetDepartments(ids, cutoffIso) {
      const list = this.load();
      const cutoff = new Date(cutoffIso).getTime();
      const changed = [];
      for (let i = 0; i < list.length; i++) {
        const emp = list[i];
        if (!ids.includes(emp.id) || !emp.department) continue;
        const t = timeValue(emp.department_updated_at);
        if (!isNaN(t) && t > cutoff) continue;
        const updated = Object.assign({}, emp, {
          department: '',
          department_changed_by: null,
          department_updated_at: new Date().toISOString(),
        });
        list[i] = updated;
        changed.push(updated);
      }
      if (changed.length) {
        this.save(list);
        if (this.bc) this.bc.postMessage({ type: 'changed' });
      }
      return changed;
    },

    subscribe(onChange) {
      this.onChange = onChange;
      if ('BroadcastChannel' in window) {
        this.bc = new BroadcastChannel('status-app-demo');
        this.bc.onmessage = () => {
          if (this.onChange) this.onChange(this.load());
        };
      }
      window.addEventListener('storage', (event) => {
        if (event.key === LS_DEMO && this.onChange) this.onChange(this.load());
      });
    },
  };

  // ---------- Хранилище: Supabase ----------

  const supaStore = {
    client: null,

    init() {
      this.client = window.supabase.createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    },

    async load() {
      const { data, error } = await this.client
        .from('employees')
        .select(EMP_COLUMNS)
        .order('id', { ascending: true });
      if (error) throw error;
      return (data || []).map(normalizeEmployee);
    },

    async updateStatus(id, status) {
      const { data, error } = await this.client
        .from('employees')
        .update({ status })
        .eq('id', id)
        .select(EMP_COLUMNS)
        .single();
      if (error) throw error;
      return normalizeEmployee(data);
    },

    // department_updated_at проставляет триггер в базе (серверное время)
    async updateDepartment(id, department, changedBy) {
      const { data, error } = await this.client
        .from('employees')
        .update({ department, department_changed_by: changedBy })
        .eq('id', id)
        .select(EMP_COLUMNS)
        .single();
      if (error) throw error;
      return normalizeEmployee(data);
    },

    // Сбрасываем только те строки, где подразделение всё ещё старое (защита от гонок)
    async resetDepartments(ids, cutoffIso) {
      const { data, error } = await this.client
        .from('employees')
        .update({ department: '', department_changed_by: null })
        .in('id', ids)
        .lte('department_updated_at', cutoffIso)
        .select(EMP_COLUMNS);
      if (error) throw error;
      return (data || []).map(normalizeEmployee);
    },

    // PIN хранится только как хеш в защищённой таблице; доступ — через RPC-функции
    async hasPin(id) {
      const { data, error } = await this.client.rpc('employee_has_pin', { p_employee_id: id });
      if (error) throw error;
      return Boolean(data);
    },

    async setPin(id, pin) {
      const { data, error } = await this.client.rpc('set_employee_pin', { p_employee_id: id, p_pin: pin });
      if (error) throw error;
      return Boolean(data);
    },

    async verifyPin(id, pin) {
      const { data, error } = await this.client.rpc('verify_employee_pin', { p_employee_id: id, p_pin: pin });
      if (error) throw error;
      return Boolean(data);
    },

    subscribe(onRowChange, onStatusChange) {
      this.client
        .channel('employees-realtime')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'employees' }, (payload) => {
          if (payload && payload.new) onRowChange(payload.new);
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') onStatusChange(true);
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') onStatusChange(false);
        });
    },
  };

  const store = state.mode === 'supabase' ? supaStore : demoStore;

  // ---------- Время ----------

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const hhmm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (sameDay) return hhmm;
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + ' ' + hhmm;
  }

  function formatFullTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return 'Обновлено ' + pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() +
      ' в ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function timeValue(iso) {
    if (!iso) return NaN;
    const t = new Date(iso).getTime();
    return isNaN(t) ? NaN : t;
  }

  // Самое последнее наступление 23:00 (по местному времени) не позже now
  function lastResetTime(now) {
    const d = new Date(now.getTime());
    d.setHours(DEPT_RESET_HOUR, 0, 0, 0);
    if (now.getTime() < d.getTime()) d.setDate(d.getDate() - 1);
    return d;
  }

  // Следующее наступление 23:00 строго позже now
  function nextResetTime(now) {
    const d = new Date(now.getTime());
    d.setHours(DEPT_RESET_HOUR, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d;
  }

  // Подразделение считается сброшенным, если оно назначено не позже последних 23:00
  function isDeptExpired(emp, now) {
    if (!emp.department) return false;
    if (deptSaving.has(emp.id)) return false;
    const t = timeValue(emp.department_updated_at);
    if (isNaN(t)) return false;
    return t <= lastResetTime(now || new Date()).getTime();
  }

  // Что реально показываем сотруднику с учётом ежедневного сброса в 23:00.
  // Если подразделение сняли вручную, автор изменения сохраняется; после автосброса в 23:00 — нет.
  function effectiveDepartment(emp, now) {
    if (isDeptExpired(emp, now)) return { code: '', changedBy: null };
    return { code: emp.department || '', changedBy: emp.department_changed_by || null };
  }

  function deptLabel(code) {
    return code && DEPARTMENT[code] ? DEPARTMENT[code].label : DEPT_NONE_LABEL;
  }

  function employeeNameById(id) {
    const emp = state.employees.find((e) => e.id === id);
    return emp ? emp.name : 'Сотрудник';
  }

  // ---------- Отрисовка ----------

  function renderAll() {
    renderMe();
    renderSummary();
    renderList();
    renderSync();
  }

  function renderSync() {
    let kind;
    let text;
    if (state.mode === 'demo') {
      kind = 'demo';
      text = 'Демо-режим';
    } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      kind = 'offline';
      text = 'Нет сети';
    } else if (state.loadError) {
      kind = 'error';
      text = 'Ошибка';
    } else if (state.realtimeConnected === true) {
      kind = 'online';
      text = 'Онлайн';
    } else if (state.realtimeConnected === false) {
      kind = 'polling';
      text = 'Автообновление';
    } else {
      kind = 'connecting';
      text = 'Подключение…';
    }
    el.syncPill.dataset.state = kind;
    el.syncText.textContent = text;
  }

  function renderMe() {
    const me = state.employees.find((e) => e.id === state.meId);
    if (!me) {
      el.meCard.hidden = true;
      return;
    }
    el.meCard.hidden = false;
    el.meName.textContent = me.name;
    el.statusPicker.querySelectorAll('.seg-btn').forEach((btn) => {
      const active = btn.dataset.status === me.status;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.disabled = state.saving;
    });
  }

  function renderSummary() {
    if (!state.employees.length) {
      el.summary.hidden = true;
      return;
    }
    const counts = { working: 0, break: 0, dayoff: 0, unknown: 0 };
    for (const emp of state.employees) {
      counts[emp.status] = (counts[emp.status] || 0) + 1;
    }
    const items = [
      { key: 'working', label: 'Работают' },
      { key: 'break', label: 'На перерыве' },
      { key: 'dayoff', label: 'Выходные' },
    ];
    if (counts.unknown > 0) items.push({ key: 'unknown', label: 'Не отмечены' });

    el.summary.replaceChildren();
    for (const item of items) {
      const active = state.filter === item.key;
      const total = counts[item.key] || 0;

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'stat stat-btn ' + statusClass(item.key);
      chip.dataset.status = item.key;
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      chip.setAttribute(
        'aria-label',
        item.label + ': ' + total + '. ' + (active ? 'Снять фильтр' : 'Показать только этот статус')
      );
      chip.title = active ? 'Снять фильтр' : 'Отфильтровать список';
      chip.addEventListener('click', () => setFilter(item.key));

      const dot = document.createElement('span');
      dot.className = 'stat-dot';
      dot.setAttribute('aria-hidden', 'true');

      const label = document.createElement('span');
      label.className = 'stat-label';
      label.textContent = item.label;

      const count = document.createElement('span');
      count.className = 'stat-count';
      count.textContent = String(total);

      chip.append(dot, label, count);
      el.summary.appendChild(chip);
    }
    el.summary.hidden = false;
  }

  function setFilter(status) {
    if (status !== null && !STATUS[status]) return;
    state.filter = state.filter === status ? null : status;
    renderSummary();
    renderList();
  }

  function buildBadge(status) {
    const badge = document.createElement('span');
    badge.className = 'badge ' + statusClass(status);
    const dot = document.createElement('span');
    dot.className = 'badge-dot';
    dot.setAttribute('aria-hidden', 'true');
    badge.append(dot, document.createTextNode(statusLabel(status)));
    return badge;
  }

  // Плашка подразделения + подпись «изменил <имя>» под ней
  function buildDeptBlock(emp) {
    const dept = effectiveDepartment(emp);
    const wrap = document.createElement('span');
    wrap.className = 'emp-dept';

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'dept-pill' + (dept.code ? '' : ' is-empty');
    pill.dataset.id = String(emp.id);
    pill.dataset.dept = dept.code;
    pill.textContent = deptLabel(dept.code);
    pill.disabled = deptSaving.has(emp.id);
    pill.setAttribute('aria-label', 'Подразделение сотрудника ' + emp.name + ': ' + deptLabel(dept.code) + '. Нажмите, чтобы изменить');
    pill.title = 'Изменить подразделение';
    pill.addEventListener('click', () => openDeptChooser(emp.id));
    wrap.appendChild(pill);

    if (dept.changedBy) {
      const by = document.createElement('span');
      by.className = 'dept-by';
      by.textContent = 'изменил ' + employeeNameById(dept.changedBy);
      wrap.appendChild(by);
    }
    return wrap;
  }

  function showListState(kind, text, details, action) {
    el.employeeList.hidden = true;
    el.listState.hidden = false;
    el.listState.replaceChildren();

    if (kind === 'spinner') {
      const spinner = document.createElement('span');
      spinner.className = 'spinner';
      spinner.setAttribute('aria-hidden', 'true');
      el.listState.appendChild(spinner);
    }

    const message = document.createElement('span');
    message.textContent = text;
    el.listState.appendChild(message);

    if (details) {
      const small = document.createElement('span');
      small.className = 'state-details';
      small.textContent = details;
      el.listState.appendChild(small);
    }

    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary-btn';
      button.textContent = action.label;
      button.addEventListener('click', action.onClick);
      el.listState.appendChild(button);
    }
  }

  function renderList() {
    if (state.loading) {
      showListState('spinner', 'Загружаем список…');
      return;
    }
    if (state.loadError) {
      showListState(
        'error',
        'Не удалось загрузить список сотрудников',
        'Проверьте подключение к интернету, а также настройки Supabase: ключи в config.js и выполненный schema.sql. ' +
          (state.loadError && state.loadError.message ? '(' + state.loadError.message + ')' : ''),
        { label: 'Повторить', onClick: () => loadInitial() }
      );
      return;
    }
    if (!state.employees.length) {
      showListState(
        'empty',
        'Список сотрудников пуст',
        'Выполните schema.sql в Supabase — он создаст таблицу и добавит 30 сотрудников.'
      );
      return;
    }

    const sorted = sortEmployees(state.employees);
    const visible = state.filter
      ? sorted.filter((emp) => emp.status === state.filter)
      : sorted;

    if (!visible.length) {
      showListState(
        'filter-empty',
        'Нет сотрудников со статусом «' + statusLabel(state.filter) + '»',
        null,
        { label: 'Показать всех', onClick: () => setFilter(null) }
      );
      return;
    }

    el.listState.hidden = true;
    el.employeeList.hidden = false;

    const frag = document.createDocumentFragment();
    for (const emp of visible) {
      const isMe = emp.id === state.meId;

      const li = document.createElement('li');
      li.className = 'emp-row' + (isMe ? ' is-me' : '');
      li.dataset.id = String(emp.id);

      const main = document.createElement('span');
      main.className = 'emp-main';

      const name = document.createElement('span');
      name.className = 'emp-name';
      const nameText = document.createElement('span');
      nameText.className = 'emp-name-text';
      nameText.textContent = emp.name;
      name.appendChild(nameText);

      main.append(name, buildDeptBlock(emp));

      const side = document.createElement('span');
      side.className = 'emp-side';
      side.appendChild(buildBadge(emp.status));

      const timeText = emp.status === 'unknown' ? '' : formatTime(emp.updated_at);
      const meta = document.createElement('span');
      meta.className = 'emp-meta';
      if (timeText) {
        const time = document.createElement('span');
        time.className = 'emp-time';
        time.textContent = timeText;
        time.title = formatFullTime(emp.updated_at);
        meta.appendChild(time);
      }
      if (isMe) {
        const tag = document.createElement('span');
        tag.className = 'you-tag';
        tag.textContent = 'вы';
        meta.appendChild(tag);
      }
      if (meta.childNodes.length) side.appendChild(meta);

      li.append(main, side);
      frag.appendChild(li);
    }
    el.employeeList.replaceChildren(frag);
  }

  // ---------- Выбор сотрудника ----------

  function renderChooserList() {
    const query = el.chooserSearch.value.trim().toLowerCase();
    // В окне выбора — только имена, по алфавиту; поиск идёт только по имени
    const items = state.employees
      .filter((emp) => !query || emp.name.toLowerCase().indexOf(query) !== -1)
      .sort(compareNames);

    el.chooserList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'choice-empty';
      empty.textContent = 'Никого не нашли — проверьте имя';
      el.chooserList.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const emp of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice' + (emp.id === state.meId ? ' is-current' : '');
      btn.dataset.id = String(emp.id);

      const name = document.createElement('span');
      name.className = 'choice-name';
      name.textContent = emp.name;

      const status = document.createElement('span');
      status.className = 'choice-status ' + statusClass(emp.status);
      const dot = document.createElement('span');
      dot.className = 'choice-dot';
      dot.setAttribute('aria-hidden', 'true');
      status.append(dot, document.createTextNode(statusLabel(emp.status)));

      btn.append(name, status);
      btn.addEventListener('click', () => chooseMe(emp.id));
      frag.appendChild(btn);
    }
    el.chooserList.replaceChildren(frag);
  }

  function syncBodyModal() {
    const anyOpen = state.chooserOpen || !el.deptChooser.hidden || !el.pinModal.hidden;
    document.body.classList.toggle('modal-open', anyOpen);
  }

  function openChooser(canCancel) {
    if (!state.employees.length) return;
    state.chooserOpen = true;
    state.chooserCanCancel = Boolean(canCancel && state.meId != null);

    el.chooserTitle.textContent = state.chooserCanCancel ? 'Сменить сотрудника' : 'Кто вы?';
    el.chooserSubtitle.textContent = state.chooserCanCancel
      ? 'Выберите своё имя из списка.'
      : 'Выберите своё имя из списка — при первом входе нужно будет придумать PIN из 4 цифр.';
    el.chooserCancel.hidden = !state.chooserCanCancel;
    el.chooserSearch.value = '';
    renderChooserList();

    el.chooser.hidden = false;
    syncBodyModal();

    if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => {
        if (state.chooserOpen) el.chooserSearch.focus();
      }, 30);
    }
  }

  function closeChooser() {
    state.chooserOpen = false;
    el.chooser.hidden = true;
    syncBodyModal();
    if (state.meId != null) {
      try {
        el.changeMe.focus({ preventScroll: true });
      } catch (e) {
        /* ignore */
      }
    }
  }

  // ---------- PIN-код ----------

  function hidePinError() {
    el.pinError.hidden = true;
    el.pinError.textContent = '';
  }

  function showPinError(message) {
    el.pinError.textContent = message;
    el.pinError.hidden = false;
  }

  function focusPinInput() {
    try {
      el.pinInput.focus({ preventScroll: true });
    } catch (e) {
      /* ignore */
    }
  }

  function sanitizePinField(input) {
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    if (input.value !== digits) input.value = digits;
  }

  function setPinBusy(busy) {
    state.pinBusy = busy;
    el.pinInput.disabled = busy;
    el.pinRepeat.disabled = busy;
    el.pinSubmit.disabled = busy;
    el.pinCancel.disabled = busy;
    if (busy) {
      el.pinSubmit.textContent = state.pinMode === 'setup' ? 'Сохраняем…' : 'Проверяем…';
    } else {
      el.pinSubmit.textContent = state.pinMode === 'setup' ? 'Сохранить PIN' : 'Войти';
    }
  }

  function openPinModal(opts) {
    const emp = state.employees.find((e) => e.id === opts.targetId);
    if (!emp) return;
    state.pinTarget = opts.targetId;
    state.pinMode = opts.mode;
    state.pinOnSuccess = opts.onSuccess || null;
    state.pinOnCancel = opts.onCancel || null;
    state.pinBusy = false;

    const setup = opts.mode === 'setup';
    el.pinTitle.textContent = setup ? 'Придумайте PIN' : 'Введите PIN';
    el.pinSubtitle.textContent = setup
      ? emp.name + ' · 4 цифры для входа с другого устройства'
      : emp.name + ' · введите ваш PIN из 4 цифр';
    el.pinInputLabel.textContent = setup ? 'PIN из 4 цифр' : 'PIN-код';
    el.pinRepeatWrap.hidden = !setup;
    el.pinInput.disabled = false;
    el.pinRepeat.disabled = false;
    el.pinSubmit.disabled = false;
    el.pinCancel.disabled = false;
    el.pinSubmit.textContent = setup ? 'Сохранить PIN' : 'Войти';
    el.pinInput.value = '';
    el.pinRepeat.value = '';
    hidePinError();

    el.pinModal.hidden = false;
    syncBodyModal();

    setTimeout(() => {
      if (!el.pinModal.hidden) focusPinInput();
    }, 30);
  }

  function closePinModal() {
    state.pinTarget = null;
    state.pinMode = null;
    state.pinBusy = false;
    state.pinOnSuccess = null;
    state.pinOnCancel = null;
    el.pinModal.hidden = true;
    el.pinInput.value = '';
    el.pinRepeat.value = '';
    el.pinRepeatWrap.hidden = true;
    el.pinInput.disabled = false;
    el.pinRepeat.disabled = false;
    el.pinSubmit.disabled = false;
    el.pinCancel.disabled = false;
    hidePinError();
    syncBodyModal();
  }

  function cancelPinModal() {
    if (state.pinBusy || el.pinModal.hidden) return;
    const onCancel = state.pinOnCancel;
    closePinModal();
    if (onCancel) onCancel();
    else if (state.chooserOpen) {
      setTimeout(() => {
        if (state.chooserOpen && el.pinModal.hidden) el.chooserSearch.focus();
      }, 30);
    }
  }

  function pinErrorMessage(err, mode) {
    const raw = String((err && err.message) || '');
    if (raw.indexOf('уже установлен') !== -1) {
      return 'PIN для этого сотрудника уже установлен. Закройте окно и попробуйте войти ещё раз.';
    }
    if (mode === 'setup') {
      return 'Не удалось сохранить PIN. Проверьте интернет и попробуйте ещё раз.';
    }
    return 'Не удалось проверить PIN. Проверьте интернет и попробуйте ещё раз.';
  }

  async function submitPin() {
    if (state.pinBusy || state.pinTarget == null || !state.pinMode) return;
    const targetId = state.pinTarget;
    const mode = state.pinMode;
    const pin = el.pinInput.value.trim();

    if (!/^\d{4}$/.test(pin)) {
      showPinError('PIN должен состоять из 4 цифр');
      focusPinInput();
      return;
    }

    if (mode === 'setup') {
      const repeat = el.pinRepeat.value.trim();
      if (!/^\d{4}$/.test(repeat)) {
        showPinError('Повторите PIN — тоже 4 цифры');
        try {
          el.pinRepeat.focus({ preventScroll: true });
        } catch (e) {
          /* ignore */
        }
        return;
      }
      if (pin !== repeat) {
        showPinError('PIN не совпал. Попробуйте ещё раз');
        el.pinRepeat.value = '';
        try {
          el.pinRepeat.focus({ preventScroll: true });
        } catch (e) {
          /* ignore */
        }
        return;
      }
    }

    hidePinError();
    setPinBusy(true);

    try {
      if (mode === 'setup') {
        await store.setPin(targetId, pin);
      } else {
        const ok = await store.verifyPin(targetId, pin);
        if (!ok) {
          setPinBusy(false);
          showPinError('Неверный PIN. Попробуйте ещё раз');
          el.pinInput.value = '';
          focusPinInput();
          return;
        }
      }

      const onSuccess = state.pinOnSuccess;
      closePinModal();
      if (onSuccess) onSuccess(targetId);
    } catch (err) {
      console.error('Ошибка PIN:', err);
      showPinError(pinErrorMessage(err, mode));
    } finally {
      if (state.pinTarget === targetId) setPinBusy(false);
    }
  }

  function chooseMe(id) {
    if (checkingChoice) return;
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) return;
    if (state.meId === id) {
      closeChooser();
      return;
    }

    checkingChoice = true;
    store
      .hasPin(id)
      .then((hasPin) => {
        if (!state.chooserOpen || !el.pinModal.hidden) return;
        openPinModal({
          mode: hasPin ? 'login' : 'setup',
          targetId: id,
          onSuccess: (empId) => {
            const e = state.employees.find((x) => x.id === empId);
            const changed = state.meId !== empId;
            state.meId = empId;
            storeMe(empId);
            closeChooser();
            renderAll();
            const prefix = hasPin ? '' : 'PIN сохранён. ';
            if (changed || !hasPin) {
              toast(prefix + (e ? 'Вы выбрали: ' + e.name : 'Вы вошли'), 2600);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
        });
      })
      .catch((err) => {
        console.error('Не удалось проверить PIN:', err);
        toast('Не удалось проверить PIN. Проверьте интернет и попробуйте ещё раз.');
      })
      .finally(() => {
        checkingChoice = false;
      });
  }

  function logoutAndChoose() {
    state.meId = null;
    storeMe(null);
    renderAll();
    openChooser(false);
  }

  // Если сотрудник уже выбран на этом устройстве, но PIN ещё не установлен —
  // после обновления приложения один раз просим придумать PIN.
  async function ensureStoredMePin() {
    if (checkingStoredPin || state.loading || state.loadError) return;
    if (state.meId == null || state.chooserOpen || !el.pinModal.hidden) return;
    const id = state.meId;

    checkingStoredPin = true;
    try {
      const hasPin = await store.hasPin(id);
      if (state.meId !== id || state.chooserOpen || !el.pinModal.hidden) return;
      if (hasPin) return;
      openPinModal({
        mode: 'setup',
        targetId: id,
        onSuccess: () => {
          toast('PIN сохранён', 2200);
        },
        onCancel: () => {
          if (state.meId === id) logoutAndChoose();
        },
      });
    } catch (err) {
      console.warn('Не удалось проверить PIN при запуске:', err);
      if (!pinWarned) {
        pinWarned = true;
        toast('Не удалось проверить PIN. Убедитесь, что migration_pin.sql выполнен в Supabase.', 4200);
      }
    } finally {
      checkingStoredPin = false;
    }
  }

  function maybeOpenChooser() {
    if (state.loading || state.loadError) return;
    if (!state.employees.length) return;
    if (state.meId == null && !state.chooserOpen) openChooser(false);
  }

  function validateMe() {
    if (state.meId == null) return;
    const exists = state.employees.some((e) => e.id === state.meId);
    if (!exists) {
      state.meId = null;
      storeMe(null);
    }
  }

  // ---------- Слияние данных ----------

  // Более новая или равная метка времени; пустая метка считается самой старой
  function newerOrEqual(nextIso, curIso) {
    const a = timeValue(nextIso);
    const b = timeValue(curIso);
    if (isNaN(a)) return isNaN(b);
    if (isNaN(b)) return true;
    return a >= b;
  }

  // Статус и подразделение обновляются независимо: сравниваем их метки времени по отдельности
  function mergeEmployee(cur, next) {
    if (!cur) return next;
    const out = Object.assign({}, cur);
    if (next.name) out.name = next.name;
    if (newerOrEqual(next.updated_at, cur.updated_at)) {
      out.status = next.status;
      out.updated_at = next.updated_at;
    }
    // Пока идёт сохранение подразделения, не затираем оптимистичное значение старыми данными
    if (!deptSaving.has(cur.id) && newerOrEqual(next.department_updated_at, cur.department_updated_at)) {
      out.department = next.department;
      out.department_changed_by = next.department_changed_by;
      out.department_updated_at = next.department_updated_at;
    }
    return out;
  }

  function applyEmployee(row) {
    const emp = normalizeEmployee(row);
    const idx = state.employees.findIndex((e) => e.id === emp.id);
    if (idx === -1) return;
    state.employees[idx] = mergeEmployee(state.employees[idx], emp);
  }

  // ---------- Изменение статуса ----------

  async function setMyStatus(status) {
    if (!PICKABLE.includes(status) || state.saving || state.meId == null) return;
    const idx = state.employees.findIndex((e) => e.id === state.meId);
    if (idx === -1) return;
    const prev = state.employees[idx];
    if (prev.status === status) return;

    state.saving = true;
    state.employees[idx] = Object.assign({}, prev, { status });
    renderMe();
    renderSummary();
    renderList();

    try {
      const saved = await store.updateStatus(prev.id, status);
      applyEmployee(saved);
    } catch (err) {
      console.error('Не удалось сохранить статус:', err);
      const i = state.employees.findIndex((e) => e.id === prev.id);
      // Откатываем, только если более свежие данные не успели прийти (например, через Realtime).
      if (i !== -1 && state.employees[i].status === status && state.employees[i].updated_at === prev.updated_at) {
        state.employees[i] = prev;
      }
      toast('Не удалось сохранить статус. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      state.saving = false;
      renderMe();
      renderSummary();
      renderList();
    }
  }

  // ---------- Подразделение ----------

  function openDeptChooser(empId) {
    if (state.meId == null) {
      openChooser(false);
      return;
    }
    const emp = state.employees.find((e) => e.id === empId);
    if (!emp) return;

    state.deptTarget = empId;
    const current = effectiveDepartment(emp).code;

    el.deptTitle.textContent = 'Подразделение';
    el.deptSubtitle.textContent = emp.name + ' · отметит: ' + employeeNameById(state.meId);
    el.deptOptions.replaceChildren();

    const options = [{ code: '', label: DEPT_NONE_LABEL }].concat(
      DEPT_ORDER.map((code) => ({ code, label: DEPARTMENT[code].label }))
    );
    for (const opt of options) {
      const isCurrent = opt.code === current;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dept-option' + (isCurrent ? ' is-current' : '') + (opt.code ? '' : ' is-none');
      btn.dataset.dept = opt.code;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');

      const label = document.createElement('span');
      label.className = 'dept-option-label';
      label.textContent = opt.label;

      const mark = document.createElement('span');
      mark.className = 'dept-option-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = isCurrent ? '✓' : '';

      btn.append(label, mark);
      btn.addEventListener('click', () => {
        const id = state.deptTarget;
        closeDeptChooser();
        if (id != null) setDepartment(id, opt.code);
      });
      el.deptOptions.appendChild(btn);
    }

    el.deptChooser.hidden = false;
    syncBodyModal();
  }

  function closeDeptChooser() {
    if (el.deptChooser.hidden) return;
    state.deptTarget = null;
    el.deptChooser.hidden = true;
    syncBodyModal();
  }

  async function setDepartment(empId, code) {
    if (code !== '' && !DEPARTMENT[code]) return;
    if (state.meId == null || deptSaving.has(empId)) return;
    const idx = state.employees.findIndex((e) => e.id === empId);
    if (idx === -1) return;
    const prev = state.employees[idx];
    if (effectiveDepartment(prev).code === code) return;

    deptSaving.add(empId);
    // Оптимистично показываем новый выбор; метку времени оставляем старую до ответа сервера
    state.employees[idx] = Object.assign({}, prev, { department: code, department_changed_by: state.meId });
    renderList();

    try {
      const saved = await store.updateDepartment(empId, code, state.meId);
      deptSaving.delete(empId);
      applyEmployee(saved);
    } catch (err) {
      console.error('Не удалось сохранить подразделение:', err);
      deptSaving.delete(empId);
      const i = state.employees.findIndex((e) => e.id === empId);
      const cur = i !== -1 ? state.employees[i] : null;
      // Откатываем, только если за это время никто не успел прислать более свежие данные
      if (
        cur &&
        cur.department === code &&
        cur.department_changed_by === state.meId &&
        cur.department_updated_at === prev.department_updated_at
      ) {
        state.employees[i] = prev;
      }
      toast('Не удалось сохранить подразделение. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      deptSaving.delete(empId);
      renderList();
    }
  }

  // Сброс всех подразделений, назначенных до последних 23:00
  async function resetExpiredDepartments(now) {
    if (state.loading || state.loadError || resettingDepartments) return;
    const at = now || new Date();
    const cutoff = lastResetTime(at);
    const ids = [];
    for (const emp of state.employees) {
      if (emp.department && !deptSaving.has(emp.id) && isDeptExpired(emp, at)) ids.push(emp.id);
    }
    if (!ids.length) return;

    resettingDepartments = true;
    for (const id of ids) {
      deptSaving.add(id);
      const i = state.employees.findIndex((e) => e.id === id);
      if (i !== -1) {
        state.employees[i] = Object.assign({}, state.employees[i], { department: '', department_changed_by: null });
      }
    }
    renderList();

    try {
      const rows = await store.resetDepartments(ids, cutoff.toISOString());
      for (const id of ids) deptSaving.delete(id);
      for (const row of rows) applyEmployee(row);
    } catch (err) {
      console.warn('Не удалось сбросить подразделения:', err);
      for (const id of ids) deptSaving.delete(id);
      // Повторим попытку чуть позже; на экране подразделение и так скрыто как сброшенное
      setTimeout(() => resetExpiredDepartments(new Date()), 15000);
    } finally {
      resettingDepartments = false;
      renderList();
    }
  }

  // Таймер на ближайшие 23:00: сбрасывает подразделения, пока приложение открыто
  function scheduleDepartmentReset() {
    clearTimeout(deptResetTimer);
    const now = new Date();
    const delay = Math.max(1000, nextResetTime(now).getTime() - now.getTime() + 300);
    deptResetTimer = setTimeout(() => {
      resetExpiredDepartments(new Date());
      scheduleDepartmentReset();
    }, delay);
  }

  // ---------- Синхронизация ----------

  function onRealtimeRow(row) {
    if (!row) return;
    applyEmployee(row);
    renderMe();
    renderSummary();
    renderList();
  }

  function startRealtime() {
    if (state.mode !== 'supabase' || realtimeStarted) return;
    realtimeStarted = true;
    supaStore.subscribe(onRealtimeRow, (connected) => {
      state.realtimeConnected = connected;
      renderSync();
      if (connected) refreshFromServer(); // догоняем изменения, пока канал подключался
    });
  }

  function startPolling() {
    if (state.mode !== 'supabase' || pollingStarted) return;
    pollingStarted = true;
    setInterval(refreshFromServer, POLL_MS);
  }

  async function refreshFromServer() {
    if (state.mode !== 'supabase') return;
    if (state.loading || state.loadError || state.refreshing || state.saving) return;
    if (document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      renderSync();
      return;
    }

    state.refreshing = true;
    try {
      const list = await store.load();
      if (!state.saving && !state.loadError) {
        const byId = new Map(state.employees.map((e) => [e.id, e]));
        state.employees = list.map((row) => mergeEmployee(byId.get(row.id), row));
        renderMe();
        renderSummary();
        renderList();
        // Если после 23:00 на сервере остались вчерашние подразделения — сбрасываем
        resetExpiredDepartments(new Date());
      }
    } catch (err) {
      console.warn('Не удалось обновить список:', err);
    } finally {
      state.refreshing = false;
      renderSync();
    }
  }

  async function loadInitial() {
    state.loading = true;
    state.loadError = null;
    renderAll();

    if (state.mode === 'demo') {
      state.employees = demoStore.load();
      state.loading = false;
      state.realtimeConnected = false;
      validateMe();
      renderAll();
      resetExpiredDepartments(new Date());
      maybeOpenChooser();
      ensureStoredMePin();
      return;
    }

    try {
      const list = await store.load();
      state.employees = list;
      state.loading = false;
      state.loadError = null;
      validateMe();
      renderAll();
      resetExpiredDepartments(new Date());
      startRealtime();
      startPolling();
      maybeOpenChooser();
      ensureStoredMePin();
    } catch (err) {
      console.error('Не удалось загрузить сотрудников:', err);
      state.loading = false;
      state.loadError = err;
      renderAll();
    }
  }

  // ---------- Всплывающие сообщения ----------

  function toast(message, ms) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('show');
    }, ms || 3200);
  }

  // ---------- События ----------

  function bindEvents() {
    el.changeMe.addEventListener('click', () => openChooser(true));

    el.statusPicker.addEventListener('click', (event) => {
      const btn = event.target.closest('.seg-btn');
      if (!btn || !el.statusPicker.contains(btn)) return;
      setMyStatus(btn.dataset.status);
    });

    el.chooserSearch.addEventListener('input', renderChooserList);

    el.chooserCancel.addEventListener('click', () => {
      if (state.chooserCanCancel) closeChooser();
    });

    el.chooser.addEventListener('click', (event) => {
      if (event.target === el.chooser && state.chooserCanCancel) closeChooser();
    });

    el.deptCancel.addEventListener('click', closeDeptChooser);

    el.deptChooser.addEventListener('click', (event) => {
      if (event.target === el.deptChooser) closeDeptChooser();
    });

    el.pinInput.addEventListener('input', () => {
      sanitizePinField(el.pinInput);
      hidePinError();
    });

    el.pinRepeat.addEventListener('input', () => {
      sanitizePinField(el.pinRepeat);
      hidePinError();
    });

    el.pinForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitPin();
    });

    el.pinCancel.addEventListener('click', cancelPinModal);

    el.pinModal.addEventListener('click', (event) => {
      if (event.target === el.pinModal) cancelPinModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!el.pinModal.hidden) {
        cancelPinModal();
      } else if (!el.deptChooser.hidden) {
        closeDeptChooser();
      } else if (state.chooserOpen && state.chooserCanCancel) {
        closeChooser();
      }
    });

    window.addEventListener('online', () => {
      renderSync();
      resetExpiredDepartments(new Date());
      refreshFromServer();
    });

    window.addEventListener('offline', renderSync);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        resetExpiredDepartments(new Date());
        refreshFromServer();
      }
    });

    window.addEventListener('focus', () => {
      if (document.visibilityState === 'visible') {
        resetExpiredDepartments(new Date());
        refreshFromServer();
      }
    });
  }

  // ---------- Service Worker (PWA) ----------

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (location.protocol !== 'https:' && !isLocal) return;

    const register = () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((registration) => {
          // Когда приложение снова открывают с домашнего экрана, проверяем обновление.
          // Если вышла новая версия, service worker сам перезагрузит страницу.
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              registration.update().catch(() => {});
            }
          });
        })
        .catch((err) => {
          console.warn('Service worker не зарегистрирован:', err);
        });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }

  // ---------- Запуск ----------

  function init() {
    el.demoBanner.hidden = state.mode !== 'demo';
    if (state.mode === 'supabase') supaStore.init();
    bindEvents();
    renderSync();

    if (state.mode === 'demo') {
      demoStore.subscribe((list) => {
        for (const row of list) applyEmployee(row);
        renderMe();
        renderSummary();
        renderList();
        resetExpiredDepartments(new Date());
      });
    }

    loadInitial();
    scheduleDepartmentReset();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
