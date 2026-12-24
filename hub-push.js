// NinaAgent Hub — phone/desktop notifications (Web Push, D-060 / D-061).
// The 🔔 button in the account row opens the settings panel. Talks to the
// gem-edge Worker with the same Task Hub session (th_session). Asks the
// browser for permission only when the person presses "เปิดการแจ้งเตือน".
(function () {
  'use strict';

  // gem-edge Worker address (public). Empty = the 🔔 button stays hidden.
  var EDGE_URL = 'https://gem-edge.nina-digital2.workers.dev';

  var supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function session() { return get('th_session'); }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  function toast(text) {
    var t = document.getElementById('hub-toast');
    if (!t) { t = el('div', { id: 'hub-toast', class: 'hub-toast', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(t); }
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 4000);
  }

  // ---------- network (thin moving bar while anything is in flight) ----------
  var inflight = 0;
  function netBusy(d) {
    inflight = Math.max(0, inflight + d);
    var bar = document.getElementById('hp-netbar');
    if (bar) bar.classList.toggle('on', inflight > 0);
  }

  function edge(path, data) {
    netBusy(1);
    var body = JSON.stringify(Object.assign({ session: session() }, data || {}));
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 30000);
    return fetch(EDGE_URL + path, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body,
      credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: { code: 'NETWORK', message: 'เชื่อมต่อไม่ได้ กรุณาลองใหม่' } }; })
      .then(function (r) { clearTimeout(timer); netBusy(-1); return r; });
  }

  function failMsg(r) { return (r && r.error && r.error.message) || 'ไม่สำเร็จ กรุณาลองใหม่'; }

  // ---------- browser subscription ----------
  var regP = null;
  function registration() {
    if (!regP) regP = navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; });
    return regP;
  }
  function currentSub() {
    if (!supported) return Promise.resolve(null);
    return registration().then(function (r) { return r.pushManager.getSubscription(); }).catch(function () { return null; });
  }
  function keyBytes(b64u) {
    var s = b64u.replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function publicKey() {
    netBusy(1);
    return fetch(EDGE_URL + '/push/config', { credentials: 'omit' }).then(function (r) { return r.json(); })
      .catch(function () { return { ok: false }; })
      .then(function (r) { netBusy(-1); if (!r.ok) throw new Error('ระบบแจ้งเตือนยังไม่พร้อม กรุณาลองใหม่ภายหลัง'); return r.data.publicKey; });
  }
  function subscribeHere() {
    return Promise.all([registration(), publicKey()]).then(function (x) {
      return x[0].pushManager.getSubscription().then(function (old) {
        return old || x[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(x[1]) });
      });
    }).then(function (sub) {
      return edge('/push/subscribe', { subscription: sub.toJSON() }).then(function (r) {
        if (!r.ok) throw new Error(failMsg(r));
        set('hp_on', 1); set('hp_sync', Math.floor(Date.now() / 3600000));
        return r.data;
      });
    });
  }
  function unsubscribeHere() {
    return currentSub().then(function (sub) {
      del('hp_on');
      if (!sub) return null;
      return edge('/push/unsubscribe', { endpoint: sub.endpoint }).then(function (r) {
        return sub.unsubscribe().catch(function () { return false; }).then(function () { return r; });
      });
    });
  }

  // Once a day (and after a new login) re-send this device's subscription so a
  // browser-renewed subscription or a different signed-in person stays right.
  function sync(force) {
    if (!EDGE_URL || !supported || !session() || !get('hp_on') || Notification.permission !== 'granted') return;
    // Self-heal (D-078): re-send this device at most once an hour, so a device
    // gem-edge dropped (expired/renewed subscription) comes back by itself
    // the next time the Hub is opened — no second tap on 🔔.
    var hour = Math.floor(Date.now() / 3600000);
    if (!force && Number(get('hp_sync')) === hour) return;
    subscribeHere().catch(function () { /* try again next load */ });
  }

  // ---------- panel ----------
  var overlay = null, state = { devices: [], prefs: { assigned: true, digest: true }, endpoint: null, loading: true, error: '' };

  function busy(btn, label) {
    var old = btn.textContent;
    btn.disabled = true; btn.classList.add('is-busy');
    clear(btn).appendChild(el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }));
    btn.appendChild(document.createTextNode(' ' + label));
    return function () { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = old; };
  }

  function thaiDate(ms) {
    var M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    var d = new Date(ms);
    return d.getDate() + ' ' + M[d.getMonth()];
  }

  function load() {
    state.loading = true; state.error = '';
    render();
    return currentSub().then(function (sub) {
      state.endpoint = sub ? sub.endpoint : null;
      return edge('/push/me', { endpoint: state.endpoint });
    }).then(function (r) {
      state.loading = false;
      if (!r.ok) { state.error = failMsg(r); render(); return; }
      state.devices = r.data.devices; state.prefs = r.data.prefs;
      render();
    });
  }

  function thisDeviceOn() {
    return !!state.endpoint && state.devices.some(function (d) { return d.current; });
  }

  function installGuide() {
    return el('div', { class: 'hp-guide' }, [
      el('p', { class: 'hp-lead', text: 'iPhone ต้องติดตั้ง Hub ไว้บนหน้าจอโฮมก่อน จึงจะรับแจ้งเตือนได้ (iOS 16.4 ขึ้นไป)' }),
      el('ol', {}, [
        el('li', {}, [el('b', { text: 'เปิดหน้านี้ใน Safari' }), ' แล้วกดปุ่มแชร์ ', el('span', { class: 'hp-key', text: '⬆︎' }), ' ด้านล่าง']),
        el('li', {}, ['เลือก ', el('b', { text: '“เพิ่มไปยังหน้าจอโฮม”' }), ' แล้วกด “เพิ่ม”']),
        el('li', {}, ['เปิด ', el('b', { text: 'GEM Hub จากไอคอนบนหน้าจอโฮม' }), ' → เข้าสู่ระบบ → กด 🔔 อีกครั้ง'])
      ])
    ]);
  }

  function row(title, hint, control) {
    return el('div', { class: 'hp-row' }, [el('div', {}, [el('b', { text: title }), el('small', { text: hint })]), control]);
  }

  function prefSwitch(key, label) {
    var input = el('input', { type: 'checkbox', 'aria-label': label });
    input.checked = !!state.prefs[key];
    input.addEventListener('change', function () {
      var want = input.checked;
      input.disabled = true;
      var sw = input.parentNode; sw.classList.add('is-busy');
      var spin = el('span', { class: 'hp-saving' }, [el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }), ' กำลังบันทึก...']);
      sw.parentNode.insertBefore(spin, sw);
      var data = {}; data[key] = want;
      edge('/push/prefs', data).then(function (r) {
        input.disabled = false; sw.classList.remove('is-busy'); spin.remove();
        if (!r.ok) { input.checked = !want; toast(failMsg(r)); return; }
        state.prefs = r.data.prefs;
        toast((want ? 'เปิด' : 'ปิด') + label + 'แล้ว');
      });
    });
    return el('span', { class: 'hp-swwrap' }, [el('label', { class: 'hp-sw' }, [input, el('span', { 'aria-hidden': 'true' })])]);
  }

  function render() {
    if (!overlay) return;
    var body = clear(overlay.querySelector('.hp-body'));
    if (!supported) {
      body.appendChild(isIOS && !standalone ? installGuide()
        : el('p', { class: 'hp-state off', text: 'เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือน — ลอง Chrome, Edge, Firefox หรือ Safari รุ่นใหม่' }));
      return;
    }
    if (state.loading) { body.appendChild(el('div', { class: 'hp-loading' }, [el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }), ' กำลังโหลด...'])); return; }
    if (state.error) {
      body.appendChild(el('p', { class: 'hp-state warn', text: state.error }));
      body.appendChild(el('button', { class: 'hp-btn', type: 'button', text: 'ลองใหม่', onclick: function (e) { busy(e.currentTarget, 'กำลังโหลด...'); load(); } }));
      return;
    }
    var on = thisDeviceOn();
    var denied = Notification.permission === 'denied';
    body.appendChild(el('div', { class: 'hp-state' + (on ? '' : ' off'), text: on ? '🔔 เครื่องนี้รับการแจ้งเตือนอยู่' : '🔕 เครื่องนี้ยังไม่ได้รับการแจ้งเตือน' }));
    if (denied && !on) {
      body.appendChild(el('p', { class: 'hp-note', text: isIOS ? 'คุณปิดการแจ้งเตือนของ GEM Hub ไว้ — เปิดได้ที่ การตั้งค่า → การแจ้งเตือน → GEM Hub'
        : 'คุณปิดการแจ้งเตือนของเว็บนี้ไว้ — กดไอคอนแม่กุญแจหน้าลิงก์ → การแจ้งเตือน → อนุญาต แล้วรีเฟรชหน้า' }));
    }
    var btns = el('div', { class: 'hp-btns' });
    if (!on) {
      btns.appendChild(el('button', { class: 'hp-btn pri', type: 'button', text: 'เปิดการแจ้งเตือน', disabled: denied ? 'disabled' : null, onclick: function (e) {
        var done = busy(e.currentTarget, 'กำลังเปิด...');
        Notification.requestPermission().then(function (p) {
          if (p !== 'granted') { done(); toast('ยังไม่ได้อนุญาตการแจ้งเตือน'); render(); return; }
          return subscribeHere().then(function (data) {
            state.devices = data.devices; state.prefs = data.prefs;
            return currentSub().then(function (s) { state.endpoint = s && s.endpoint; render(); toast('เปิดการแจ้งเตือนบนเครื่องนี้แล้ว — ลองกด "ส่งทดสอบ"'); });
          });
        }).catch(function (err) { done(); toast(err && err.message ? err.message : 'เปิดไม่สำเร็จ กรุณาลองใหม่'); });
      } }));
    } else {
      btns.appendChild(el('button', { class: 'hp-btn', type: 'button', text: 'ส่งทดสอบ', onclick: function (e) {
        var done = busy(e.currentTarget, 'กำลังส่ง...');
        edge('/push/test', {}).then(function (r) {
          done();
          if (!r.ok) { toast(failMsg(r)); return; }
          toast(r.data.sent ? 'ส่งแล้ว ' + r.data.sent + ' เครื่อง — ข้อความควรเด้งภายในไม่กี่วินาที' : 'ส่งไม่สำเร็จ — ลองกดเลิกรับแล้วเปิดใหม่');
        });
      } }));
      btns.appendChild(el('button', { class: 'hp-btn lk', type: 'button', text: 'เลิกรับบนเครื่องนี้', onclick: function (e) {
        var done = busy(e.currentTarget, 'กำลังเลิกรับ...');
        unsubscribeHere().then(function (r) {
          done();
          if (r && !r.ok) { toast(failMsg(r)); return; }
          state.endpoint = null;
          if (r && r.data) state.devices = r.data.devices;
          render(); toast('เลิกรับการแจ้งเตือนบนเครื่องนี้แล้ว');
        });
      } }));
    }
    body.appendChild(row('เครื่องนี้', deviceName(), btns));
    body.appendChild(row('งานใหม่ที่มอบให้ฉัน', 'เด้งทันที · ไม่แจ้งงานที่ฉันสร้างเอง', prefSwitch('assigned', 'แจ้งงานใหม่')));
    body.appendChild(row('สรุปงานตอนเช้า 08:30', 'จันทร์–ศุกร์ · มีชื่องานที่เลยกำหนด/ครบวันนี้ (ซ่อนบนหน้าจอล็อกได้ที่ ตั้งค่า iOS → แจ้งเตือน → แสดงตัวอย่าง) · ไม่มีงาน = ไม่ส่ง', prefSwitch('digest', 'สรุปเช้า')));
    var list = el('div', { class: 'hp-row hp-devs' }, [el('b', { text: 'เครื่องที่รับแจ้งเตือน (' + state.devices.length + ')' })]);
    if (!state.devices.length) list.appendChild(el('div', { class: 'hp-dev muted', text: 'ยังไม่มี' }));
    state.devices.forEach(function (d) {
      var icon = /iPhone|iPad|Android/.test(d.label || '') ? '📱 ' : '💻 ';
      var text = icon + (d.label || 'อุปกรณ์') + (d.current ? ' (เครื่องนี้)' : '') + ' · เปิดเมื่อ ' + thaiDate(d.createdAt);
      var item = el('div', { class: 'hp-dev' }, [el('span', { text: text })]);
      if (!d.current) {
        item.appendChild(el('button', { class: 'hp-btn lk', type: 'button', text: 'ลบ', 'aria-label': 'ลบ ' + (d.label || 'อุปกรณ์'), onclick: function (e) {
          var done = busy(e.currentTarget, 'กำลังลบ...');
          // id decides what is removed; endpoint only marks "this device" in the reply
          edge('/push/unsubscribe', { id: d.id, endpoint: state.endpoint }).then(function (r) {
            done();
            if (!r.ok) { toast(failMsg(r)); return; }
            state.devices = r.data.devices;
            render(); toast('ลบเครื่องแล้ว');
          });
        } }));
      }
      list.appendChild(item);
    });
    body.appendChild(list);
    body.appendChild(el('p', { class: 'hp-foot', text: 'เงียบ 20:00–08:00 และเสาร์–อาทิตย์ (งานใหม่ช่วงนั้นรวมในสรุปเช้า) · กดข้อความเพื่อเปิดงานนั้น' }));
  }


  // ---------- LINE link (L-2, D-106) ----------
  // One row per LINE channel this person may link. A code is shown only right
  // after it is issued (the server keeps just a hash), then the panel polls
  // until the person types  ผูก <code>  in LINE and the link appears.
  var line = { loaded: false, hidden: false, error: '', channels: [], codes: {}, busy: {}, tick: null, poll: null };

  function lineStop() { clearInterval(line.tick); clearInterval(line.poll); line.tick = line.poll = null; }

  function lineLoad() {
    return edge('/line/me', {}).then(function (r) {
      line.loaded = true;
      if (!r.ok) {
        // an older gem-edge without LINE answers 404: show nothing rather than an error
        line.hidden = !!(r.error && r.error.code === 'NOT_FOUND');
        line.error = line.hidden ? '' : failMsg(r);
        renderLine(); return;
      }
      line.error = ''; line.hidden = false;
      line.channels = r.data.channels || [];
      Object.keys(line.codes).forEach(function (id) {
        var c = line.channels.filter(function (x) { return x.id === id; })[0];
        if (!c || c.linked || !c.pendingUntil) delete line.codes[id];
      });
      renderLine(); lineTimers();
    });
  }

  function lineTimers() {
    var waiting = Object.keys(line.codes).length > 0;
    if (!waiting) { lineStop(); return; }
    if (!line.tick) line.tick = setInterval(lineCountdown, 1000);
    if (!line.poll) line.poll = setInterval(function () {
      edge('/line/me', {}).then(function (r) {
        if (!r.ok || !overlay) return;
        var was = Object.keys(line.codes).filter(function (id) { return line.codes[id]; });
        line.channels = r.data.channels || [];
        was.forEach(function (id) {
          var c = line.channels.filter(function (x) { return x.id === id; })[0];
          if (c && c.linked) { delete line.codes[id]; toast('เชื่อม ' + c.name + ' แล้ว ✅'); }
        });
        renderLine(); lineTimers();
      });
    }, 3000);
  }

  function lineCountdown() {
    var now = Date.now(), changed = false;
    Object.keys(line.codes).forEach(function (id) {
      var left = line.codes[id].expiresAt - now;
      var n = overlay && overlay.querySelector('[data-ln-left="' + id + '"]');
      if (left <= 0) { line.codes[id].expired = true; changed = true; }
      else if (n) { var s = Math.ceil(left / 1000); n.textContent = ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2); }
    });
    if (changed) { Object.keys(line.codes).forEach(function (id) { if (line.codes[id].expired) delete line.codes[id]; }); line.expired = true; renderLine(); lineTimers(); }
  }

  function lineStart(id, btn) {
    var done = busy(btn, 'กำลังขอรหัส...');
    edge('/line/link/start', { channel: id }).then(function (r) {
      if (!r.ok) { done(); toast(failMsg(r)); return; }
      line.expired = false;
      line.codes[id] = { code: r.data.code, expiresAt: r.data.expiresAt };
      return lineLoad().then(function () {
        // the panel scrolls: bring the new code into view so it is not left below the fold
        var box = overlay && overlay.querySelector('[data-ln-code="' + id + '"]');
        if (box && box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
  }

  function lineRow(c) {
    var code = line.codes[c.id];
    var badge = c.linked ? el('span', { class: 'ln-badge ok', text: '✓ เชื่อมแล้ว' })
      : (code || c.pendingUntil) ? el('span', { class: 'ln-badge wait', text: 'รอการยืนยันใน LINE' }) : el('span', { class: 'ln-badge', text: 'ยังไม่เชื่อม' });
    var sub = [el('small', { text: c.hint })];
    if (c.linked) sub.push(el('small', { text: 'เชื่อมเมื่อ ' + thaiDate(c.linkedAt) + (c.memberName ? ' · บัญชี “' + c.memberName + '”' : '') }));
    var side;
    if (c.linked) {
      side = el('button', { class: 'hp-btn lk', type: 'button', text: 'ยกเลิกการเชื่อม', onclick: function (e) {
        if (!window.confirm('ยกเลิกการเชื่อม ' + c.name + ' ?\nข้อความที่ส่งมาจาก LINE จะไม่นับเป็นของคุณอีก')) return;
        var done = busy(e.currentTarget, 'กำลังยกเลิก...');
        edge('/line/unlink', { channel: c.id }).then(function (r) {
          done();
          if (!r.ok) { toast(failMsg(r)); return; }
          line.channels = r.data.channels; renderLine(); toast('ยกเลิกการเชื่อมแล้ว');
        });
      } });
    } else if (code) {
      side = el('button', { class: 'hp-btn lk', type: 'button', text: 'ยกเลิกรหัส', onclick: function (e) {
        var done = busy(e.currentTarget, 'กำลังยกเลิก...');
        edge('/line/link/cancel', { channel: c.id }).then(function (r) {
          done(); delete line.codes[c.id];
          if (r.ok) line.channels = r.data.channels;
          renderLine(); lineTimers();
        });
      } });
    } else {
      side = el('button', { class: 'hp-btn pri', type: 'button', text: c.pendingUntil ? 'ขอรหัสใหม่' : 'ขอรหัสเชื่อม', onclick: function (e) { lineStart(c.id, e.currentTarget); } });
    }
    var node = el('div', { class: 'ln-row' }, [el('div', { class: 'ln-top' }, [el('div', {}, [el('b', {}, [c.name, badge])].concat(sub)), side])]);
    if (code) {
      var s = Math.max(0, Math.ceil((code.expiresAt - Date.now()) / 1000));
      var cmd = 'ผูก ' + code.code;
      node.appendChild(el('div', { class: 'ln-code', 'data-ln-code': c.id }, [
        el('div', { class: 'ln-num', 'aria-label': 'รหัส ' + code.code.split('').join(' '), text: code.code.slice(0, 3) + ' ' + code.code.slice(3) }),
        el('div', { class: 'ln-cnt' }, ['หมดอายุใน ', el('b', { 'data-ln-left': c.id, text: ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2) })]),
        el('ol', { class: 'ln-steps' }, [
          el('li', {}, ['เปิดแชท LINE กับ ', el('b', { text: c.name })]),
          el('li', {}, ['พิมพ์ ', el('span', { class: 'ln-cmd', text: cmd }), ' แล้วกดส่ง']),
          el('li', { text: 'บอทตอบ “ผูกกับบัญชีของคุณแล้ว ✅” หน้านี้จะอัปเดตเอง' })
        ]),
        el('div', { class: 'hp-btns' }, [
          el('button', { class: 'hp-btn', type: 'button', text: 'คัดลอกคำสั่ง', onclick: function (e) {
            var b = e.currentTarget;
            try { navigator.clipboard.writeText(cmd).then(function () { toast('คัดลอก “' + cmd + '” แล้ว'); }, function () { toast('คัดลอกไม่ได้ — พิมพ์ ' + cmd + ' เอง'); }); }
            catch (err) { toast('คัดลอกไม่ได้ — พิมพ์ ' + cmd + ' เอง'); }
            b.blur();
          } }),
          el('button', { class: 'hp-btn lk', type: 'button', text: 'ขอรหัสใหม่', onclick: function (e) { lineStart(c.id, e.currentTarget); } })
        ])
      ]));
    } else if (!c.linked && line.expired) {
      node.appendChild(el('div', { class: 'ln-err', text: 'รหัสหมดอายุแล้ว (เกิน 10 นาที) — กด “ขอรหัสใหม่” เพื่อรับรหัสใหม่' }));
    }
    return node;
  }

  function renderLine() {
    if (!overlay) return;
    var box = overlay.querySelector('.hp-line');
    if (!box) return;
    clear(box);
    if (!session() || line.hidden) return;
    if (!line.loaded) { box.appendChild(el('div', { class: 'hp-loading' }, [el('span', { class: 'hub-spinner', 'aria-hidden': 'true' }), ' กำลังโหลด LINE...'])); return; }
    if (line.error) {
      box.appendChild(el('p', { class: 'hp-state warn', text: 'โหลดสถานะ LINE ไม่สำเร็จ: ' + line.error }));
      box.appendChild(el('button', { class: 'hp-btn', type: 'button', text: 'ลองใหม่', onclick: function (e) { busy(e.currentTarget, 'กำลังโหลด...'); lineLoad(); } }));
      return;
    }
    if (!line.channels.length) return;
    var sec = el('div', { class: 'ln-sec' }, [
      el('div', { class: 'ln-h' }, [el('span', { class: 'ln-ico', 'aria-hidden': 'true', text: '💬' }),
        el('div', {}, [el('b', { text: 'เชื่อม LINE' }), el('small', { text: 'พิมพ์งานติดตามสั้น ๆ ใน LINE แล้วลงใน Task Hub ทันที' })])])
    ]);
    line.channels.forEach(function (c) { sec.appendChild(lineRow(c)); });
    sec.appendChild(el('p', { class: 'hp-foot', text: 'รหัสออกจากหน้านี้เท่านั้น ใช้ได้ครั้งเดียว หมดอายุใน 10 นาที · ยกเลิกการเชื่อมได้ทุกเมื่อ' }));
    box.appendChild(sec);
  }

  function deviceName() {
    var os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || isIOS ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'อุปกรณ์';
    var br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    return (standalone ? 'GEM Hub (แอป) บน ' : (br ? br + ' บน ' : '')) + os;
  }

  function close() {
    if (!overlay) return;
    lineStop();
    document.documentElement.classList.remove('hp-lock');
    overlay.remove(); overlay = null;
    document.removeEventListener('keydown', onKey);
    if (open._from) try { open._from.focus(); } catch (e) { /* ignore */ }
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function open(ev) {
    if (overlay) return;
    open._from = ev && ev.currentTarget;
    overlay = el('div', { class: 'hp-overlay', onclick: function (e) { if (e.target === overlay) close(); } }, [
      el('div', { class: 'hp-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'hp-title' }, [
        el('div', { id: 'hp-netbar', class: 'hp-netbar', 'aria-hidden': 'true' }),
        el('div', { class: 'hp-head' }, [
          el('h2', { id: 'hp-title', text: 'การแจ้งเตือน' }),
          el('button', { class: 'hp-x', type: 'button', 'aria-label': 'ปิด', text: '✕', onclick: close })
        ]),
        el('div', { class: 'hp-body' }),
        el('div', { class: 'hp-line' })
      ])
    ]);
    document.body.appendChild(overlay);
    document.documentElement.classList.add('hp-lock');
    document.addEventListener('keydown', onKey);
    overlay.querySelector('.hp-x').focus();
    line.loaded = false; line.hidden = false; line.error = ''; line.codes = {}; line.expired = false;
    renderLine(); lineLoad();
    if (supported) load(); else render();
  }

  // D-078: signing out does NOT stop notifications on this device — turn them on
  // once. Delivery is by device (stored in gem-edge), not by Hub session, so an
  // expired or ended session never silences it. A shared computer uses the
  // "เลิกรับบนเครื่องนี้" button. The next sign-in re-sends this device for
  // whoever signs in (afterLogin → sync).
  function beforeLogout() { return Promise.resolve(); }

  window.hubPush = {
    available: function () { return !!EDGE_URL; },
    open: open,
    beforeLogout: beforeLogout,
    afterLogin: function () { sync(true); }
  };

  if (EDGE_URL && supported) { registration().catch(function () { /* no SW, no push */ }); sync(false); }
})();
