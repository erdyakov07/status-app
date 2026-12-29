/* Статусы сотрудников — логика приложения */
(function () {
  'use strict';

  // ---------- Константы и настройки ----------

  const STATUS = {
    working: { label: 'Работаю' },
    break: { label: 'На перерыве' },
    dayoff: { label: 'Выходной' },
    vacation: { label: 'Отпуск / больной' },
  };
  const PICKABLE = ['working', 'break', 'dayoff', 'vacation'];
  // Порядок статусов в списке: работают → перерыв → выходной → отпуск / больной
  const STATUS_ORDER = { working: 0, break: 1, dayoff: 2, vacation: 3 };
  const SUMMARY_ITEMS = [
    { key: 'working', label: 'Работают' },
    { key: 'break', label: 'На перерыве' },
    { key: 'dayoff', label: 'Выходные' },
    { key: 'vacation', label: 'Отпуск / больные' },
  ];
  const ROLE = {
    specialist: { label: 'Специалист' },
    admin: { label: 'Администратор' },
  };
  const ROLE_ORDER = ['specialist', 'admin'];

  // Подразделения: код (хранится в базе) -> подпись на экране
  const DEPARTMENT = {
    rm: { label: 'РМ' },
    em: { label: 'ЕМ' },
    picking: { label: 'Пикинг' },
    receiving: { label: 'Приемка' },
  };
  const DEPT_ORDER = ['rm', 'em', 'picking', 'receiving'];
  const DEPT_NONE_LABEL = 'Не назначено';
  const OWNER_ACTOR_ID = 0; // department_changed_by = 0 значит «изменил разработчик»
  const RESET_HOUR = 23; // ежедневный сброс в 23:00 по местному времени
  const EMPLOYEE_COUNT = 30;
  const POLL_MS = 15000;

  const LS_ME = 'statusApp.employeeId';
  const LS_SESSION = 'statusApp.employeeSession';
  const LS_OWNER = 'statusApp.ownerToken';
  const LS_WAREHOUSE = 'statusApp.warehouseToken';
  const LS_DEMO = 'statusApp.demoData';
  const LS_DEMO_PINS = 'statusApp.demoPins';
  const LS_DEMO_SESSIONS = 'statusApp.demoSessions';
  const LS_DEMO_OWNER = 'statusApp.demoOwner';

  // Пароль разработчика в демо-режиме (в рабочем режиме он задаётся в schema.sql)
  const DEMO_OWNER_PASSWORD = 'demo12345';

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
    ownerEntry: document.getElementById('ownerEntry'),
    ownerModeLabel: document.getElementById('ownerModeLabel'),
    devMenuBtn: document.getElementById('devMenuBtn'),
    meCard: document.getElementById('meCard'),
    meName: document.getElementById('meName'),
    meRole: document.getElementById('meRole'),
    changeMe: document.getElementById('changeMe'),
    statusPicker: document.getElementById('statusPicker'),
    summary: document.getElementById('summary'),
    listState: document.getElementById('listState'),
    employeeList: document.getElementById('employeeList'),
    gate: document.getElementById('gate'),
    gateForm: document.getElementById('gateForm'),
    gateInput: document.getElementById('gateInput'),
    gateError: document.getElementById('gateError'),
    gateSubmit: document.getElementById('gateSubmit'),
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
    ownerLoginModal: document.getElementById('ownerLoginModal'),
    ownerLoginTitle: document.getElementById('ownerLoginTitle'),
    ownerLoginSubtitle: document.getElementById('ownerLoginSubtitle'),
    ownerLoginForm: document.getElementById('ownerLoginForm'),
    ownerPasswordField: document.getElementById('ownerPasswordField'),
    ownerPasswordInput: document.getElementById('ownerPasswordInput'),
    ownerLoginError: document.getElementById('ownerLoginError'),
    ownerLoginSubmit: document.getElementById('ownerLoginSubmit'),
    ownerLogoutBtn: document.getElementById('ownerLogoutBtn'),
    ownerLoginCancel: document.getElementById('ownerLoginCancel'),
    devMenuModal: document.getElementById('devMenuModal'),
    devResetDevicesBtn: document.getElementById('devResetDevicesBtn'),
    devLogoutBtn: document.getElementById('devLogoutBtn'),
    devMenuCloseBtn: document.getElementById('devMenuCloseBtn'),
    devResetConfirmModal: document.getElementById('devResetConfirmModal'),
    devResetText: document.getElementById('devResetText'),
    devResetConfirmYes: document.getElementById('devResetConfirmYes'),
    devResetConfirmNo: document.getElementById('devResetConfirmNo'),
    ownerMenu: document.getElementById('ownerMenu'),
    ownerMenuTitle: document.getElementById('ownerMenuTitle'),
    ownerMenuSubtitle: document.getElementById('ownerMenuSubtitle'),
    ownerRenameBtn: document.getElementById('ownerRenameBtn'),
    ownerRoleBtn: document.getElementById('ownerRoleBtn'),
    ownerResetPinBtn: document.getElementById('ownerResetPinBtn'),
    ownerMenuCancel: document.getElementById('ownerMenuCancel'),
    ownerRenameModal: document.getElementById('ownerRenameModal'),
    ownerRenameTitle: document.getElementById('ownerRenameTitle'),
    ownerRenameSubtitle: document.getElementById('ownerRenameSubtitle'),
    ownerRenameForm: document.getElementById('ownerRenameForm'),
    ownerNameInput: document.getElementById('ownerNameInput'),
    ownerRenameError: document.getElementById('ownerRenameError'),
    ownerRenameSubmit: document.getElementById('ownerRenameSubmit'),
    ownerRenameCancel: document.getElementById('ownerRenameCancel'),
    ownerRoleModal: document.getElementById('ownerRoleModal'),
    ownerRoleTitle: document.getElementById('ownerRoleTitle'),
    ownerRoleSubtitle: document.getElementById('ownerRoleSubtitle'),
    ownerRoleOptions: document.getElementById('ownerRoleOptions'),
    ownerRoleCancel: document.getElementById('ownerRoleCancel'),
    ownerConfirmModal: document.getElementById('ownerConfirmModal'),
    ownerConfirmTitle: document.getElementById('ownerConfirmTitle'),
    ownerConfirmText: document.getElementById('ownerConfirmText'),
    ownerConfirmYes: document.getElementById('ownerConfirmYes'),
    ownerConfirmNo: document.getElementById('ownerConfirmNo'),
    toast: document.getElementById('toast'),
  };

  // ---------- localStorage ----------

  function lsGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function lsSet(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
      /* localStorage может быть недоступен — не страшно */
    }
  }

  function readStoredMe() {
    const raw = lsGet(LS_ME);
    const id = raw ? Number(raw) : NaN;
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function storeMe(id) {
    lsSet(LS_ME, id == null ? null : String(id));
  }

  function readStoredSession() {
    try {
      const raw = JSON.parse(lsGet(LS_SESSION) || 'null');
      const employeeId = raw ? Number(raw.employeeId) : NaN;
      const token = raw && typeof raw.token === 'string' ? raw.token : '';
      if (Number.isInteger(employeeId) && employeeId > 0 && token) return { employeeId, token };
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  function writeStoredSession(session) {
    if (!session || !session.token) lsSet(LS_SESSION, null);
    else lsSet(LS_SESSION, JSON.stringify({ employeeId: session.employeeId, token: session.token }));
  }

  function readStoredOwner() {
    const token = lsGet(LS_OWNER);
    return typeof token === 'string' && token ? token : null;
  }

  function writeStoredOwner(token) {
    lsSet(LS_OWNER, token || null);
  }

  function readStoredWarehouse() {
    const token = lsGet(LS_WAREHOUSE);
    return typeof token === 'string' && token ? token : null;
  }

  function writeStoredWarehouse(token) {
    lsSet(LS_WAREHOUSE, token || null);
  }

  function randomToken(prefix) {
    const bytes = new Uint8Array(24);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let hex = '';
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return prefix + '-' + hex;
  }

  // ---------- Состояние ----------

  const initialSession = readStoredSession();
  const initialOwnerToken = readStoredOwner();
  const initialWarehouseToken = readStoredWarehouse();

  const state = {
    mode: useSupabase ? 'supabase' : 'demo',
    employees: [],
    // Токен доступа к складу (только в рабочем режиме Supabase; в демо-режиме не нужен)
    warehouseToken: useSupabase ? initialWarehouseToken : null,
    // true, пока идёт проверка кода склада
    gateBusy: false,
    meId: readStoredMe(),
    // Сессия выбранного сотрудника: { employeeId, token } или null
    session: initialSession,
    // Режим разработчика на этом устройстве (не привязан к выбранному сотруднику)
    owner: Boolean(initialOwnerToken),
    ownerToken: initialOwnerToken,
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
    ownerTarget: null, // id сотрудника, с которым работает разработчик
    ownerBusy: false, // идёт запрос из окна разработчика
    devResetBusy: false, // идёт сброс памяти устройств из меню разработчика
  };

  let realtimeStarted = false;
  let pollingStarted = false;
  let toastTimer = null;
  let resetTimer = null;
  let resettingDaily = false;
  let checkingChoice = false;
  let ownerCheckPromise = null;
  let refreshQueued = false;
  // id сотрудников, для которых изменение подразделения ещё сохраняется (оптимистичное обновление)
  const deptSaving = new Set();

  // Токен выбранного сотрудника (только если сессия принадлежит ему)
  function employeeToken() {
    const s = state.session;
    return s && s.employeeId === state.meId && s.token ? s.token : null;
  }

  function setEmployeeSession(empId, token) {
    state.session = { employeeId: empId, token };
    writeStoredSession(state.session);
  }

  function clearEmployeeSession() {
    state.session = null;
    writeStoredSession(null);
  }

  // ---------- Нормализация и статусы ----------

  function normalizeChangedBy(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

  function normalizeEmployee(row) {
    const id = Number(row && row.id);
    const status = row && STATUS[row.status] ? row.status : 'dayoff';
    const role = row && ROLE[row.role] ? row.role : 'specialist';
    const department = row && DEPARTMENT[row.department] ? row.department : '';
    return {
      id,
      name: String((row && row.name) || 'Сотрудник'),
      status,
      role,
      updated_at: row && row.updated_at ? row.updated_at : null,
      department,
      department_changed_by: normalizeChangedBy(row && row.department_changed_by),
      department_updated_at: row && row.department_updated_at ? row.department_updated_at : null,
    };
  }

  function statusClass(status) {
    return 'st-' + (STATUS[status] ? status : 'dayoff');
  }

  function statusLabel(status) {
    return (STATUS[status] || STATUS.dayoff).label;
  }

  function statusRank(status) {
    return Object.prototype.hasOwnProperty.call(STATUS_ORDER, status) ? STATUS_ORDER[status] : STATUS_ORDER.vacation;
  }

  function roleLabel(role) {
    return (ROLE[role] || ROLE.specialist).label;
  }

  // Сравнение имён по алфавиту; числа внутри имён идут по порядку (№2 раньше №10)
  function compareNames(a, b) {
    return a.name.localeCompare(b.name, 'ru', { numeric: true });
  }

  // Сортировка для основного списка: по статусу, внутри группы — по имени
  function sortEmployees(list) {
    return list.slice().sort((a, b) => statusRank(a.status) - statusRank(b.status) || compareNames(a, b));
  }

  function errorText(err) {
    if (!err) return '';
    if (typeof err === 'string') return err;
    return String(err.message || err.details || err.hint || '');
  }

  function isOwnerSessionError(err) {
    return /Сессия разработчика/i.test(errorText(err));
  }

  function isEmployeeSessionError(err) {
    return /Сессия устарела/i.test(errorText(err));
  }

  function isWarehouseSessionError(err) {
    return /Доступ к складу/i.test(errorText(err));
  }

  // Есть ли сейчас доступ к данным склада (в демо-режиме код не нужен)
  function hasWarehouseAccess() {
    return state.mode === 'demo' || Boolean(state.warehouseToken);
  }

  // ---------- Хранилище: демо-режим (localStorage) ----------

  const demoStore = {
    bc: null,
    onChange: null,

    defaultList() {
      return Array.from({ length: EMPLOYEE_COUNT }, (_, i) => ({
        id: i + 1,
        name: 'Сотрудник №' + (i + 1),
        status: 'dayoff',
        role: 'specialist',
        updated_at: null,
        department: '',
        department_changed_by: null,
        department_updated_at: null,
      }));
    },

    load() {
      let saved = null;
      try {
        saved = JSON.parse(lsGet(LS_DEMO) || 'null');
      } catch (e) {
        saved = null;
      }
      const base = this.defaultList();
      if (!Array.isArray(saved)) return base;
      const byId = new Map(saved.map((e) => [Number(e && e.id), e]));
      return base.map((b) => normalizeEmployee(Object.assign({}, b, byId.get(b.id) || {})));
    },

    notify() {
      if (this.bc) this.bc.postMessage({ type: 'changed' });
    },

    save(list) {
      lsSet(LS_DEMO, JSON.stringify(list));
      this.notify();
    },

    // PIN-коды в демо-режиме храним только в этом браузере (без синхронизации)
    pins() {
      try {
        const raw = JSON.parse(lsGet(LS_DEMO_PINS) || '{}');
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      } catch (e) {
        return {};
      }
    },

    savePins(pins) {
      lsSet(LS_DEMO_PINS, JSON.stringify(pins));
    },

    sessions() {
      try {
        const raw = JSON.parse(lsGet(LS_DEMO_SESSIONS) || '{}');
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      } catch (e) {
        return {};
      }
    },

    saveSessions(sessions) {
      if (!sessions || !Object.keys(sessions).length) {
        lsSet(LS_DEMO_SESSIONS, null);
        return;
      }
      lsSet(LS_DEMO_SESSIONS, JSON.stringify(sessions));
    },

    newSession(employeeId) {
      const sessions = this.sessions();
      const now = Date.now();
      for (const token of Object.keys(sessions)) {
        if (timeValue(sessions[token] && sessions[token].expiresAt) <= now) delete sessions[token];
      }
      const token = randomToken('emp');
      sessions[token] = {
        employeeId,
        expiresAt: new Date(now + 180 * 24 * 60 * 60 * 1000).toISOString(),
      };
      this.saveSessions(sessions);
      return token;
    },

    sessionEmployee(token) {
      if (!token) return null;
      const sessions = this.sessions();
      const s = sessions[token];
      if (!s || timeValue(s.expiresAt) <= Date.now()) return null;
      const id = Number(s.employeeId);
      return Number.isInteger(id) && id > 0 ? id : null;
    },

    // Разработчик в демо-режиме
    ownerSession() {
      try {
        const raw = JSON.parse(lsGet(LS_DEMO_OWNER) || 'null');
        return raw && typeof raw === 'object' ? raw : null;
      } catch (e) {
        return null;
      }
    },

    isOwnerToken(token) {
      if (!token) return false;
      const o = this.ownerSession();
      return Boolean(o && o.token === token && timeValue(o.expiresAt) > Date.now());
    },

    requireOwner(token) {
      if (!this.isOwnerToken(token)) {
        throw new Error('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      }
    },

    async hasPin(id) {
      const pins = this.pins();
      return typeof pins[id] === 'string' && /^\d{4}$/.test(pins[id]);
    },

    async createPin(id, pin) {
      if (!/^\d{4}$/.test(pin)) throw new Error('PIN должен состоять из 4 цифр');
      const list = this.load();
      if (!list.some((e) => e.id === id)) throw new Error('Сотрудник не найден');
      const pins = this.pins();
      if (typeof pins[id] === 'string') throw new Error('PIN уже установлен');
      pins[id] = pin;
      this.savePins(pins);
      return this.newSession(id);
    },

    async loginPin(id, pin) {
      if (!/^\d{4}$/.test(pin)) return null;
      const pins = this.pins();
      if (pins[id] !== pin) return null;
      return this.newSession(id);
    },

    async ownerLogin(password) {
      if (password !== DEMO_OWNER_PASSWORD) throw new Error('Неверный пароль разработчика');
      const token = randomToken('owner');
      lsSet(
        LS_DEMO_OWNER,
        JSON.stringify({ token, expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() })
      );
      return token;
    },

    async ownerLogout(token) {
      const o = this.ownerSession();
      if (o && (!token || o.token === token)) lsSet(LS_DEMO_OWNER, null);
    },

    // Сброс памяти устройств в демо-режиме: забываем входы сотрудников и разработчика.
    // PIN-коды, имена, роли, статусы и подразделения остаются.
    async resetDevices(ownerToken) {
      this.requireOwner(ownerToken);
      this.saveSessions({});
      lsSet(LS_DEMO_OWNER, null);
    },

    async ownerValid(token) {
      return this.isOwnerToken(token);
    },

    async setMyStatus(token, status) {
      if (!PICKABLE.includes(status)) throw new Error('Неизвестный статус');
      const id = this.sessionEmployee(token);
      if (id == null) throw new Error('Сессия устарела. Войдите заново.');
      const list = this.load();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], { status, updated_at: new Date().toISOString() });
      list[idx] = updated;
      this.save(list);
      return updated;
    },

    async setEmployeeDepartment(token, targetId, department) {
      if (department !== '' && !DEPARTMENT[department]) throw new Error('Неизвестное подразделение');
      const list = this.load();
      let actorId;
      if (this.isOwnerToken(token)) {
        actorId = OWNER_ACTOR_ID;
      } else {
        const empId = this.sessionEmployee(token);
        if (empId == null) throw new Error('Сессия устарела. Войдите заново.');
        const actor = list.find((e) => e.id === empId);
        if (!actor || actor.role !== 'admin') throw new Error('Недостаточно прав');
        actorId = empId;
      }
      const idx = list.findIndex((e) => e.id === targetId);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], {
        department,
        department_changed_by: actorId,
        department_updated_at: new Date().toISOString(),
      });
      list[idx] = updated;
      this.save(list);
      return updated;
    },

    // Ежедневный сброс: статусы «Работаю»/«На перерыве» и подразделения,
    // изменённые не позже cutoffIso (23:00 по местному времени).
    async resetDaily(token, cutoffIso) {
      const isOwner = this.isOwnerToken(token);
      const empId = isOwner ? null : this.sessionEmployee(token);
      if (!isOwner && empId == null) throw new Error('Сессия устарела. Войдите заново.');
      const t = timeValue(cutoffIso);
      if (isNaN(t)) return [];
      const nowMs = Date.now();
      const cutoff = Math.min(t, nowMs);
      const stamp = new Date(nowMs).toISOString();
      const list = this.load();
      const changed = [];
      for (let i = 0; i < list.length; i++) {
        const emp = list[i];
        let next = emp;
        let touched = false;
        if (emp.status === 'working' || emp.status === 'break') {
          const st = timeValue(emp.updated_at);
          if (isNaN(st) || st <= cutoff) {
            next = Object.assign({}, next, { status: 'dayoff', updated_at: stamp });
            touched = true;
          }
        }
        if (emp.department) {
          const dt = timeValue(emp.department_updated_at);
          if (isNaN(dt) || dt <= cutoff) {
            next = Object.assign({}, next, {
              department: '',
              department_changed_by: null,
              department_updated_at: stamp,
            });
            touched = true;
          }
        }
        if (touched) {
          list[i] = next;
          changed.push(next);
        }
      }
      if (changed.length) this.save(list);
      return changed;
    },

    async renameEmployee(ownerToken, id, name) {
      this.requireOwner(ownerToken);
      const vName = String(name || '').trim();
      if (!vName) throw new Error('Введите имя сотрудника');
      if (vName.length > 100) throw new Error('Слишком длинное имя');
      const list = this.load();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], { name: vName });
      list[idx] = updated;
      this.save(list);
      return updated;
    },

    async setRole(ownerToken, id, role) {
      this.requireOwner(ownerToken);
      if (!ROLE[role]) throw new Error('Неизвестная роль');
      const list = this.load();
      const idx = list.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Сотрудник не найден');
      const updated = Object.assign({}, list[idx], { role });
      list[idx] = updated;
      this.save(list);
      return updated;
    },

    async resetPin(ownerToken, id) {
      this.requireOwner(ownerToken);
      const list = this.load();
      if (!list.some((e) => e.id === id)) throw new Error('Сотрудник не найден');
      const pins = this.pins();
      if (Object.prototype.hasOwnProperty.call(pins, id)) {
        delete pins[id];
        this.savePins(pins);
      }
      const sessions = this.sessions();
      let sessionsChanged = false;
      for (const token of Object.keys(sessions)) {
        if (Number(sessions[token] && sessions[token].employeeId) === id) {
          delete sessions[token];
          sessionsChanged = true;
        }
      }
      if (sessionsChanged) this.saveSessions(sessions);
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

    // Все функции, кроме входа по коду склада, требуют действующий токен склада.
    // Если сервер сообщил, что доступ к складу истёк, сразу открываем окно кода.
    async rpc(name, params) {
      if (!state.warehouseToken) {
        handleWarehouseSessionExpired();
        throw new Error('Доступ к складу истёк. Введите код склада заново.');
      }
      const { data, error } = await this.client.rpc(name, params);
      if (error) {
        if (isWarehouseSessionError(error)) handleWarehouseSessionExpired();
        throw error;
      }
      return data;
    },

    async warehouseLogin(code) {
      const { data, error } = await this.client.rpc('warehouse_login', { p_code: code });
      if (error) throw error;
      return data;
    },

    // Список сотрудников отдаёт только защищённая функция после проверки токена склада
    async load(warehouseToken) {
      const data = await this.rpc('list_employees', { p_warehouse_token: warehouseToken });
      return (Array.isArray(data) ? data : []).map(normalizeEmployee);
    },

    async hasPin(id) {
      return Boolean(await this.rpc('employee_has_pin', {
        p_warehouse_token: state.warehouseToken,
        p_employee_id: id,
      }));
    },

    async createPin(id, pin) {
      return this.rpc('create_employee_pin', {
        p_warehouse_token: state.warehouseToken,
        p_employee_id: id,
        p_pin: pin,
      });
    },

    async loginPin(id, pin) {
      return this.rpc('login_employee', {
        p_warehouse_token: state.warehouseToken,
        p_employee_id: id,
        p_pin: pin,
      });
    },

    async sessionEmployee(token) {
      const id = await this.rpc('employee_session_employee', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
      });
      return id == null ? null : Number(id);
    },

    async ownerLogin(password) {
      return this.rpc('owner_login', {
        p_warehouse_token: state.warehouseToken,
        p_password: password,
      });
    },

    async ownerLogout(token) {
      await this.rpc('owner_logout', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
      });
    },

    async ownerValid(token) {
      return Boolean(await this.rpc('owner_session_valid', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
      }));
    },

    async resetDevices(ownerToken) {
      return this.rpc('owner_reset_devices', {
        p_warehouse_token: state.warehouseToken,
        p_owner_token: ownerToken,
      });
    },

    // Статус меняется только через защищённую функцию: она проверяет токен устройства
    async setMyStatus(token, status) {
      const data = await this.rpc('set_my_status', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
        p_status: status,
      });
      return normalizeEmployee(data);
    },

    // Подразделение: администратор (по токену сотрудника) или разработчик (по токену разработчика)
    async setEmployeeDepartment(token, targetId, department) {
      const data = await this.rpc('set_employee_department', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
        p_target_id: targetId,
        p_department: department,
      });
      return normalizeEmployee(data);
    },

    async resetDaily(token, cutoffIso) {
      const data = await this.rpc('reset_daily', {
        p_warehouse_token: state.warehouseToken,
        p_token: token,
        p_cutoff: cutoffIso,
      });
      return Array.isArray(data) ? data.map(normalizeEmployee) : [];
    },

    async renameEmployee(ownerToken, id, name) {
      const data = await this.rpc('owner_rename_employee', {
        p_warehouse_token: state.warehouseToken,
        p_owner_token: ownerToken,
        p_employee_id: id,
        p_name: name,
      });
      return normalizeEmployee(data);
    },

    async setRole(ownerToken, id, role) {
      const data = await this.rpc('owner_set_role', {
        p_warehouse_token: state.warehouseToken,
        p_owner_token: ownerToken,
        p_employee_id: id,
        p_role: role,
      });
      return normalizeEmployee(data);
    },

    async resetPin(ownerToken, id) {
      await this.rpc('owner_reset_pin', {
        p_warehouse_token: state.warehouseToken,
        p_owner_token: ownerToken,
        p_employee_id: id,
      });
    },

    // Realtime Broadcast из базы шлёт только сигнал «данные изменились», без самих данных.
    // Получив сигнал, приложение заново запрашивает список через защищённую функцию.
    subscribe(onSignal, onStatusChange) {
      this.client
        .channel('status-app-sync')
        .on('broadcast', { event: 'employees_changed' }, () => onSignal())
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
    d.setHours(RESET_HOUR, 0, 0, 0);
    if (now.getTime() < d.getTime()) d.setDate(d.getDate() - 1);
    return d;
  }

  // Следующее наступление 23:00 строго позже now
  function nextResetTime(now) {
    const d = new Date(now.getTime());
    d.setHours(RESET_HOUR, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d;
  }

  // Подразделение считается сброшенным, если оно назначено не позже последних 23:00
  function isDeptExpired(emp, now) {
    if (!emp.department) return false;
    if (deptSaving.has(emp.id)) return false;
    const t = timeValue(emp.department_updated_at);
    if (isNaN(t)) return true;
    return t <= lastResetTime(now || new Date()).getTime();
  }

  // Что реально показываем сотруднику с учётом ежедневного сброса в 23:00.
  // Если подразделение сняли вручную, автор изменения сохраняется; после автосброса в 23:00 — нет.
  function effectiveDepartment(emp, now) {
    if (isDeptExpired(emp, now)) return { code: '', changedBy: null };
    return { code: emp.department || '', changedBy: emp.department_changed_by == null ? null : emp.department_changed_by };
  }

  function deptLabel(code) {
    return code && DEPARTMENT[code] ? DEPARTMENT[code].label : DEPT_NONE_LABEL;
  }

  function employeeNameById(id) {
    const emp = state.employees.find((e) => e.id === id);
    return emp ? emp.name : 'Сотрудник';
  }

  // Подпись автора изменения подразделения: id 0 — разработчик
  function actorName(id) {
    if (id === OWNER_ACTOR_ID) return 'разработчик';
    return employeeNameById(id);
  }

  function safeFocus(node, select) {
    if (!node) return;
    try {
      node.focus({ preventScroll: true });
      if (select && typeof node.select === 'function') node.select();
    } catch (e) {
      /* ignore */
    }
  }

  // ---------- Отрисовка ----------

  function renderAll() {
    renderOwnerIndicator();
    renderMe();
    renderSummary();
    renderList();
    renderSync();
  }

  function renderOwnerIndicator() {
    const on = Boolean(state.owner);
    el.ownerModeLabel.hidden = !on;
    // Кнопка меню видна только после входа в режим разработчика
    el.devMenuBtn.hidden = !on;
    el.devMenuBtn.disabled = Boolean(state.devResetBusy);
    el.ownerEntry.classList.toggle('is-owner', on);
    el.ownerEntry.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.ownerEntry.setAttribute('aria-label', on ? 'Режим разработчика включён. Нажмите, чтобы открыть меню' : 'Вход разработчика');
    el.ownerEntry.title = on ? 'Режим разработчика — открыть меню' : 'Вход разработчика';
  }

  function renderSync() {
    let kind;
    let text;
    if (state.mode === 'demo') {
      kind = 'demo';
      text = 'Демо-режим';
    } else if (!state.warehouseToken) {
      kind = 'locked';
      text = 'Закрыт';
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
    el.meRole.textContent = roleLabel(me.role);
    el.meRole.classList.toggle('is-admin', me.role === 'admin');
    el.meRole.hidden = false;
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
    const counts = { working: 0, break: 0, dayoff: 0, vacation: 0 };
    for (const emp of state.employees) {
      counts[emp.status] = (counts[emp.status] || 0) + 1;
    }

    el.summary.replaceChildren();
    for (const item of SUMMARY_ITEMS) {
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
    pill.setAttribute(
      'aria-label',
      'Подразделение сотрудника ' + emp.name + ': ' + deptLabel(dept.code) + '. Нажмите, чтобы изменить'
    );
    pill.title = 'Изменить подразделение';
    pill.addEventListener('click', () => openDeptChooser(emp.id));
    wrap.appendChild(pill);

    if (dept.changedBy != null) {
      const by = document.createElement('span');
      by.className = 'dept-by';
      by.textContent = 'изменил ' + actorName(dept.changedBy);
      wrap.appendChild(by);
    }
    return wrap;
  }

  function showListState(kind, text, details, action) {
    el.employeeList.hidden = true;
    // Убираем старые строки из DOM, чтобы без доступа к складу имена не оставались на странице
    el.employeeList.replaceChildren();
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
    if (state.mode === 'supabase' && !state.warehouseToken) {
      showListState(
        'empty',
        'Нужен код склада',
        'Введите код склада, чтобы открыть список сотрудников.'
      );
      return;
    }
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

      const idBox = document.createElement('span');
      idBox.className = 'emp-id';

      // Имя — кнопка: в режиме разработчика открывает меню действий, у остальных — «Недостаточно прав»
      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'emp-name';
      name.title = state.owner ? 'Действия разработчика' : 'Нажмите, чтобы изменить данные';
      name.setAttribute('aria-label', 'Сотрудник: ' + emp.name + '. Нажмите для действий');
      name.addEventListener('click', () => handleNameClick(emp.id));
      const nameText = document.createElement('span');
      nameText.className = 'emp-name-text';
      nameText.textContent = emp.name;
      name.appendChild(nameText);

      const role = document.createElement('span');
      role.className = 'emp-role' + (emp.role === 'admin' ? ' is-admin' : '');
      role.textContent = roleLabel(emp.role);

      idBox.append(name, role);
      main.append(idBox, buildDeptBlock(emp));

      const side = document.createElement('span');
      side.className = 'emp-side';
      side.appendChild(buildBadge(emp.status));

      const timeText = formatTime(emp.updated_at);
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

  // ---------- Модальные окна ----------

  function anyModalOpen() {
    return (
      !el.gate.hidden ||
      state.chooserOpen ||
      !el.deptChooser.hidden ||
      !el.pinModal.hidden ||
      !el.ownerLoginModal.hidden ||
      !el.devMenuModal.hidden ||
      !el.devResetConfirmModal.hidden ||
      !el.ownerMenu.hidden ||
      !el.ownerRenameModal.hidden ||
      !el.ownerRoleModal.hidden ||
      !el.ownerConfirmModal.hidden
    );
  }

  function syncBodyModal() {
    document.body.classList.toggle('modal-open', anyModalOpen());
  }

  // ---------- Код склада ----------

  function hideGateError() {
    el.gateError.hidden = true;
    el.gateError.textContent = '';
  }

  function showGateError(message) {
    el.gateError.textContent = message;
    el.gateError.hidden = false;
  }

  function setGateBusy(busy) {
    state.gateBusy = busy;
    el.gateInput.disabled = busy;
    el.gateSubmit.disabled = busy;
    el.gateSubmit.textContent = busy ? 'Проверяем…' : 'Открыть';
  }

  function openGate() {
    if (!el.gate.hidden) return;
    hideGateError();
    el.gateInput.value = '';
    setGateBusy(false);
    el.gate.hidden = false;
    syncBodyModal();
    setTimeout(() => {
      if (!el.gate.hidden && !state.gateBusy) safeFocus(el.gateInput);
    }, 30);
  }

  // Закрываем все окна, кроме окна кода склада: после ввода кода приложение
  // начнёт запуск заново — с выбора сотрудника или с сохранённого входа.
  function resetUiForGate() {
    state.chooserOpen = false;
    state.chooserCanCancel = false;
    state.deptTarget = null;
    state.pinTarget = null;
    state.pinMode = null;
    state.pinBusy = false;
    state.pinOnSuccess = null;
    state.pinOnCancel = null;
    state.ownerTarget = null;
    state.ownerBusy = false;
    checkingChoice = false;

    el.chooser.hidden = true;
    el.deptChooser.hidden = true;
    el.pinModal.hidden = true;
    el.pinInput.value = '';
    el.pinRepeat.value = '';
    el.pinRepeatWrap.hidden = true;
    el.ownerLoginModal.hidden = true;
    el.ownerMenu.hidden = true;
    el.ownerRenameModal.hidden = true;
    el.ownerRoleModal.hidden = true;
    el.ownerConfirmModal.hidden = true;
    el.devMenuModal.hidden = true;
    el.devResetConfirmModal.hidden = true;
    el.ownerPasswordInput.value = '';
    setDevResetBusy(false);
    syncBodyModal();
  }

  // Доступ к складу истёк или токен недействителен (например, после повторного
  // выполнения schema.sql или сброса памяти устройств): забываем список и
  // режим разработчика, затем просим снова ввести код склада.
  function handleWarehouseSessionExpired() {
    if (state.mode !== 'supabase') return;
    let changed = false;
    if (state.owner || state.ownerToken) {
      state.owner = false;
      state.ownerToken = null;
      state.ownerBusy = false;
      state.ownerTarget = null;
      writeStoredOwner(null);
      changed = true;
    }
    if (state.warehouseToken) {
      state.warehouseToken = null;
      writeStoredWarehouse(null);
      state.employees = [];
      state.filter = null;
      state.loading = false;
      state.loadError = null;
      state.refreshing = false;
      refreshQueued = false;
      resetUiForGate();
      changed = true;
      toast('Доступ к складу истёк. Введите код склада заново.', 3600);
    }
    if (changed) renderAll();
    openGate();
  }

  async function submitGate() {
    if (state.mode !== 'supabase' || state.gateBusy) return;
    const code = el.gateInput.value.trim();
    if (!code) {
      showGateError('Введите код склада');
      safeFocus(el.gateInput);
      return;
    }

    hideGateError();
    setGateBusy(true);

    let token;
    try {
      token = await store.warehouseLogin(code);
    } catch (err) {
      console.error('Не удалось войти по коду склада:', err);
      const raw = errorText(err);
      let message = 'Не удалось проверить код склада. Проверьте интернет и попробуйте ещё раз.';
      if (/Неверный код склада/i.test(raw) || /Слишком много/i.test(raw) || /заблокирован/i.test(raw)) {
        message = raw;
      } else if (/не настроен/i.test(raw)) {
        message = raw;
      }
      setGateBusy(false);
      showGateError(message);
      safeFocus(el.gateInput, true);
      return;
    }

    if (!token) {
      setGateBusy(false);
      showGateError('Не удалось открыть доступ. Попробуйте ещё раз.');
      safeFocus(el.gateInput, true);
      return;
    }

    state.warehouseToken = token;
    writeStoredWarehouse(token);
    setGateBusy(false);
    el.gateInput.value = '';
    el.gate.hidden = true;
    syncBodyModal();

    // Загружаем список и продолжаем обычный запуск
    await loadInitial();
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
        if (state.chooserOpen) safeFocus(el.chooserSearch);
      }, 30);
    }
  }

  function closeChooser() {
    state.chooserOpen = false;
    el.chooser.hidden = true;
    syncBodyModal();
    if (state.meId != null) safeFocus(el.changeMe);
  }

  // ---------- PIN-код и вход сотрудника ----------

  function hidePinError() {
    el.pinError.hidden = true;
    el.pinError.textContent = '';
  }

  function showPinError(message) {
    el.pinError.textContent = message;
    el.pinError.hidden = false;
  }

  function focusPinInput() {
    safeFocus(el.pinInput);
  }

  function sanitizePinField(input) {
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    if (input.value !== digits) input.value = digits;
  }

  function fillPinModal(mode, targetId) {
    const emp = state.employees.find((e) => e.id === targetId);
    const setup = mode === 'setup';
    state.pinMode = mode;
    el.pinTitle.textContent = setup ? 'Придумайте PIN' : 'Введите PIN';
    el.pinSubtitle.textContent = (emp ? emp.name : 'Сотрудник') + (setup
      ? ' · 4 цифры для входа с другого устройства'
      : ' · введите ваш PIN из 4 цифр');
    el.pinInputLabel.textContent = setup ? 'PIN из 4 цифр' : 'PIN-код';
    el.pinRepeatWrap.hidden = !setup;
    el.pinSubmit.textContent = setup ? 'Сохранить PIN' : 'Войти';
  }

  function setPinBusy(busy) {
    state.pinBusy = busy;
    el.pinInput.disabled = busy;
    el.pinRepeat.disabled = busy;
    el.pinSubmit.disabled = busy;
    el.pinCancel.disabled = busy;
    if (busy) el.pinSubmit.textContent = state.pinMode === 'setup' ? 'Сохраняем…' : 'Проверяем…';
    else el.pinSubmit.textContent = state.pinMode === 'setup' ? 'Сохранить PIN' : 'Войти';
  }

  function openPinModal(opts) {
    const emp = state.employees.find((e) => e.id === opts.targetId);
    if (!emp) return;
    state.pinTarget = opts.targetId;
    state.pinOnSuccess = opts.onSuccess || null;
    state.pinOnCancel = opts.onCancel || null;
    state.pinBusy = false;

    fillPinModal(opts.mode, opts.targetId);
    el.pinInput.disabled = false;
    el.pinRepeat.disabled = false;
    el.pinSubmit.disabled = false;
    el.pinCancel.disabled = false;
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
        if (state.chooserOpen && el.pinModal.hidden) safeFocus(el.chooserSearch);
      }, 30);
    }
  }

  function pinErrorMessage(err, mode) {
    const raw = errorText(err);
    if (/уже установлен/i.test(raw)) {
      return 'PIN для этого сотрудника уже установлен. Закройте окно и попробуйте войти ещё раз.';
    }
    if (/Слишком много|заблокирован/i.test(raw)) {
      return raw;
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
        safeFocus(el.pinRepeat);
        return;
      }
      if (pin !== repeat) {
        showPinError('PIN не совпал. Попробуйте ещё раз');
        el.pinRepeat.value = '';
        safeFocus(el.pinRepeat);
        return;
      }
    }

    hidePinError();
    setPinBusy(true);

    try {
      let token;
      if (mode === 'setup') {
        token = await store.createPin(targetId, pin);
      } else {
        token = await store.loginPin(targetId, pin);
        if (!token) {
          setPinBusy(false);
          showPinError('Неверный PIN. Попробуйте ещё раз');
          el.pinInput.value = '';
          focusPinInput();
          return;
        }
      }
      if (!token) throw new Error('Не удалось войти');

      const onSuccess = state.pinOnSuccess;
      const isNew = mode === 'setup';
      setEmployeeSession(targetId, token);
      closePinModal();
      if (onSuccess) onSuccess(targetId, isNew);
      resetExpired(new Date());
    } catch (err) {
      console.error('Ошибка PIN:', err);
      if (isWarehouseSessionError(err)) return;
      // PIN могли успеть установить с другого устройства — переключаемся на ввод PIN
      if (mode === 'setup' && /уже установлен/i.test(errorText(err))) {
        fillPinModal('login', targetId);
        el.pinRepeat.value = '';
        setPinBusy(false);
        showPinError('PIN уже установлен ранее. Введите свой PIN.');
        el.pinInput.value = '';
        focusPinInput();
        return;
      }
      showPinError(pinErrorMessage(err, mode));
    } finally {
      if (state.pinTarget === targetId && state.pinMode === mode) setPinBusy(false);
    }
  }

  function chooseMe(id) {
    if (checkingChoice) return;
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) return;
    if (state.meId === id && employeeToken()) {
      closeChooser();
      return;
    }
    if (!state.chooserOpen) return;

    checkingChoice = true;
    store
      .hasPin(id)
      .then((hasPin) => {
        if (!state.chooserOpen || !el.pinModal.hidden) return;
        openPinModal({
          mode: hasPin ? 'login' : 'setup',
          targetId: id,
          onSuccess: (empId, isNew) => {
            const e = state.employees.find((x) => x.id === empId);
            const changed = state.meId !== empId;
            state.meId = empId;
            storeMe(empId);
            closeChooser();
            renderAll();
            const prefix = isNew ? 'PIN сохранён. ' : '';
            const tail = changed ? (e ? 'Вы выбрали: ' + e.name : 'Вы вошли') : 'Вход выполнен';
            toast(prefix + tail, 2600);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
        });
      })
      .catch((err) => {
        console.error('Не удалось проверить PIN:', err);
        if (isWarehouseSessionError(err)) return;
        toast('Не удалось проверить PIN. Проверьте интернет и попробуйте ещё раз.');
      })
      .finally(() => {
        checkingChoice = false;
      });
  }

  // Сессия сотрудника истекла или PIN сброшен: забываем выбранное имя и
  // возвращаемся к выбору сотрудника («Кто вы?»), а не сразу к окну PIN.
  function handleEmployeeSessionExpired(message) {
    clearEmployeeSession();
    state.meId = null;
    storeMe(null);
    renderAll();
    if (message) toast(message, 3200);
    if (!hasWarehouseAccess()) return;
    if (state.employees.length && !state.chooserOpen) openChooser(false);
  }

  // Запуск: если на устройстве есть сохранённый вход сотрудника и он ещё
  // действителен — продолжаем под этим именем. Если входа нет или он устарел —
  // забываем старое имя и открываем выбор сотрудника («Кто вы?»).
  async function restoreStartupSession() {
    if (state.meId == null) {
      clearEmployeeSession();
      if (hasWarehouseAccess() && state.employees.length) openChooser(false);
      return;
    }

    const id = state.meId;
    const token = employeeToken();
    let valid = false;

    if (token) {
      try {
        const empId = await store.sessionEmployee(token);
        valid = Number(empId) === id;
      } catch (err) {
        if (isWarehouseSessionError(err)) return; // окно кода склада уже открыто
        console.warn('Не удалось проверить вход при запуске:', err);
        valid = false;
      }
    }

    if (state.meId !== id) return;
    if (valid) return;

    clearEmployeeSession();
    state.meId = null;
    storeMe(null);
    renderAll();
    if (hasWarehouseAccess() && state.employees.length && !state.chooserOpen) openChooser(false);
  }

  function validateMe() {
    if (state.session && (state.meId == null || state.session.employeeId !== state.meId)) {
      clearEmployeeSession();
    }
    if (state.meId == null) return;
    const exists = state.employees.some((e) => e.id === state.meId);
    if (!exists) {
      state.meId = null;
      storeMe(null);
      clearEmployeeSession();
    }
  }

  // ---------- Режим разработчика ----------

  function hideOwnerLoginError() {
    el.ownerLoginError.hidden = true;
    el.ownerLoginError.textContent = '';
  }

  function showOwnerLoginError(message) {
    el.ownerLoginError.textContent = message;
    el.ownerLoginError.hidden = false;
  }

  function hideOwnerRenameError() {
    el.ownerRenameError.hidden = true;
    el.ownerRenameError.textContent = '';
  }

  function showOwnerRenameError(message) {
    el.ownerRenameError.textContent = message;
    el.ownerRenameError.hidden = false;
  }

  function setOwnerLoginBusy(busy) {
    state.ownerBusy = busy;
    el.ownerPasswordInput.disabled = busy;
    el.ownerLoginSubmit.disabled = busy;
    el.ownerLogoutBtn.disabled = busy;
    el.ownerLoginCancel.disabled = busy;
    el.ownerLoginSubmit.textContent = busy ? 'Проверяем…' : 'Войти';
    el.ownerLogoutBtn.textContent = busy ? 'Выходим…' : 'Выйти из режима разработчика';
  }

  function fillOwnerDialog() {
    const active = Boolean(state.owner);
    el.ownerLoginTitle.textContent = active ? 'Режим разработчика' : 'Вход разработчика';
    el.ownerLoginSubtitle.textContent = active
      ? 'На этом устройстве доступны действия разработчика: изменение имён, ролей, PIN и подразделений.'
      : state.mode === 'demo'
        ? 'Демо-режим: пароль разработчика — ' + DEMO_OWNER_PASSWORD
        : 'Введите длинный пароль разработчика';
    el.ownerPasswordField.hidden = active;
    el.ownerLoginSubmit.hidden = active;
    el.ownerLogoutBtn.hidden = !active;
    el.ownerLoginCancel.textContent = 'Закрыть';
  }

  function openOwnerDialog() {
    hideOwnerLoginError();
    el.ownerPasswordInput.value = '';
    state.ownerBusy = false;
    fillOwnerDialog();
    setOwnerLoginBusy(false);
    el.ownerLoginModal.hidden = false;
    syncBodyModal();
    if (!state.owner) {
      setTimeout(() => {
        if (!el.ownerLoginModal.hidden) safeFocus(el.ownerPasswordInput);
      }, 30);
    }
  }

  function closeOwnerLoginModal() {
    if (state.ownerBusy) return;
    el.ownerLoginModal.hidden = true;
    el.ownerPasswordInput.value = '';
    hideOwnerLoginError();
    syncBodyModal();
  }

  async function onOwnerEntryClick() {
    if (!state.owner && state.ownerToken) await ensureOwnerSession();
    if (!hasWarehouseAccess()) return;
    // В режиме разработчика и иконка, и кнопка «Меню» открывают меню разработчика
    if (state.owner) openDevMenu();
    else openOwnerDialog();
  }

  // Если открыто окно входа разработчика, обновляем его вид после смены режима
  function refreshOwnerDialogIfOpen() {
    if (el.ownerLoginModal.hidden || state.ownerBusy) return;
    hideOwnerLoginError();
    fillOwnerDialog();
    setOwnerLoginBusy(false);
  }

  function ensureOwnerSession() {
    if (!hasWarehouseAccess()) return Promise.resolve();
    if (ownerCheckPromise) return ownerCheckPromise;
    const token = state.ownerToken;
    if (!token) {
      if (state.owner) {
        state.owner = false;
        el.devMenuModal.hidden = true;
        el.devResetConfirmModal.hidden = true;
        setDevResetBusy(false);
        syncBodyModal();
        renderAll();
        refreshOwnerDialogIfOpen();
      }
      return Promise.resolve();
    }
    ownerCheckPromise = (async () => {
      try {
        const ok = await store.ownerValid(token);
        if (state.ownerToken !== token) return;
        if (!ok) {
          state.owner = false;
          state.ownerToken = null;
          writeStoredOwner(null);
          el.devMenuModal.hidden = true;
          el.devResetConfirmModal.hidden = true;
          setDevResetBusy(false);
          syncBodyModal();
          renderAll();
          refreshOwnerDialogIfOpen();
        } else if (!state.owner) {
          state.owner = true;
          renderAll();
          refreshOwnerDialogIfOpen();
        }
      } catch (err) {
        console.warn('Не удалось проверить режим разработчика:', err);
      } finally {
        ownerCheckPromise = null;
      }
    })();
    return ownerCheckPromise;
  }

  async function submitOwnerLogin() {
    if (state.owner || state.ownerBusy) return;
    const password = el.ownerPasswordInput.value;
    if (!password) {
      showOwnerLoginError('Введите пароль разработчика');
      safeFocus(el.ownerPasswordInput);
      return;
    }
    hideOwnerLoginError();
    setOwnerLoginBusy(true);
    try {
      const token = await store.ownerLogin(password);
      if (!token) throw new Error('Не удалось войти');
      state.ownerToken = token;
      state.owner = true;
      writeStoredOwner(token);
      el.ownerPasswordInput.value = '';
      setOwnerLoginBusy(false);
      el.ownerLoginModal.hidden = true;
      syncBodyModal();
      renderAll();
      toast('Режим разработчика включён', 2600);
      resetExpired(new Date());
    } catch (err) {
      console.error('Ошибка входа в режим разработчика:', err);
      if (isWarehouseSessionError(err)) return;
      const raw = errorText(err);
      let message = 'Не удалось войти. Проверьте интернет и попробуйте ещё раз.';
      if (/заблокирован|Слишком много попыток/i.test(raw)) message = raw;
      else if (/Неверный пароль/i.test(raw)) message = 'Неверный пароль разработчика';
      else if (/не настроен/i.test(raw)) message = raw;
      showOwnerLoginError(message);
      el.ownerPasswordInput.value = '';
      setOwnerLoginBusy(false);
      safeFocus(el.ownerPasswordInput);
    }
  }

  async function logoutOwner() {
    if (state.ownerBusy) return;
    const token = state.ownerToken;
    setOwnerLoginBusy(true);
    try {
      if (token) await store.ownerLogout(token);
    } catch (err) {
      console.warn('Не удалось завершить сессию разработчика на сервере:', err);
    } finally {
      state.owner = false;
      state.ownerToken = null;
      writeStoredOwner(null);
      setOwnerLoginBusy(false);
      el.ownerLoginModal.hidden = true;
      el.devMenuModal.hidden = true;
      el.devResetConfirmModal.hidden = true;
      setDevResetBusy(false);
      el.ownerPasswordInput.value = '';
      hideOwnerLoginError();
      syncBodyModal();
      renderAll();
      toast('Режим разработчика выключен', 2600);
    }
  }

  // Сброс режима разработчика на устройстве (истёк срок, пароль изменён в schema.sql и т. п.)
  function dropOwnerMode(message) {
    state.owner = false;
    state.ownerToken = null;
    state.ownerBusy = false;
    state.ownerTarget = null;
    writeStoredOwner(null);

    el.ownerLoginModal.hidden = true;
    el.devMenuModal.hidden = true;
    el.devResetConfirmModal.hidden = true;
    setDevResetBusy(false);
    el.ownerMenu.hidden = true;
    el.ownerRenameModal.hidden = true;
    el.ownerRoleModal.hidden = true;
    el.ownerConfirmModal.hidden = true;
    el.ownerPasswordInput.value = '';
    el.ownerPasswordInput.disabled = false;
    el.ownerLoginSubmit.disabled = false;
    el.ownerLoginSubmit.textContent = 'Войти';
    el.ownerLogoutBtn.disabled = false;
    el.ownerLogoutBtn.textContent = 'Выйти из режима разработчика';
    el.ownerLoginCancel.disabled = false;
    el.ownerNameInput.disabled = false;
    el.ownerRenameSubmit.disabled = false;
    el.ownerRenameSubmit.textContent = 'Сохранить';
    el.ownerRenameCancel.disabled = false;
    el.ownerRoleOptions.querySelectorAll('button').forEach((btn) => {
      btn.disabled = false;
    });
    el.ownerRoleCancel.disabled = false;
    el.ownerConfirmYes.disabled = false;
    el.ownerConfirmYes.textContent = 'Сбросить PIN';
    el.ownerConfirmNo.disabled = false;
    hideOwnerLoginError();
    hideOwnerRenameError();

    syncBodyModal();
    renderAll();
    if (message) toast(message, 3600);
  }

  // ---------- Меню разработчика ----------

  function setDevResetBusy(busy) {
    state.devResetBusy = busy;
    el.devResetConfirmYes.disabled = busy;
    el.devResetConfirmNo.disabled = busy;
    el.devResetConfirmYes.textContent = busy ? 'Сбрасываем…' : 'Сбросить память устройств';
    el.devResetDevicesBtn.disabled = busy;
    el.devLogoutBtn.disabled = busy;
    el.devMenuCloseBtn.disabled = busy;
    el.devMenuBtn.disabled = busy;
  }

  function openDevMenu() {
    if (!state.owner || !hasWarehouseAccess() || state.devResetBusy) return;
    el.devMenuModal.hidden = false;
    syncBodyModal();
  }

  function closeDevMenu() {
    if (state.devResetBusy || el.devMenuModal.hidden) return;
    el.devMenuModal.hidden = true;
    syncBodyModal();
    if (state.owner) safeFocus(el.devMenuBtn);
  }

  function openDevResetConfirm() {
    if (!state.owner || state.devResetBusy) return;
    el.devMenuModal.hidden = true;
    setDevResetBusy(false);
    el.devResetText.textContent = state.mode === 'demo'
      ? 'В демо-режиме входы хранятся только в этом браузере, поэтому сброс затронет только его. Придётся заново выбрать имя и ввести PIN. Имена, роли, PIN-коды, статусы и подразделения сохранятся.'
      : 'Все устройства, которые уже входили, при следующем открытии попросят код склада, выбрать имя и ввести PIN. Имена, роли, PIN-коды, статусы и подразделения сохранятся. Это устройство тоже выйдет из приложения — понадобится снова ввести код склада и PIN.';
    el.devResetConfirmModal.hidden = false;
    syncBodyModal();
    // По умолчанию фокус на «Отмене» — чтобы случайно не сбросить устройства
    setTimeout(() => {
      if (!el.devResetConfirmModal.hidden && !state.devResetBusy) safeFocus(el.devResetConfirmNo);
    }, 30);
  }

  function closeDevResetConfirm() {
    if (state.devResetBusy || el.devResetConfirmModal.hidden) return;
    el.devResetConfirmModal.hidden = true;
    syncBodyModal();
    if (state.owner) safeFocus(el.devMenuBtn);
  }

  // После сброса на сервере забываем все входы на этом устройстве:
  // в рабочем режиме показываем окно кода склада, в демо — выбор имени.
  function finishDeviceReset() {
    state.owner = false;
    state.ownerToken = null;
    state.ownerBusy = false;
    state.ownerTarget = null;
    state.saving = false;
    writeStoredOwner(null);
    clearEmployeeSession();
    state.meId = null;
    storeMe(null);

    if (state.mode === 'supabase') {
      state.warehouseToken = null;
      writeStoredWarehouse(null);
      state.employees = [];
      state.filter = null;
      state.loading = false;
      state.loadError = null;
      state.refreshing = false;
      refreshQueued = false;
      resetUiForGate();
      renderAll();
      openGate();
      toast('Память устройств сброшена. Введите код склада заново.', 4200);
      return;
    }

    state.employees = demoStore.load();
    resetUiForGate();
    renderAll();
    if (state.employees.length) openChooser(false);
    toast('Память устройств сброшена. Выберите своё имя и введите PIN заново.', 4200);
  }

  async function confirmDevReset() {
    if (state.devResetBusy) return;
    const token = state.ownerToken;
    if (!token || !state.owner) {
      dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      return;
    }

    setDevResetBusy(true);
    try {
      await store.resetDevices(token);
      finishDeviceReset();
    } catch (err) {
      console.error('Не удалось сбросить память устройств:', err);
      if (isWarehouseSessionError(err)) return;
      if (isOwnerSessionError(err)) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
        return;
      }
      setDevResetBusy(false);
      toast('Не удалось сбросить память устройств. Проверьте интернет и попробуйте ещё раз.', 3800);
    }
  }

  function setOwnerActionBusy(busy, which) {
    state.ownerBusy = busy;
    if (which === 'rename') {
      el.ownerNameInput.disabled = busy;
      el.ownerRenameSubmit.disabled = busy;
      el.ownerRenameCancel.disabled = busy;
      el.ownerRenameSubmit.textContent = busy ? 'Сохраняем…' : 'Сохранить';
    } else if (which === 'role') {
      el.ownerRoleOptions.querySelectorAll('button').forEach((btn) => {
        btn.disabled = busy;
      });
      el.ownerRoleCancel.disabled = busy;
    } else if (which === 'confirm') {
      el.ownerConfirmYes.disabled = busy;
      el.ownerConfirmNo.disabled = busy;
      el.ownerConfirmYes.textContent = busy ? 'Сбрасываем…' : 'Сбросить PIN';
    }
  }

  // Нажатие на имя сотрудника: меню действий только в режиме разработчика
  function handleNameClick(empId) {
    if (!state.owner) {
      toast('Недостаточно прав');
      return;
    }
    openOwnerMenu(empId);
  }

  function openOwnerMenu(empId) {
    const emp = state.employees.find((e) => e.id === empId);
    if (!emp) return;
    state.ownerTarget = empId;
    state.ownerBusy = false;
    el.ownerMenuTitle.textContent = emp.name;
    el.ownerMenuSubtitle.textContent = 'Роль: ' + roleLabel(emp.role);
    el.ownerMenu.hidden = false;
    syncBodyModal();
  }

  function closeOwnerMenu() {
    el.ownerMenu.hidden = true;
    state.ownerTarget = null;
    syncBodyModal();
  }

  function openOwnerRename(id) {
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) return;
    state.ownerTarget = id;
    hideOwnerRenameError();
    el.ownerRenameSubtitle.textContent = 'Сотрудник: ' + emp.name;
    el.ownerNameInput.value = emp.name;
    setOwnerActionBusy(false, 'rename');
    el.ownerRenameModal.hidden = false;
    syncBodyModal();
    setTimeout(() => {
      if (!el.ownerRenameModal.hidden) safeFocus(el.ownerNameInput, true);
    }, 30);
  }

  function closeOwnerRename() {
    if (state.ownerBusy) return;
    el.ownerRenameModal.hidden = true;
    state.ownerTarget = null;
    el.ownerNameInput.value = '';
    hideOwnerRenameError();
    syncBodyModal();
  }

  async function submitOwnerRename() {
    if (state.ownerBusy) return;
    const id = state.ownerTarget;
    if (id == null) return;
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) {
      closeOwnerRename();
      return;
    }
    const name = el.ownerNameInput.value.trim();
    if (!name) {
      showOwnerRenameError('Введите имя сотрудника');
      safeFocus(el.ownerNameInput);
      return;
    }
    if (name.length > 100) {
      showOwnerRenameError('Слишком длинное имя');
      safeFocus(el.ownerNameInput);
      return;
    }
    const token = state.ownerToken;
    if (!token) {
      dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      return;
    }

    hideOwnerRenameError();
    setOwnerActionBusy(true, 'rename');
    try {
      const saved = await store.renameEmployee(token, id, name);
      setOwnerActionBusy(false, 'rename');
      el.ownerRenameModal.hidden = true;
      state.ownerTarget = null;
      syncBodyModal();
      applyEmployee(saved || Object.assign({}, emp, { name }));
      renderAll();
      toast('Имя изменено', 2400);
    } catch (err) {
      console.error('Не удалось изменить имя:', err);
      if (isWarehouseSessionError(err)) return;
      if (isOwnerSessionError(err)) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
        return;
      }
      const raw = errorText(err);
      setOwnerActionBusy(false, 'rename');
      showOwnerRenameError(/^(Введите имя|Слишком длинное|Сотрудник не найден)/.test(raw)
        ? raw
        : 'Не удалось сохранить имя. Проверьте интернет и попробуйте ещё раз.');
      safeFocus(el.ownerNameInput);
    }
  }

  function openOwnerRole(id) {
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) return;
    state.ownerTarget = id;
    el.ownerRoleSubtitle.textContent = emp.name + ' · сейчас: ' + roleLabel(emp.role);
    el.ownerRoleOptions.replaceChildren();

    for (const role of ROLE_ORDER) {
      const isCurrent = emp.role === role;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dept-option' + (isCurrent ? ' is-current' : '');
      btn.dataset.role = role;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');

      const label = document.createElement('span');
      label.className = 'dept-option-label';
      label.textContent = roleLabel(role);

      const mark = document.createElement('span');
      mark.className = 'dept-option-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = isCurrent ? '✓' : '';

      btn.append(label, mark);
      btn.addEventListener('click', () => setOwnerRole(role));
      el.ownerRoleOptions.appendChild(btn);
    }

    setOwnerActionBusy(false, 'role');
    el.ownerRoleModal.hidden = false;
    syncBodyModal();
  }

  function closeOwnerRole() {
    if (state.ownerBusy) return;
    el.ownerRoleModal.hidden = true;
    state.ownerTarget = null;
    syncBodyModal();
  }

  async function setOwnerRole(newRole) {
    if (state.ownerBusy || !ROLE[newRole]) return;
    const id = state.ownerTarget;
    if (id == null) return;
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) {
      closeOwnerRole();
      return;
    }
    if (emp.role === newRole) {
      closeOwnerRole();
      return;
    }
    const token = state.ownerToken;
    if (!token) {
      dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      return;
    }

    setOwnerActionBusy(true, 'role');
    try {
      const saved = await store.setRole(token, id, newRole);
      setOwnerActionBusy(false, 'role');
      el.ownerRoleModal.hidden = true;
      state.ownerTarget = null;
      syncBodyModal();
      applyEmployee(saved || Object.assign({}, emp, { role: newRole }));
      renderAll();
      toast('Роль изменена: ' + roleLabel(newRole), 2600);
    } catch (err) {
      console.error('Не удалось изменить роль:', err);
      if (isWarehouseSessionError(err)) return;
      if (isOwnerSessionError(err)) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
        return;
      }
      setOwnerActionBusy(false, 'role');
      const raw = errorText(err);
      toast(/^(Неизвестная роль|Сотрудник не найден)/.test(raw)
        ? raw
        : 'Не удалось изменить роль. Проверьте интернет и попробуйте ещё раз.');
    }
  }

  function openOwnerConfirm(id) {
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) return;
    state.ownerTarget = id;
    el.ownerConfirmText.textContent =
      'Сотрудник «' + emp.name + '» больше не сможет войти по старому PIN. ' +
      'При следующем входе он придумает новый PIN из 4 цифр.';
    setOwnerActionBusy(false, 'confirm');
    el.ownerConfirmModal.hidden = false;
    syncBodyModal();
  }

  function closeOwnerConfirm() {
    if (state.ownerBusy) return;
    el.ownerConfirmModal.hidden = true;
    state.ownerTarget = null;
    syncBodyModal();
  }

  async function confirmOwnerResetPin() {
    if (state.ownerBusy) return;
    const id = state.ownerTarget;
    if (id == null) return;
    const token = state.ownerToken;
    if (!token) {
      dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      return;
    }

    setOwnerActionBusy(true, 'confirm');
    try {
      await store.resetPin(token, id);
      const sameAsMe = state.meId === id;
      setOwnerActionBusy(false, 'confirm');
      el.ownerConfirmModal.hidden = true;
      state.ownerTarget = null;
      syncBodyModal();
      if (sameAsMe) {
        clearEmployeeSession();
        state.meId = null;
        storeMe(null);
        renderAll();
        toast('PIN сброшен. Выберите своё имя и придумайте новый PIN.', 3600);
        if (hasWarehouseAccess() && state.employees.length && !state.chooserOpen) openChooser(false);
      } else {
        toast('PIN сброшен. Сотрудник придумает новый PIN при следующем входе.', 3600);
      }
    } catch (err) {
      console.error('Не удалось сбросить PIN:', err);
      if (isWarehouseSessionError(err)) return;
      if (isOwnerSessionError(err)) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
        return;
      }
      setOwnerActionBusy(false, 'confirm');
      const raw = errorText(err);
      toast(/^Сотрудник не найден/.test(raw)
        ? raw
        : 'Не удалось сбросить PIN. Проверьте интернет и попробуйте ещё раз.');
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

  // Статус, роль, имя и подразделение обновляются независимо:
  // статус и подразделение сравниваем по их меткам времени
  function mergeEmployee(cur, next) {
    if (!cur) return next;
    const out = Object.assign({}, cur);
    if (next.name) out.name = next.name;
    if (next.role) out.role = next.role;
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
    if (!row) return;
    const emp = normalizeEmployee(row);
    if (!Number.isInteger(emp.id) || emp.id <= 0) return;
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

    const token = employeeToken();
    if (!token) {
      handleEmployeeSessionExpired('Сессия устарела. Войдите заново.');
      return;
    }

    state.saving = true;
    state.employees[idx] = Object.assign({}, prev, { status });
    renderMe();
    renderSummary();
    renderList();

    try {
      const saved = await store.setMyStatus(token, status);
      applyEmployee(saved);
    } catch (err) {
      console.error('Не удалось сохранить статус:', err);
      if (isWarehouseSessionError(err)) return;
      const i = state.employees.findIndex((e) => e.id === prev.id);
      // Откатываем, только если более свежие данные не успели прийти (например, через Realtime).
      if (i !== -1 && state.employees[i].status === status && state.employees[i].updated_at === prev.updated_at) {
        state.employees[i] = prev;
      }
      if (isEmployeeSessionError(err)) {
        state.saving = false;
        renderMe();
        renderSummary();
        renderList();
        handleEmployeeSessionExpired('Сессия устарела. Войдите заново.');
        return;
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

  // Менять подразделение может администратор (сотрудник с ролью admin) или разработчик
  function canManageDepartments() {
    if (state.owner) return true;
    const me = state.employees.find((e) => e.id === state.meId);
    return Boolean(me && me.role === 'admin');
  }

  function openDeptChooser(empId) {
    const emp = state.employees.find((e) => e.id === empId);
    if (!emp) return;
    if (!canManageDepartments()) {
      if (state.meId == null) {
        openChooser(false);
        return;
      }
      // Специалист видит плашку, но менять подразделение не может
      toast('Недостаточно прав');
      return;
    }

    state.deptTarget = empId;
    const current = effectiveDepartment(emp).code;

    el.deptTitle.textContent = 'Подразделение';
    el.deptSubtitle.textContent =
      emp.name + ' · отметит: ' + (state.owner ? 'разработчик' : employeeNameById(state.meId));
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
    if (deptSaving.has(empId)) return;
    const idx = state.employees.findIndex((e) => e.id === empId);
    if (idx === -1) return;
    const prev = state.employees[idx];
    if (effectiveDepartment(prev).code === code) return;

    const useOwner = Boolean(state.owner);
    if (!useOwner && !canManageDepartments()) {
      if (state.meId == null) openChooser(false);
      else toast('Недостаточно прав');
      return;
    }
    const token = useOwner ? state.ownerToken : employeeToken();
    if (!token) {
      if (useOwner) dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      else handleEmployeeSessionExpired('Сессия устарела. Войдите заново.');
      return;
    }
    const actorId = useOwner ? OWNER_ACTOR_ID : state.meId;

    deptSaving.add(empId);
    // Оптимистично показываем новый выбор; метку времени оставляем старую до ответа сервера
    state.employees[idx] = Object.assign({}, prev, { department: code, department_changed_by: actorId });
    renderList();

    try {
      const saved = await store.setEmployeeDepartment(token, empId, code);
      deptSaving.delete(empId);
      applyEmployee(saved);
    } catch (err) {
      console.error('Не удалось сохранить подразделение:', err);
      if (isWarehouseSessionError(err)) return;
      deptSaving.delete(empId);
      const i = state.employees.findIndex((e) => e.id === empId);
      const cur = i !== -1 ? state.employees[i] : null;
      // Откатываем, только если за это время никто не успел прислать более свежие данные
      if (
        cur &&
        cur.department === code &&
        cur.department_changed_by === actorId &&
        cur.department_updated_at === prev.department_updated_at
      ) {
        state.employees[i] = prev;
      }
      if (useOwner && (isOwnerSessionError(err) || isEmployeeSessionError(err))) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      } else if (!useOwner && isEmployeeSessionError(err)) {
        renderList();
        handleEmployeeSessionExpired('Сессия устарела. Войдите заново.');
      } else {
        toast('Не удалось сохранить подразделение. Проверьте интернет и попробуйте ещё раз.');
      }
    } finally {
      deptSaving.delete(empId);
      renderList();
    }
  }

  // ---------- Ежедневный сброс в 23:00 ----------

  // Статус «Работаю» или «На перерыве», поставленный не позже последних 23:00
  function statusResetCandidate(emp, cutoffMs) {
    if (emp.status !== 'working' && emp.status !== 'break') return false;
    if (state.saving && emp.id === state.meId) return false;
    const t = timeValue(emp.updated_at);
    // Как и на сервере: пустая или невалидная метка считается истёкшей
    return isNaN(t) || t <= cutoffMs;
  }

  // В 23:00 по местному времени: «Работаю» и «На перерыве» становятся «Выходной»,
  // «Отпуск / больной» не меняется, подразделения очищаются.
  // Если приложение было закрыто — сброс выполняется при первом открытии после 23:00.
  async function resetExpired(now) {
    if (!hasWarehouseAccess() || state.loading || state.loadError || resettingDaily) return;
    const at = now || new Date();
    const cutoff = lastResetTime(at);
    const cutoffMs = cutoff.getTime();

    let needReset = false;
    for (const emp of state.employees) {
      if (statusResetCandidate(emp, cutoffMs) || isDeptExpired(emp, at)) {
        needReset = true;
        break;
      }
    }
    if (!needReset) return;

    let token = null;
    let useOwner = false;
    if (state.owner && state.ownerToken) {
      token = state.ownerToken;
      useOwner = true;
    } else {
      token = employeeToken();
    }
    if (!token) return;

    resettingDaily = true;
    try {
      const rows = await store.resetDaily(token, cutoff.toISOString());
      if (rows && rows.length) {
        for (const row of rows) applyEmployee(row);
        renderAll();
      }
    } catch (err) {
      if (isWarehouseSessionError(err)) return; // окно кода склада уже открыто
      console.warn('Не удалось выполнить ежедневный сброс:', err);
      if (useOwner && (isOwnerSessionError(err) || isEmployeeSessionError(err))) {
        dropOwnerMode('Сессия разработчика истекла. Войдите в режим разработчика заново.');
      } else if (!useOwner && isEmployeeSessionError(err)) {
        handleEmployeeSessionExpired();
      } else {
        // Повторим попытку чуть позже
        setTimeout(() => resetExpired(new Date()), 15000);
      }
    } finally {
      resettingDaily = false;
    }
  }

  // Таймер на ближайшие 23:00: сбрасывает статусы и подразделения, пока приложение открыто
  function scheduleDailyReset() {
    clearTimeout(resetTimer);
    const now = new Date();
    const delay = Math.max(1000, nextResetTime(now).getTime() - now.getTime() + 300);
    resetTimer = setTimeout(() => {
      resetExpired(new Date());
      scheduleDailyReset();
    }, delay);
  }

  // ---------- Синхронизация ----------

  // Realtime присылает только сигнал «что-то изменилось», без данных.
  // Получив его, перечитываем список через защищённую функцию.
  function startRealtime() {
    if (state.mode !== 'supabase' || realtimeStarted) return;
    realtimeStarted = true;
    supaStore.subscribe(
      () => refreshFromServer(),
      (connected) => {
        state.realtimeConnected = connected;
        renderSync();
        if (connected) refreshFromServer(); // догоняем изменения, пока канал подключался
      }
    );
  }

  function startPolling() {
    if (state.mode !== 'supabase' || pollingStarted) return;
    pollingStarted = true;
    setInterval(refreshFromServer, POLL_MS);
  }

  async function refreshFromServer() {
    if (state.mode !== 'supabase' || !state.warehouseToken) return;
    if (state.loading || state.loadError) return;
    if (state.refreshing) {
      refreshQueued = true;
      return;
    }
    if (state.saving) return;
    if (document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      renderSync();
      return;
    }

    const token = state.warehouseToken;
    state.refreshing = true;
    try {
      const list = await store.load(token);
      if (state.warehouseToken !== token) return;
      if (!state.saving && !state.loadError) {
        const byId = new Map(state.employees.map((e) => [e.id, e]));
        state.employees = list.map((row) => mergeEmployee(byId.get(row.id), row));
        renderMe();
        renderSummary();
        renderList();
        // Если после 23:00 на сервере остались вчерашние статусы или подразделения — сбрасываем
        resetExpired(new Date());
      }
    } catch (err) {
      if (isWarehouseSessionError(err)) return; // окно кода склада уже открыто
      console.warn('Не удалось обновить список:', err);
    } finally {
      state.refreshing = false;
      renderSync();
      if (refreshQueued) {
        refreshQueued = false;
        if (state.warehouseToken && !state.saving) refreshFromServer();
      }
    }
  }

  async function loadInitial() {
    if (state.mode === 'demo') {
      state.loading = true;
      state.loadError = null;
      renderAll();
      state.employees = demoStore.load();
      state.loading = false;
      state.realtimeConnected = false;
      validateMe();
      await restoreStartupSession();
      renderAll();
      // Сначала проверяем сохранённый вход разработчика, потом делаем сброс
      await ensureOwnerSession();
      resetExpired(new Date());
      return;
    }

    // Без кода склада список не запрашиваем — показываем окно кода
    if (!state.warehouseToken) {
      state.employees = [];
      state.loading = false;
      state.loadError = null;
      renderAll();
      openGate();
      return;
    }

    const token = state.warehouseToken;
    state.loading = true;
    state.loadError = null;
    renderAll();

    try {
      const list = await store.load(token);
      if (state.warehouseToken !== token) return;
      state.employees = list;
      state.loading = false;
      state.loadError = null;
      validateMe();
      // Сначала проверяем сохранённый вход сотрудника, и только потом
      // открываем выбор имени (окно PIN на старте само не появляется)
      await restoreStartupSession();
      if (state.warehouseToken !== token) return;
      renderAll();
      startRealtime();
      startPolling();
      await ensureOwnerSession();
      if (state.warehouseToken === token) resetExpired(new Date());
    } catch (err) {
      if (state.warehouseToken !== token) return; // доступ к складу уже сброшен
      if (isWarehouseSessionError(err)) {
        handleWarehouseSessionExpired();
        return;
      }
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

  // Приложение снова активно (вкладка открыта, фокус, появилась сеть):
  // проверяем вход разработчика, затем сброс наступивших 23:00 и обновление списка.
  function onAppActive() {
    renderSync();
    if (!hasWarehouseAccess()) return;
    ensureOwnerSession().finally(() => {
      if (!hasWarehouseAccess()) return;
      resetExpired(new Date());
      refreshFromServer();
    });
  }

  function bindEvents() {
    el.ownerEntry.addEventListener('click', onOwnerEntryClick);

    el.gateForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitGate();
    });

    el.gateInput.addEventListener('input', hideGateError);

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

    // Окно входа разработчика / выхода из режима разработчика
    el.ownerLoginForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitOwnerLogin();
    });

    el.ownerPasswordInput.addEventListener('input', hideOwnerLoginError);
    el.ownerLogoutBtn.addEventListener('click', logoutOwner);
    el.ownerLoginCancel.addEventListener('click', closeOwnerLoginModal);

    el.ownerLoginModal.addEventListener('click', (event) => {
      if (event.target === el.ownerLoginModal) closeOwnerLoginModal();
    });

    // Меню разработчика (кнопка в шапке видна только в режиме разработчика)
    el.devMenuBtn.addEventListener('click', openDevMenu);
    el.devMenuCloseBtn.addEventListener('click', closeDevMenu);
    el.devResetDevicesBtn.addEventListener('click', openDevResetConfirm);
    el.devLogoutBtn.addEventListener('click', logoutOwner);

    el.devMenuModal.addEventListener('click', (event) => {
      if (event.target === el.devMenuModal) closeDevMenu();
    });

    el.devResetConfirmYes.addEventListener('click', confirmDevReset);
    el.devResetConfirmNo.addEventListener('click', closeDevResetConfirm);

    el.devResetConfirmModal.addEventListener('click', (event) => {
      if (event.target === el.devResetConfirmModal) closeDevResetConfirm();
    });

    // Меню действий разработчика над сотрудником
    el.ownerRenameBtn.addEventListener('click', () => {
      const id = state.ownerTarget;
      if (id == null) return;
      closeOwnerMenu();
      openOwnerRename(id);
    });

    el.ownerRoleBtn.addEventListener('click', () => {
      const id = state.ownerTarget;
      if (id == null) return;
      closeOwnerMenu();
      openOwnerRole(id);
    });

    el.ownerResetPinBtn.addEventListener('click', () => {
      const id = state.ownerTarget;
      if (id == null) return;
      closeOwnerMenu();
      openOwnerConfirm(id);
    });

    el.ownerMenuCancel.addEventListener('click', closeOwnerMenu);

    el.ownerMenu.addEventListener('click', (event) => {
      if (event.target === el.ownerMenu) closeOwnerMenu();
    });

    // Переименование
    el.ownerNameInput.addEventListener('input', hideOwnerRenameError);

    el.ownerRenameForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitOwnerRename();
    });

    el.ownerRenameCancel.addEventListener('click', closeOwnerRename);

    el.ownerRenameModal.addEventListener('click', (event) => {
      if (event.target === el.ownerRenameModal) closeOwnerRename();
    });

    // Смена роли
    el.ownerRoleCancel.addEventListener('click', closeOwnerRole);

    el.ownerRoleModal.addEventListener('click', (event) => {
      if (event.target === el.ownerRoleModal) closeOwnerRole();
    });

    // Подтверждение сброса PIN
    el.ownerConfirmYes.addEventListener('click', confirmOwnerResetPin);
    el.ownerConfirmNo.addEventListener('click', closeOwnerConfirm);

    el.ownerConfirmModal.addEventListener('click', (event) => {
      if (event.target === el.ownerConfirmModal) closeOwnerConfirm();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      // Окно кода склада закрыть нельзя — без него приложение не работает
      if (!el.gate.hidden) return;
      if (!el.pinModal.hidden) {
        cancelPinModal();
      } else if (!el.devResetConfirmModal.hidden) {
        closeDevResetConfirm();
      } else if (!el.devMenuModal.hidden) {
        closeDevMenu();
      } else if (!el.ownerConfirmModal.hidden) {
        closeOwnerConfirm();
      } else if (!el.ownerRoleModal.hidden) {
        closeOwnerRole();
      } else if (!el.ownerRenameModal.hidden) {
        closeOwnerRename();
      } else if (!el.ownerMenu.hidden) {
        closeOwnerMenu();
      } else if (!el.ownerLoginModal.hidden) {
        closeOwnerLoginModal();
      } else if (!el.deptChooser.hidden) {
        closeDeptChooser();
      } else if (state.chooserOpen && state.chooserCanCancel) {
        closeChooser();
      }
    });

    window.addEventListener('online', onAppActive);

    window.addEventListener('offline', renderSync);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onAppActive();
    });

    window.addEventListener('focus', () => {
      if (document.visibilityState === 'visible') onAppActive();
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
    renderOwnerIndicator();

    if (state.mode === 'demo') {
      demoStore.subscribe((list) => {
        for (const row of list) applyEmployee(row);
        renderAll();
        resetExpired(new Date());
      });
    }

    loadInitial();
    scheduleDailyReset();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
