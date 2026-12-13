(() => {
  'use strict';
  const root = document.querySelector('#christmas-concert');
  const byId = id => document.getElementById('xmas-' + id);
  const create = (tag, value, css) => {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (css) node.className = css;
    return node;
  };
  const button = (label, run) => {
    const node = create('button', label);
    node.type = 'button';
    node.addEventListener('click', run);
    return node;
  };

  const groups = window.SEOUL_CONCERT;
  const dialog = byId('dialog');
  const stage = byId('stage');
  const bubbles = byId('bubbles');
  const advance = byId('advance');
  const translations = byId('translation');
  const practice = byId('practice');
  const audioStatus = byId('audio-status');
  const published = window.SEOUL_CONCERT_AUDIO || {};
  const demonstrations = {"01:1":"assets/concert-demo/01.mp3","01:3":"assets/concert-demo/02.mp3","01:5":"assets/concert-demo/03.mp3","01:7":"assets/concert-demo/04.mp3","02:1":"assets/concert-demo/05.mp3","02:3":"assets/concert-demo/06.mp3","02:5":"assets/concert-demo/07.mp3","02:7":"assets/concert-demo/08.mp3","03:1":"assets/concert-demo/09.mp3","03:3":"assets/concert-demo/10.mp3","03:5":"assets/concert-demo/11.mp3","03:7":"assets/concert-demo/12.mp3","04:1":"assets/concert-demo/13.mp3","04:3":"assets/concert-demo/14.mp3","04:5":"assets/concert-demo/15.mp3","04:7":"assets/concert-demo/16.mp3","05:1":"assets/concert-demo/17.mp3","05:3":"assets/concert-demo/18.mp3","05:5":"assets/concert-demo/19.mp3","05:7":"assets/concert-demo/20.mp3","06:1":"assets/concert-demo/21.mp3","06:3":"assets/concert-demo/22.mp3","06:5":"assets/concert-demo/23.mp3","06:7":"assets/concert-demo/24.mp3","07:1":"assets/concert-demo/25.mp3","07:3":"assets/concert-demo/26.mp3","07:5":"assets/concert-demo/27.mp3","07:7":"assets/concert-demo/28.mp3","08:1":"assets/concert-demo/29.mp3","08:3":"assets/concert-demo/30.mp3","08:5":"assets/concert-demo/31.mp3","08:7":"assets/concert-demo/32.mp3","09:1":"assets/concert-demo/33.mp3","09:3":"assets/concert-demo/34.mp3","09:5":"assets/concert-demo/35.mp3","09:7":"assets/concert-demo/36.mp3","10:1":"assets/concert-demo/37.mp3","10:3":"assets/concert-demo/38.mp3","10:5":"assets/concert-demo/39.mp3","10:7":"assets/concert-demo/40.mp3","11:1":"assets/concert-demo/41.mp3","11:3":"assets/concert-demo/42.mp3","11:5":"assets/concert-demo/43.mp3","11:7":"assets/concert-demo/44.mp3","12:1":"assets/concert-demo/45.mp3","12:3":"assets/concert-demo/46.mp3","12:5":"assets/concert-demo/47.mp3","12:7":"assets/concert-demo/48.mp3","13:1":"assets/concert-demo/49.mp3","13:3":"assets/concert-demo/50.mp3","13:5":"assets/concert-demo/51.mp3","13:7":"assets/concert-demo/52.mp3","14:1":"assets/concert-demo/53.mp3","14:3":"assets/concert-demo/54.mp3","14:5":"assets/concert-demo/55.mp3","14:7":"assets/concert-demo/56.mp3","15:1":"assets/concert-demo/57.mp3","15:3":"assets/concert-demo/58.mp3","15:5":"assets/concert-demo/59.mp3","15:7":"assets/concert-demo/60.mp3","16:1":"assets/concert-demo/61.mp3","16:3":"assets/concert-demo/62.mp3","16:5":"assets/concert-demo/63.mp3","16:7":"assets/concert-demo/64.mp3","17:1":"assets/concert-demo/65.mp3","17:3":"assets/concert-demo/66.mp3","17:5":"assets/concert-demo/67.mp3","17:7":"assets/concert-demo/68.mp3","18:1":"assets/concert-demo/69.mp3","18:3":"assets/concert-demo/70.mp3","18:5":"assets/concert-demo/71.mp3","18:7":"assets/concert-demo/72.mp3"};
  const recordings = new Map();
  const database = document.body.dataset.tb2Admin === 'true' ? openRecordings() : null;
  let scene, cursor, pending, playing, objectURL, opener, adminPanel;

  function openRecordings() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('seoul-concert-recordings', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('recordings');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function storage(key, action, blob) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('recordings', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('recordings');
      const request = action === 'put' ? store.put(blob, key) : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }

  function stop() {
    if (playing) {
      playing.pause();
      playing.removeAttribute('src');
      playing.load();
      playing = null;
    }
    if (objectURL) {
      URL.revokeObjectURL(objectURL);
      objectURL = null;
    }
    audioStatus.hidden = true;
  }

  function playLine(index) {
    const key = scene.id + ':' + index;
    const source = index % 2 ? demonstrations[key] : published[key];
    const recording = index % 2 ? undefined : recordings.get(key);
    if (recording === false || (!recording && !source)) return;
    if (recording) objectURL = URL.createObjectURL(recording);
    const audio = new Audio(objectURL || source);
    playing = audio;
    const failure = () => {
      if (playing !== audio) return;
      audioStatus.hidden = false;
      audioStatus.textContent = '这条录音未能播放，可继续对话或从头开始。';
    };
    audio.addEventListener('error', failure, {once:true});
    audio.play().catch(failure);
  }

  function addBubble(line, index) {
    const member = index % 2 === 0;
    const row = create('div', '', member ? 'xmas-row' : 'xmas-row xmas-player');
    if (member && scene.photo) {
      const avatar = create('div', '', 'letter-avatar xmas-avatar');
      photoInto(avatar, MEMBERS.findIndex(([name]) => name === scene.member));
      row.append(avatar);
    }
    const bubble = create('div', '', 'xmas-bubble');
    const ko = create('p', line[0]);
    ko.lang = 'ko';
    const zh = create('p', line[1], 'xmas-zh');
    zh.hidden = translations.getAttribute('aria-pressed') === 'false';
    bubble.append(ko, zh);
    row.append(bubble);
    bubbles.append(row);
    bubbles.scrollTop = bubbles.scrollHeight;
  }

  function next() {
    if (cursor === scene.lines.length) return;
    stop();
    const member = cursor % 2 === 0;
    if (!member && practice.getAttribute('aria-pressed') === 'true' && !pending) {
      pending = create('div', '轮到你：' + scene.lines[cursor][1], 'xmas-row xmas-player xmas-bubble');
      bubbles.append(pending);
      bubbles.scrollTop = bubbles.scrollHeight;
      advance.textContent = '我说完了 · 揭晓回答 ↓';
      return;
    }
    pending?.remove();
    pending = null;
    addBubble(scene.lines[cursor], cursor);
    playLine(cursor);
    cursor++;
    advance.textContent = cursor === scene.lines.length ? '对话结束 · 下方查看必记句型' : '下一句 ↓';
    advance.setAttribute('aria-disabled', String(cursor === scene.lines.length));
    if (cursor === scene.lines.length) byId('keyphrases').open = true;
  }

  function reset() {
    stop();
    cursor = 0;
    pending = null;
    bubbles.replaceChildren();
    advance.textContent = '轻点开始 ↓';
    advance.setAttribute('aria-disabled', 'false');
    byId('keyphrases').open = false;
  }

  function phraseList(target, lines) {
    const list = create('ul');
    for (const [korean, chinese] of lines) {
      const item = create('li');
      const text = create('span', korean);
      text.lang = 'ko';
      item.append(text, document.createTextNode(' · ' + chinese));
      list.append(item);
    }
    target.replaceChildren(list);
  }

  function openScene(selected, source) {
    scene = selected;
    opener = source;
    byId('role').textContent = scene.member + ' · ' + scene.role + '  /  你 · 游客';
    byId('scene-title').textContent = scene.title;
    byId('scene-ko').textContent = scene.korean;
    phraseList(byId('phrases'), scene.lines.filter((_, i) => i % 2));
    reset();
    if (adminPanel) renderUploads(selected);
    dialog.showModal();
    advance.focus();
  }

  function selectGroup(group, selectedButton) {
    const list = byId('scenarios');
    byId('categories').querySelectorAll('button').forEach(node =>
      node.setAttribute('aria-pressed', String(node === selectedButton)));
    list.replaceChildren(...group.scenes.map(item => {
      const node = button(item.title, () => openScene(item, node));
      node.append(create('small', item.korean + ' · ' + item.member));
      return node;
    }));
    list.hidden = false;
  }

  for (const group of groups) {
    const node = button('', () => selectGroup(group, node));
    node.setAttribute('aria-pressed', 'false');
    node.append(create('span', group.icon, 'xmas-icon'),create('strong', group.english),create('small', group.korean));
    node.firstChild.setAttribute('aria-hidden', 'true');
    byId('categories').append(node);
  }

  stage.addEventListener('click', () => next());
  byId('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', stop);
  dialog.addEventListener('close', () => { stop(); opener?.focus(); });
  byId('restart').addEventListener('click', reset);
  translations.addEventListener('click', () => {
    const show = translations.getAttribute('aria-pressed') === 'false';
    translations.setAttribute('aria-pressed', String(show));
    bubbles.querySelectorAll('.xmas-zh').forEach(node => { node.hidden = !show; });
  });
  practice.addEventListener('click', () => {
    const on = practice.getAttribute('aria-pressed') === 'false';
    practice.setAttribute('aria-pressed', String(on));
    reset();
  });

  phraseList(byId('quick-list'), [
    ['한국어를 잘 못해요. 천천히 말씀해 주세요.', '我韩语不太好，请说慢一点。'],
    ['여기에 적어 주실 수 있어요?', '能写在这里给我看吗？'],
    ['휴대폰을 잃어버렸어요. 분실물은 어디서 확인해요?', '我的手机丢了。在哪里查失物？'],
    ['몸이 안 좋아요. 좀 도와주세요.', '我身体不舒服，请帮帮我。'],
    ['가까운 약국이 어디예요?', '最近的药店在哪里？'],
    ['도움이 필요해요. 직원 좀 불러 주세요.', '我需要帮助，请帮我叫工作人员。'],
    ['화장실이 어디예요?', '洗手间在哪里？']
  ]);

  function renderUploads(selected) {
    adminPanel.querySelectorAll('.xmas-audio-row').forEach(node => node.remove());
    selected.lines.forEach((line, index) => {
      if (index % 2) return;
      const key = selected.id + ':' + index;
      const row = create('div', '', 'xmas-audio-row');
      const label = create('label', line[0]);
      const input = create('input');
      input.type = 'file';
      input.accept = 'audio/*,.mp3,.m4a,.wav,.ogg,.aac,.webm,.mp4';
      input.id = 'xmas-upload-' + index;
      label.htmlFor = input.id;
      const status = create('small');
      const showStatus = message => {
        const local = recordings.get(key);
        status.textContent = message || (local ? '已保存本机录音' : local !== false && published[key] ? '使用发布录音' : '待上传');
      };
      const save = async (blob, message) => {
        if (blob && (blob.size > 8 * 1024 * 1024 || (blob.type && !blob.type.startsWith('audio/') &&
            !/\.(mp3|m4a|wav|ogg|aac|webm|mp4)$/i.test(blob.name || '')))) {
          showStatus('请选择 8 MB 以内的音频文件。');
          return;
        }
        try {
          await storage(key, 'put', blob || false);
          recordings.set(key, blob || false);
          showStatus(message);
        } catch {
          showStatus('无法保存。请确认浏览器允许本地存储。');
        }
      };
      input.addEventListener('change', () => {
        if (input.files[0]) save(input.files[0], '已保存。推进到这条气泡时自动播放。');
        input.value = '';
      });
      showStatus();
      row.append(label, input, status, button('移除此句录音', () => save(false, '已移除。')));
      adminPanel.append(row);
    });
  }

  const dataURL = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  if (database) {
    adminPanel = create('details', '', 'xmas-quick xmas-admin');
    const info = create('p', '逐条上传成员录音。上传后保存在此浏览器。发布时导出录音文件，替换网站根目录同名文件。');
    info.setAttribute('role', 'status');
    const exportButton = button('导出录音 · concert-audio.js', async () => {
      exportButton.disabled = true;
      try {
        const merged = {...published};
        for (const [key, blob] of recordings) {
          if (blob) merged[key] = await dataURL(blob);
          else delete merged[key];
        }
        const file = new Blob(['window.SEOUL_CONCERT_AUDIO = ', JSON.stringify(merged), ';\n'], {type:'application/javascript'});
        const url = URL.createObjectURL(file);
        const link = create('a');
        link.href = url;
        link.download = 'concert-audio.js';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        info.textContent = '已导出 ' + Object.keys(merged).length + ' 条录音。';
      } catch {
        info.textContent = '录音导出失败，请重试。';
      } finally {
        exportButton.disabled = false;
      }
    });
    exportButton.disabled = true;
    adminPanel.append(create('summary','成员语音工作台'),info,exportButton);
    dialog.append(adminPanel);
    const keys = groups.flatMap(group => group.scenes.flatMap(item =>
      item.lines.flatMap((_, i) => i % 2 ? [] : [item.id + ':' + i])));
    Promise.all(keys.map(async key => {
      const value = await storage(key, 'get');
      if (value !== undefined && !recordings.has(key)) recordings.set(key, value);
    })).then(() => {
      exportButton.disabled = false;
      if (scene) renderUploads(scene);
    }).catch(() => { info.textContent = '本机录音存储不可用。已发布录音仍可播放。'; });
  }
})();
