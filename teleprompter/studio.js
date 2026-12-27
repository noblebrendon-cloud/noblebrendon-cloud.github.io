'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const on = (id, fn) => $(id).addEventListener('click', fn);
  const text = (id, value) => { $(id).textContent = value; };
  function read(key) { try { return localStorage.getItem('sa.prompter.' + key); } catch { return null; } }
  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem('sa.prompter.' + key);
      else localStorage.setItem('sa.prompter.' + key, String(value));
    } catch { /* Access still works in this tab. */ }
  }
  function view(id) {
    for (const section of ['gate','editor','stage','review']) $(section).hidden = section !== id;
    document.body.classList.toggle('live', id === 'stage');
    window.scrollTo(0, 0);
  }
  const form = $('access');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if ($('enter').disabled || !form.reportValidity()) return;
    $('enter').disabled = true;
    text('problem', 'Opening…');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16000);
    try {
      const data = new URLSearchParams(new FormData(form));
      data.set('form-name', 'signal-agent-access');
      data.set('email', $('email').value.trim());
      if (data.get('company')) throw Error();
      const response = await fetch('/teleprompter/', {
        method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
        body: data.toString(), signal:controller.signal, credentials:'omit'
      });
      if (!response.ok) throw Error();
      form.reset();
      write('open', 1);
      text('problem', '');
      view('editor');
    } catch { text('problem', 'Could not register access. Check your connection and try again.'); }
    finally { clearTimeout(timeout); $('enter').disabled = false; }
  });
  $('enter').disabled = false;
  if (read('open') === '1') view('editor');

  // A single fixed, cookieless request per active browser per 24 hours.
  let last = Number(read('activity')) || 0;
  function active() {
    const now = Date.now();
    if (location.hostname !== 'brendonrcoleman.com' || navigator.globalPrivacyControl ||
        navigator.doNotTrack === '1' || now - Math.max(last, Number(read('activity')) || 0) < 86400000) return;
    last = now;
    write('activity', now);
    fetch('/teleprompter/active.txt', {cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(() => {});
  }
  const words = $('words'), title = $('title'), reader = $('reader'), copy = $('copy');
  const video = $('preview'), take = $('take'), speed = $('speed'), size = $('size');
  const duration = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2,'0');
  const count = str => (str.match(/\S+/g) || []).length;
  const filename = () => title.value.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,80) || 'My script';
  let changed = false;
  const canReplace = () => !changed || !words.value.trim() || confirm('Replace this draft? Save a text copy first if you need it.');
  function edit(name, script, dirty) {
    title.value = name;
    words.value = script;
    changed = dirty;
    update();
  }
  function update() {
    const n = count(words.value);
    text('count', n + (n === 1 ? ' word' : ' words'));
    text('time', 'About ' + duration(Math.round(n * 60 / speed.value)));
    text('pace', speed.value + ' wpm');
    text('font', size.value + ' px');
    copy.style.fontSize = size.value + 'px';
    $('camera').disabled = $('play').disabled = $('exportText').disabled = !n;
  }
  on('forget', () => {
    if (!canReplace()) return;
    write('open', null);
    write('activity', null);
    last = 0;
    edit('', '', false);
    text('notice','');
    view('gate');
  });
  on('fresh', () => { if (canReplace()) { edit('', '', false); words.focus(); } });
  on('paste', async () => {
    if (!canReplace()) return;
    try {
      const script = await navigator.clipboard.readText();
      if (!script.trim()) throw Error();
      edit('', script, true);
      text('notice','');
    } catch { words.focus(); words.select(); text('notice','Long-press the script area and choose Paste, or use your keyboard.'); }
  });
  on('importText', () => $('file').click());
  $('file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !canReplace()) return;
    if (file.size > 1000000 || !/\.(txt|md)$/i.test(file.name)) return text('notice','Choose a .txt or .md file up to 1 MB.');
    try { edit(file.name.replace(/\.[^.]+$/, ''), await file.text(), true); text('notice',''); }
    catch { text('notice','Unable to read that file. Try pasting instead.'); }
  };
  on('exportText', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([words.value], {type:'text/plain;charset=utf-8'}));
    a.download = filename() + '.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
  title.oninput = words.oninput = () => { changed = true; update(); };
  speed.oninput = update;
  size.oninput = () => {
    const pos = progress();
    update();
    measure();
    seek(pos);
  };

  // Map paragraph positions to cumulative words. Reflow without restarting.
  let points = [], total = 0, cursor = 0, frame = 0, running = false, prev = 0;
  function measure() {
    let n = 0;
    const start = copy.firstElementChild?.offsetTop || 0;
    points = Array.from(copy.children, p => {
      const point = {n, y:p.offsetTop - start};
      n += Number(p.dataset.words);
      return point;
    });
    total = n;
    points.push({n, y:Math.max(0, reader.scrollHeight - reader.clientHeight)});
  }
  function map(value, key, out) {
    let lo = 0, hi = points.length - 1;
    if (hi < 1) return 0;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid][key] > value) hi = mid;
      else lo = mid;
    }
    const a = points[lo], b = points[hi];
    const fraction = Math.max(0, Math.min(1,(value - a[key]) / (b[key] - a[key] || 1)));
    return a[out] + fraction * (b[out] - a[out]);
  }
  function progress() { return running ? cursor : map(reader.scrollTop,'y','n'); }
  function seek(n) { cursor = n; reader.scrollTop = map(n,'n','y'); }
  function pause() {
    cancelAnimationFrame(frame);
    running = false;
    text('scroll', 'Scroll');
  }
  function move(now) {
    if (!running) return;
    seek(Math.min(total, cursor + Math.min(200, now - prev) * Number(speed.value) / 60000));
    prev = now;
    if (cursor < total) frame = requestAnimationFrame(move);
    else { pause(); text('scroll','Replay'); }
  }
  function start() {
    if (running || !total) return;
    cursor = progress();
    if (cursor >= total - .02) seek(0);
    running = true;
    text('scroll', 'Pause');
    prev = performance.now();
    frame = requestAnimationFrame(move);
    if (!stream) active();
    wake();
  }
  on('scroll', () => running ? pause() : start());
  on('reset', () => { pause(); seek(0); });
  for (const key of ['pointerdown','touchstart','wheel','keydown']) reader.addEventListener(key, pause, {passive:true});
  window.addEventListener('resize', () => {
    if ($('stage').hidden) return;
    const n = progress(); measure(); seek(n);
  });
  function settings(visible) {
    $('settings').hidden = !visible;
    $('adjust').setAttribute('aria-expanded', String(visible));
  }
  on('adjust', () => settings($('settings').hidden));
  function showScript(show) {
    reader.style.visibility = show ? 'visible' : 'hidden';
    text('show',show ? 'Hide text' : 'Show text');
  }
  on('show', () => showScript(reader.style.visibility === 'hidden'));

  let stream = null, recorder = null, pending = 0, wakeLock, waiting = false;
  let timer, countdown, started = 0, file = null, url = '', interrupted = false;
  async function wake() {
    if (wakeLock || document.hidden || $('stage').hidden) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if ($('stage').hidden || wakeLock) { lock.release(); return; }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch { /* Optional on supported devices. */ }
  }
  function closeStream(source) { source?.getTracks().forEach(track => track.stop()); }
  function release() {
    pending++;
    clearInterval(countdown);
    clearInterval(timer);
    waiting = false;
    pause();
    closeStream(stream);
    stream = null;
    video.srcObject = null;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    text('tick','');
    document.querySelector('aside').prepend(controls);
    copy.replaceChildren();
  }
  const controls = $('controls');
  function leave(msg = '') {
    release();
    view('editor');
    text('notice',msg);
  }
  function begin(camera) {
    view('stage');
    $('settings').append(controls);
    settings(false);
    showScript(true);
    video.hidden = !camera;
    $('scroll').disabled = false;
    $('record').hidden = !camera;
    $('record').disabled = true;
    $('record').classList.remove('hot');
    $('back').disabled = false;
    text('record','● Record');
    text('clock','0:00');
    text('state',camera ? 'Connecting' : 'Rehearsal');
    copy.replaceChildren();
    for (const line of words.value.trim().split(/\n+/)) {
      if (!line.trim()) continue;
      const p = document.createElement('p');
      p.textContent = line;
      p.dataset.words = String(count(line));
      copy.append(p);
    }
    measure(); seek(0); pause(); wake();
  }
  on('play', () => { begin(false); start(); });
  on('camera', async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      text('notice','Camera recording needs a supported browser. Open this page directly in Chrome or Safari, or use Rehearse.');
      return;
    }
    begin(true);
    $('scroll').disabled = true;
    const id = ++pending;
    const get = facingMode => navigator.mediaDevices.getUserMedia({audio:true,video:{facingMode,width:{ideal:1280},height:{ideal:720}}});
    try {
      let source;
      try { source = await get({exact:'user'}); }
      catch (error) {
        if (id !== pending) return;
        if (!['OverconstrainedError','NotFoundError'].includes(error.name) ||
            !confirm('Front camera unavailable. Try the default camera and microphone?')) throw error;
        source = await get({ideal:'user'});
      }
      if (id !== pending) { closeStream(source); return; }
      stream = source;
      video.srcObject = stream;
      await video.play();
      if (id !== pending) return;
      for (const track of stream.getTracks()) track.onended = interrupt;
      text('state','Preview');
      $('scroll').disabled = $('record').disabled = false;
    } catch (error) {
      if (id === pending) leave(error.name === 'NotReadableError' ? 'Camera or mic busy. Close other camera apps and try again.' :
        'Could not open the camera. Close any floating bubbles or overlays, then allow camera and microphone. See Camera help.');
    }
  });
  function startRecording() {
    waiting = false;
    text('tick','');
    const parts = [];
    interrupted = false;
    try {
      const type = ['video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(m => MediaRecorder.isTypeSupported?.(m));
      try { recorder = new MediaRecorder(stream, type ? {mimeType:type} : {}); }
      catch { recorder = new MediaRecorder(stream); }
      const current = recorder;
      current.ondataavailable = e => { if (e.data?.size) parts.push(e.data); };
      current.onerror = () => { interrupted = true; stopRecording(); };
      current.onstop = () => {
        recorder = null;
        release();
        if (!parts.length) { view('editor'); text('notice','No video was captured. Try another take.'); return; }
        const mime = parts[0].type || current.mimeType || 'video/webm';
        const suffix = mime.includes('mp4') ? 'mp4' : 'webm';
        file = new File(parts, filename() + '-' + Date.now() + '.' + suffix, {type:mime.split(';')[0]});
        url = URL.createObjectURL(file);
        take.src = $('save').href = url;
        $('save').download = file.name;
        $('share').hidden = true;
        try { $('share').hidden = !navigator.canShare?.({files:[file]}); } catch {}
        text('info',suffix.toUpperCase() + ' · ' + (file.size / 1048576).toFixed(1) + ' MB');
        text('warning',interrupted ? 'Recording was interrupted. Check the saved portion before leaving.' : '');
        view('review');
      };
      current.start(1000);
      started = performance.now();
      timer = setInterval(() => text('clock', duration((performance.now() - started)/1000)),250);
      text('state','● REC');
      text('record','■ Stop');
      $('record').classList.add('hot');
      $('back').disabled = true;
      $('scroll').disabled = false;
      showScript(true);
      start();
      active();
    } catch {
      recorder = null;
      leave('Could not start this recording. Try the latest Chrome or Safari, or use Rehearse.');
    }
  }
  function stopRecording() {
    if (!recorder) return;
    $('record').disabled = true;
    pause();
    clearInterval(timer);
    text('state','Finishing');
    if (recorder.state !== 'inactive') recorder.stop();
    closeStream(stream);
  }
  on('record', () => {
    if (recorder) { stopRecording(); return; }
    if (waiting) {
      clearInterval(countdown);
      waiting = false;
      text('tick',''); text('record','● Record'); $('scroll').disabled = false;
      return;
    }
    if (!stream) return;
    pause(); settings(false);
    $('scroll').disabled = true;
    waiting = true;
    let n = 3;
    text('tick', n); text('record','Cancel');
    countdown = setInterval(() => {
      if (--n) return text('tick', n);
      clearInterval(countdown);
      startRecording();
    },1000);
  });
  on('back', () => { if (!recorder) leave(); });
  on('share', async () => {
    try { await navigator.share({files:[file]}); }
    catch (e) { if (e.name !== 'AbortError') text('warning','Sharing unavailable. Use Save video instead.'); }
  });
  on('discard', () => {
    if (!confirm('Close this take? The temporary video will be deleted. Save it first if you need it.')) return;
    take.pause();
    take.removeAttribute('src');
    take.load();
    $('save').removeAttribute('href');
    URL.revokeObjectURL(url);
    url = ''; file = null;
    view('editor');
  });
  function interrupt() {
    if ($('stage').hidden) return;
    if (recorder) { interrupted = true; stopRecording(); }
    else leave('Session closed. Your script is still here.');
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('pagehide', interrupt);
  window.addEventListener('beforeunload', e => {
    if (file || recorder || changed && words.value.trim()) { e.preventDefault(); e.returnValue = ''; }
  });
  edit('First rehearsal','Take a breath.\n\nImagine you’re talking to one person. What do you want them to remember?\n\nStart with a moment you can picture. Describe what happened, what you noticed, and what changed.\n\nPause here. Look into the lens and say the one thing you want them to take away.',false);
  // The public recorder stays local. Only a manual owner shortcut opens the private studio.
  function enableStudioLink() {
    if (location.hash !== '#takebook' && read('takebookLink') !== '1') return;
    if ($('privateStudio')) return;
    const origin = 'https://recording-library-brc.mrcoleman1993.chatgpt.site';
    const box = document.createElement('div');
    box.id = 'privateStudio';
    const note = document.createElement('p');
    note.className = 'small';
    note.textContent = 'Owner access only. Send this script, title and reading settings to Brendon’s private Takebook before recording. Takes made there save to a private review queue. Open camera here for local recording.';
    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Record in Takebook';
    const hide = document.createElement('button');
    hide.type = 'button';
    hide.className = 'quiet';
    hide.textContent = 'Hide shortcut';
    const actions = document.createElement('div');
    actions.className = 'row';
    actions.append(open, hide);
    box.append(note, actions);
    $('notice').before(box);
    let cancel = () => {};
    hide.onclick = () => {
      cancel();
      write('takebookLink', null);
      if (location.hash === '#takebook') history.replaceState(null, '', location.pathname + location.search);
      box.remove();
    };
    open.onclick = () => {
      cancel();
      const snapshot = {type:'takebook:script', title:title.value, script:words.value, pace:speed.value, size:size.value};
      const target = window.open(origin + '/studio.html#script','_blank');
      if (!target) {
        text('notice','Allow a new tab or open Takebook directly and paste the script. Your draft is still here.');
        return;
      }
      let sent = false;
      const receive = event => {
        if (event.origin !== origin || event.source !== target) return;
        if (event.data?.type === 'takebook:ready' && !sent) {
          sent = true;
          target.postMessage(snapshot,origin);
        } else if (event.data?.type === 'takebook:received' && sent) {
          write('takebookLink',1);
          text('notice','Script copied into Takebook. Record in that tab for automatic review.');
          cancel();
        }
      };
      const deadline = setTimeout(() => {
        cancel();
        text('notice','No confirmation from Takebook. If the tabs stayed separate, paste the script in the private studio.');
      },120000);
      cancel = () => { clearTimeout(deadline); window.removeEventListener('message',receive); };
      window.addEventListener('message',receive);
      text('notice','Waiting for the private studio. Keep this tab open until your script appears.');
    };
    $('forget').addEventListener('click', () => { if (!$('gate').hidden) hide.click(); });
  }
  enableStudioLink();
  window.addEventListener('hashchange',enableStudioLink);

})();
