(() => {
  const form = document.getElementById('editor');
  const panel = document.getElementById('work-panel');
  const showPanel = document.getElementById('show-panel');
  const hidePanel = document.getElementById('hide-panel');
  const greeting = document.getElementById('greeting-text');
  const poem = document.getElementById('poem-text');
  const template = document.getElementById('tree-template');
  const themes = document.getElementById('tree-themes');
  const silverOptions = document.getElementById('silver-options');
  const silverTheme = document.getElementById('silver-theme');
  const fireworksOptions = document.getElementById('fireworks-options');
  const fireworksTheme = document.getElementById('fireworks-theme');
  const photoFile = document.getElementById('photo-file');
  const photoList = document.getElementById('photo-list');
  const photoCount = document.getElementById('photo-count');
  const photoFeedback = document.getElementById('photo-feedback');
  const addPhotos = document.getElementById('add-photos');
  const photos = [];
  const photoLimit = 6;
  const musicMode = document.getElementById('music-mode');
  const picker = document.getElementById('music-picker');
  const musicFile = document.getElementById('music-file');
  const musicCaption = document.getElementById('music-caption');
  const previewButton = document.getElementById('preview-button');
  const exportButton = document.getElementById('export-button');
  const quality = document.getElementById('render-quality');
  const replayButton = document.getElementById('replay-button');
  const resetButton = document.getElementById('reset-button');
  const draftStatus = document.getElementById('draft-status');
  const status = document.getElementById('editor-status');
  const previewAudio = new Audio();
  previewAudio.volume = 0.5;
  previewAudio.loop = true;
  window.noelPreviewAudio = previewAudio;
  let previewAudioFile;
  let previewAudioUrl;
  let frame = document.getElementById('preview');
  let assetsRequest;
  let audioRequest;
  let busy = false;
  let readingPhotos = false;
  let restoring = true;
  let saveTimer;
  let liveTimer;
  let saveVersion = 0;
  let activeSettings;
  let activeMusicFile;
  let frameReady = new Promise(resolve => {
    frame.addEventListener('load', resolve, { once: true });
    if (location.protocol === 'file:') resolve();
    try {
      if (frame.contentWindow?.noelTree) resolve();
    } catch { /* A file:// scene is replaced with a same-origin srcdoc on first preview. */ }
  });

  function settingsFromForm() {
    return {
      greeting: greeting.value.trim(), poem: poem.value.replace(/\r\n?/gu, '\n'),
      template: template.value,
      theme: template.value === 'silver' ? silverTheme.value : template.value === 'fireworks' ? fireworksTheme.value : form.elements['tree-theme'].value,
      photos: photos.map(({ src, aspect }) => ({ src, aspect })),
      mode: musicMode.value, quality: quality.value
    };
  }

  const defaults = settingsFromForm();
  activeSettings = defaults;

  function saveDraft() {
    if (restoring) return;
    clearTimeout(saveTimer);
    const version = ++saveVersion;
    draftStatus.textContent = '保存中…';
    saveTimer = setTimeout(async () => {
      try {
        await window.noelDraftStore.save({ version: 1, settings: settingsFromForm(),
          photos: photos.map(photo => ({ ...photo })),
          heartTheme: form.elements['tree-theme'].value,
          silverTheme: silverTheme.value, fireworksTheme: fireworksTheme.value,
          musicFile: musicFile.files[0] || null });
        if (version === saveVersion) draftStatus.textContent = '已保存到本机';
      } catch {
        if (version === saveVersion) draftStatus.textContent = '自动保存不可用';
      }
    }, 300);
  }

  function sameScene(settings) {
    return activeSettings && settings.template === activeSettings.template &&
      settings.mode === activeSettings.mode &&
      (settings.mode !== 'custom' || activeMusicFile === musicFile.files[0]) &&
      JSON.stringify(settings.photos) === JSON.stringify(activeSettings.photos);
  }

  function scheduleLivePreview() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      if (!restoring && !busy && !readingPhotos && greeting.value.trim() && sameScene(settingsFromForm())) void apply('preview');
    }, 550);
  }

  function setPanel(open) {
    panel.hidden = !open;
    showPanel.hidden = open;
    showPanel.setAttribute('aria-expanded', String(open));
    (open ? hidePanel : showPanel).focus();
  }

  showPanel.addEventListener('click', () => setPanel(true));
  hidePanel.addEventListener('click', () => setPanel(false));

  function showTemplateOptions() {
    themes.hidden = themes.disabled = template.value !== 'heart';
    silverOptions.hidden = template.value !== 'silver';
    fireworksOptions.hidden = template.value !== 'fireworks';
    updateActionButtons();
  }

  template.addEventListener('change', showTemplateOptions);
  showTemplateOptions();

  function updateActionButtons() {
    previewButton.disabled = exportButton.disabled = replayButton.disabled = resetButton.disabled = busy || readingPhotos || restoring;
  }

  function renderPhotoList() {
    photoCount.textContent = photos.length + ' / ' + photoLimit;
    addPhotos.disabled = readingPhotos || photos.length >= photoLimit;
    photoList.hidden = photos.length === 0;
    photoList.replaceChildren(...photos.map((photo, index) => {
      const row = document.createElement('li');
      const thumb = document.createElement('img');
      thumb.src = photo.src;
      thumb.alt = '';
      const name = document.createElement('span');
      name.className = 'photo-name';
      name.textContent = name.title = photo.name;
      const remove = document.createElement('button');
      remove.textContent = '删除';
      remove.type = 'button';
      remove.className = 'quiet';
      remove.setAttribute('aria-label', '删除 ' + photo.name);
      remove.addEventListener('click', () => {
        photos.splice(index, 1);
        photoFeedback.textContent = '已删除 ' + photo.name;
        renderPhotoList();
        saveDraft();
        (photoList.children[index]?.lastElementChild || addPhotos).focus();
      });
      row.append(thumb, name, remove);
      return row;
    }));
  }

  async function readPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const ratio = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff8ec';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return { name: file.name, src: canvas.toDataURL('image/jpeg', 0.9), aspect: canvas.width / canvas.height };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  addPhotos.addEventListener('click', () => photoFile.click());
  photoFile.addEventListener('change', async () => {
    const files = Array.from(photoFile.files);
    photoFile.value = '';
    if (!files.length || readingPhotos) return;
    const available = photoLimit - photos.length;
    readingPhotos = addPhotos.disabled = true;
    updateActionButtons();
    photoFeedback.textContent = '正在读取照片…';
    const results = await Promise.allSettled(files.slice(0, available).map(readPhoto));
    for (const result of results) {
      if (result.status === 'fulfilled') photos.push(result.value);
    }
    const failed = results.filter(result => result.status === 'rejected').length;
    const messages = ['已添加 ' + (results.length - failed) + ' 张'];
    if (files.length > available) messages.push('最多可挂 ' + photoLimit + ' 张');
    if (failed) messages.push(failed + ' 张无法读取，请使用 JPG、PNG 或 WebP');
    photoFeedback.textContent = messages.join('。');
    readingPhotos = false;
    updateActionButtons();
    renderPhotoList();
    saveDraft();
  });

  function report(message, state = 'ready') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function showMusicPicker() {
    const custom = musicMode.value === 'custom';
    picker.hidden = !custom;
    musicFile.required = custom;
  }

  musicMode.addEventListener('change', showMusicPicker);
  musicFile.addEventListener('change', () => {
    audioRequest = undefined;
    const file = musicFile.files[0];
    musicCaption.textContent = file?.name || '';
    musicCaption.hidden = !file;
  });
  showMusicPicker();

  function loadAssets() {
    if (!assetsRequest) {
      assetsRequest = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'editor-assets.js';
        script.onload = () => {
          if (window.noelExportAssets?.scene) resolve(window.noelExportAssets);
          else reject(new Error('作品资源包格式有误。'));
        };
        script.onerror = () => reject(new Error('找不到作品资源包，请保留项目文件夹中的文件。'));
        document.head.append(script);
      }).catch(error => {
        assetsRequest = undefined;
        throw error;
      });
    }
    return assetsRequest;
  }

  function fileAsAudio(file) {
    if (audioRequest?.file !== file) {
      const data = new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const types = {mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
            ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac'};
          const extension = file.name.split('.').at(-1).toLowerCase();
          const mime = /^audio\/[a-z0-9.+-]+$/i.test(file.type) ? file.type : types[extension];
          if (!mime || typeof reader.result !== 'string') {
            reject(new Error('请选择浏览器支持的音频文件。'));
            return;
          }
          resolve(reader.result.replace(/^data:[^;,]*/, 'data:' + mime));
        };
        reader.onerror = () => reject(new Error('读取音乐文件失败，请重新选择。'));
        reader.readAsDataURL(file);
      });
      audioRequest = { file, data };
    }
    return audioRequest.data;
  }

  function writePoem(doc, words) {
    const copy = doc.querySelector('.poem-copy');
    copy.replaceChildren();
    const region = copy.closest('.wish-panel');
    region.removeAttribute('aria-hidden');
    region.querySelector('.poem-window').setAttribute('tabindex', '0');
    const paragraphs = words.trim().split(/\n[ \t]*\n+/u).filter(Boolean);
    if (paragraphs.length === 0) {
      const region = copy.closest('.wish-panel');
      region.setAttribute('aria-hidden', 'true');
      region.querySelector('.poem-window').removeAttribute('tabindex');
      return;
    }

    for (const [index, paragraph] of paragraphs.entries()) {
      const element = doc.createElement('p');
      if (index === 0 && /^to\s*[:：]/iu.test(paragraph)) element.className = 'wish-to';
      if (/^(圣诞快乐|merry christmas)[！!]?$/iu.test(paragraph)) element.className = 'wish-salute';
      for (const [lineIndex, line] of paragraph.split('\n').entries()) {
        if (lineIndex > 0) element.append(doc.createElement('br'));
        element.append(doc.createTextNode(line.trim()));
      }
      copy.append(element);
    }
  }

  function scriptText(source) {
    return source.replace(/<\/script/gi, '<\\/script');
  }

  function buildDocument(settings, assets, audio, previewing) {
    const doc = new DOMParser().parseFromString(assets.scene, 'text/html');
    doc.documentElement.dataset.treeTemplate = settings.template;
    doc.documentElement.dataset.treeTheme = settings.theme;
    doc.documentElement.dataset.renderQuality = settings.quality;
    if (settings.photos.length) {
      const photoData = doc.createElement('script');
      photoData.id = 'tree-photos';
      photoData.type = 'application/json';
      photoData.textContent = JSON.stringify(settings.photos);
      doc.head.append(photoData);
    }
    doc.title = settings.greeting;
    doc.querySelector('#handwritten-greeting').textContent = settings.greeting;
    writePoem(doc, settings.poem);
    doc.querySelectorAll('link[rel="stylesheet"]').forEach(link => link.remove());

    if (audio) {
      const soundtrack = doc.querySelector('#soundtrack');
      soundtrack.setAttribute('src', audio);
      if (previewing) {
        doc.documentElement.dataset.previewAudio = 'true';
        soundtrack.preload = 'none';
      }
    } else {
      doc.querySelector('#soundtrack').remove();
      doc.querySelector('#sound-toggle').remove();
    }

    const notices = [];
    for (const script of doc.querySelectorAll('script[src]')) {
      const path = script.getAttribute('src');
      if ((path === 'music.js' && !audio) || (path === 'silver.js' && settings.template !== 'silver') ||
          (path === 'fireworks.js' && settings.template !== 'fireworks') ||
          (path === 'vendor/hanzi-medians.js' && !previewing && !/\p{Script=Han}/u.test(settings.greeting))) {
        script.remove();
        continue;
      }
      if (typeof assets.scripts[path] !== 'string') throw new Error('缺少作品脚本：' + path);
      script.removeAttribute('src');
      script.textContent = '\n' + scriptText(assets.scripts[path]) + '\n';
      if (assets.notices[path]) notices.push(assets.notices[path].trim());
    }
    if (notices.length) {
      const credits = doc.createElement('script');
      credits.id = 'third-party-notices';
      credits.type = 'text/plain';
      credits.textContent = '\n' + scriptText(notices.join('\n\n')) + '\n';
      doc.head.append(credits);
    }

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  }

  function startPreviewMusic(mode, file) {
    const oldScene = frame.contentDocument;
    const oldAudio = oldScene?.getElementById('soundtrack');
    if (oldAudio && !oldScene.documentElement.dataset.previewAudio) {
      previewAudio.muted = oldAudio.muted;
      oldAudio.pause();
    }
    previewAudio.pause();
    if (mode === 'none') return;
    if (previewAudioFile !== file || !previewAudio.hasAttribute('src')) {
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
      previewAudioFile = file;
      previewAudioUrl = file ? URL.createObjectURL(file) : undefined;
      previewAudio.src = previewAudioUrl || 'soundtrack.mp3';
    }
    previewAudio.currentTime = 0;
    previewAudio.play().catch(() => {});
  }

  function playPreview(html) {
    const replacement = frame.cloneNode(false);
    replacement.removeAttribute('src');
    replacement.srcdoc = html;
    frameReady = new Promise(resolve => replacement.addEventListener('load', resolve, { once: true }));
    frame.replaceWith(replacement);
    frame = replacement;
  }

  function download(html) {
    const file = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'noel-christmas.html';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function apply(action) {
    if (previewButton.disabled || !form.reportValidity()) return;
    clearTimeout(liveTimer);
    const settings = settingsFromForm();
    const previewing = action !== 'export';
    if (!settings.greeting) {
      report('请填写左侧手写文字。', 'error');
      greeting.focus();
      return;
    }

    const selectedFile = musicFile.files[0];
    let applied = false;
    busy = true;
    updateActionButtons();
    report(previewing ? '正在更新预览…' : '正在打包 HTML…');
    try {
      await frameReady;
      let sceneWindow;
      try {
        if (frame.contentWindow?.noelTree) sceneWindow = frame.contentWindow;
      } catch { /* Local file frames can have separate opaque origins. */ }
      if (action === 'preview' && sameScene(settings) && sceneWindow?.noelTree && sceneWindow.noelGreeting) {
        const doc = frame.contentDocument;
        const textChanged = settings.greeting !== activeSettings.greeting || settings.poem !== activeSettings.poem;
        const themeChanged = settings.theme !== activeSettings.theme;
        if (themeChanged) sceneWindow.noelTree.setTheme(settings.theme);
        if (settings.quality !== activeSettings.quality) sceneWindow.noelTree.setQuality(settings.quality);
        if (textChanged) {
          doc.title = settings.greeting;
          doc.getElementById('handwritten-greeting').textContent = settings.greeting;
          writePoem(doc, settings.poem);
        }
        if (textChanged || themeChanged) sceneWindow.noelGreeting.update();
        activeSettings = settings;
        applied = true;
        report('已更新预览。');
        return;
      }
      const [assets, custom] = await Promise.all([
        loadAssets(),
        settings.mode === 'custom' ? fileAsAudio(selectedFile) : undefined
      ]);
      const audio = settings.mode === 'default' ? assets.audio : custom;
      const html = buildDocument(settings, assets, audio, previewing);
      if (previewing) {
        startPreviewMusic(settings.mode, settings.mode === 'custom' ? selectedFile : undefined);
        playPreview(html);
        await frameReady;
        activeSettings = settings;
        activeMusicFile = selectedFile;
        applied = true;
        report('已更新预览，动画从头播放。');
      }
      else {
        download(html);
        report('已开始下载，可离线打开成品 HTML。');
      }
    } catch (error) {
      report(error.message || '操作失败，请重试。', 'error');
    } finally {
      busy = false;
      updateActionButtons();
      if (applied && sameScene(settingsFromForm()) && JSON.stringify(settingsFromForm()) !== JSON.stringify(activeSettings)) scheduleLivePreview();
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void apply('preview');
  });
  exportButton.addEventListener('click', () => { void apply('export'); });
  replayButton.addEventListener('click', () => { void apply('replay'); });
  form.addEventListener('input', () => {
    saveDraft();
    scheduleLivePreview();
  });
  form.addEventListener('change', saveDraft);

  resetButton.addEventListener('click', () => {
    clearTimeout(liveTimer);
    form.reset();
    photos.length = 0;
    audioRequest = undefined;
    musicCaption.textContent = '';
    musicCaption.hidden = true;
    photoFeedback.textContent = '';
    showTemplateOptions();
    showMusicPicker();
    renderPhotoList();
    saveDraft();
    void apply('replay');
  });

  async function restoreDraft() {
    form.inert = true;
    try {
      const draft = await window.noelDraftStore.load();
      if (draft?.version === 1 && draft.settings) {
        const saved = draft.settings;
        for (const [element, value] of [[template, saved.template], [quality, saved.quality],
          [silverTheme, draft.silverTheme], [fireworksTheme, draft.fireworksTheme]]) {
          if ([...element.options].some(option => option.value === value)) element.value = value;
        }
        if (typeof saved.greeting === 'string') greeting.value = saved.greeting;
        if (typeof saved.poem === 'string') poem.value = saved.poem;
        const radio = [...form.querySelectorAll('[name="tree-theme"]')].find(input => input.value === draft.heartTheme);
        if (radio) radio.checked = true;
        photos.push(...(Array.isArray(draft.photos) ? draft.photos : []).filter(photo =>
          typeof photo.src === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(photo.src) &&
          Number.isFinite(photo.aspect) && photo.aspect > 0).slice(0, photoLimit));
        if (['default', 'none', 'custom'].includes(saved.mode)) musicMode.value = saved.mode;
        if (draft.musicFile instanceof File) {
          const transfer = new DataTransfer();
          transfer.items.add(draft.musicFile);
          musicFile.files = transfer.files;
          musicCaption.textContent = draft.musicFile.name;
          musicCaption.hidden = false;
        } else if (musicMode.value === 'custom') musicMode.value = 'none';
        draftStatus.textContent = '已恢复本机草稿';
      }
    } catch {
      draftStatus.textContent = '自动保存不可用';
    } finally {
      restoring = false;
      form.inert = false;
      showTemplateOptions();
      showMusicPicker();
      renderPhotoList();
      updateActionButtons();
    }
    if (JSON.stringify(settingsFromForm()) !== JSON.stringify(defaults)) await apply('preview');
  }
  void restoreDraft();
})();
