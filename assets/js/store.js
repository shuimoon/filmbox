/* 本地存储层：源配置、片库记录、设置 */
const Store = (function () {
  'use strict';

  const KEY = 'filmbox.v3';

  const DEFAULTS = {
    packs: [],          // [{id, name, url, addedAt}]
    sites: [],          // [{key, packId, name, api, type, ua, referer, enabled}]
    lib: {},            // { [key]: item }
    settings: { imageProxy: true, autoNext: true, theme: 'light' },
  };

  let db = load();

  /* 原生侧备份：WebView 的 localStorage 是按「源」隔离的，
     本地服务端口一变（比如被占用后换了端口），旧数据就取不到了。
     所以每次保存都往 SharedPreferences 里再存一份，启动时如果本地是空的就回灌。 */
  function nativeLoad() {
    try {
      if (window.Host && window.Host.loadState) return window.Host.loadState() || '';
    } catch (e) {}
    return '';
  }

  function nativeSave(json) {
    try {
      if (window.Host && window.Host.saveState) window.Host.saveState(json);
    } catch (e) {}
  }

  function load() {
    const base = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      let raw = localStorage.getItem(KEY);
      if (!raw) {
        // 本地空了：试试原生备份（换端口 / 清过 WebView 数据都能救回来）
        const bak = nativeLoad();
        if (bak) {
          raw = bak;
          try {
            localStorage.setItem(KEY, bak);
          } catch (e) {}
        }
      }
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      const out = Object.assign(base, parsed);
      out.settings = Object.assign({}, DEFAULTS.settings, parsed.settings || {});
      if (!Array.isArray(out.packs)) out.packs = [];
      if (!Array.isArray(out.sites)) out.sites = [];
      if (!out.lib || typeof out.lib !== 'object') out.lib = {};
      return out;
    } catch (e) {
      return base;
    }
  }

  function save() {
    let json = '';
    try {
      json = JSON.stringify(db);
      localStorage.setItem(KEY, json);
    } catch (e) {
      console.warn('保存失败', e);
    }
    if (json) nativeSave(json);
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* -------------------------------------------------------- 源配置 */

  function addPack(name, url, sites) {
    const packId = uid();
    const pack = { id: packId, name: name || '未命名源', url: url || '', addedAt: Date.now() };
    db.packs.push(pack);

    const existing = new Set(db.sites.map((s) => s.api + '|' + s.name));
    let added = 0;
    sites.forEach((s) => {
      const api = String(s.api || '').trim();
      if (!api) return;
      if (existing.has(api + '|' + (s.name || ''))) return;
      db.sites.push({
        key: uid(),
        packId: packId,
        name: s.name || '未命名',
        api: api,
        type: Number(s.type) || 0,
        ua: s.ua || '',
        referer: s.referer || '',
        enabled: Number(s.type) === 1,
      });
      added++;
    });
    save();
    return { pack, added };
  }

  function removePack(packId) {
    db.packs = db.packs.filter((p) => p.id !== packId);
    db.sites = db.sites.filter((s) => s.packId !== packId);
    save();
  }

  function removeSite(key) {
    db.sites = db.sites.filter((s) => s.key !== key);
    save();
  }

  function toggleSite(key, enabled) {
    const s = db.sites.find((x) => x.key === key);
    if (s) {
      s.enabled = enabled;
      save();
    }
  }

  function sites() {
    return db.sites.slice();
  }

  function enabledSites() {
    return db.sites.filter((s) => s.enabled);
  }

  function siteByKey(key) {
    return db.sites.find((s) => s.key === key) || null;
  }

  function packs() {
    return db.packs.slice().sort((a, b) => b.addedAt - a.addedAt);
  }

  /* -------------------------------------------------------- 片库 */

  function libKey(siteKey, vodId) {
    return siteKey + '::' + vodId;
  }

  function libList() {
    return Object.values(db.lib).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function libGet(key) {
    return db.lib[key] || null;
  }

  function libPut(item) {
    const key = item.key;
    const old = db.lib[key] || {};
    db.lib[key] = Object.assign({}, old, item, { updatedAt: Date.now() });
    save();
    return db.lib[key];
  }

  function libRemove(key) {
    delete db.lib[key];
    save();
  }

  function libSetStatus(key, status) {
    const it = db.lib[key];
    if (!it) return;
    if (status === null) {
      if (it.epIdx == null) delete db.lib[key];
      else it.status = '';
    } else {
      it.status = status;
    }
    it.updatedAt = Date.now();
    save();
  }

  function progress(key, epIdx, epName, total) {
    const it = db.lib[key];
    if (!it) return;
    it.epIdx = epIdx;
    it.epName = epName || '';
    it.total = total || it.total || 0;
    it.status = it.status || 'watching';
    it.updatedAt = Date.now();
    save();
  }

  /* -------------------------------------------------------- 设置 */

  function settings() {
    return db.settings;
  }

  function setSetting(k, v) {
    db.settings[k] = v;
    save();
  }

  function clearAll() {
    db = JSON.parse(JSON.stringify(DEFAULTS));
    save();
  }

  function exportData() {
    return JSON.stringify(db, null, 2);
  }

  return {
    get state() { return db; },
    libKey, libList, libGet, libPut, libRemove, libSetStatus, progress,
    addPack, removePack, removeSite, toggleSite,
    sites, enabledSites, siteByKey, packs,
    settings, setSetting, clearAll, exportData,
  };
})();
