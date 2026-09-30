(function () {
  const TOKEN_KEY = 'fiapx.token';
  const REFRESH_MS = 3000;
  const MAX_FILES = 10;
  const ALLOWED_EXT = ['mp4', 'avi', 'mov', 'mkv', 'webm'];
  const STATUS_LABEL = {
    PENDING: 'Na fila',
    PROCESSING: 'Processando',
    DONE: 'Concluído',
    FAILED: 'Falhou'
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    authView: $('authView'),
    appView: $('appView'),
    userBox: $('userBox'),
    userName: $('userName'),
    userEmail: $('userEmail'),
    logoutBtn: $('logoutBtn'),
    loginForm: $('loginForm'),
    registerForm: $('registerForm'),
    authAlert: $('authAlert'),
    dropzone: $('dropzone'),
    fileInput: $('fileInput'),
    fileList: $('fileList'),
    clearBtn: $('clearBtn'),
    uploadBtn: $('uploadBtn'),
    progress: $('progress'),
    progressBar: $('progressBar'),
    progressLabel: $('progressLabel'),
    uploadAlert: $('uploadAlert'),
    videosBody: $('videosBody'),
    emptyState: $('emptyState'),
    lastRefresh: $('lastRefresh'),
    listAlert: $('listAlert'),
    toast: $('toast')
  };

  let selectedFiles = [];
  let refreshTimer = null;
  let uploading = false;
  let toastTimer = null;

  class HttpError extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
  }

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  function show(node, visible) {
    node.classList.toggle('hidden', !visible);
  }

  function showAlert(node, message, type) {
    if (!message) { show(node, false); return; }
    node.textContent = message;
    node.classList.toggle('success', type === 'success');
    show(node, true);
  }

  function showToast(message) {
    el.toast.textContent = message;
    show(el.toast, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => show(el.toast, false), 3500);
  }

  function friendlyMessage(status, body) {
    let msg = body && body.message;
    if (Array.isArray(msg)) msg = msg.join('; ');
    if (msg && typeof msg === 'string') return msg;
    if (status === 0) return 'Não foi possível conectar ao servidor. Verifique se os serviços estão no ar.';
    if (status === 400) return 'Requisição inválida. Revise os dados informados.';
    if (status === 401) return 'Sessão expirada ou credenciais inválidas.';
    if (status === 404) return 'Recurso não encontrado.';
    if (status === 409) return 'Conflito: a operação não pode ser concluída agora.';
    if (status === 413) return 'Arquivo grande demais para envio.';
    if (status === 503) return 'Serviço temporariamente indisponível. Tente novamente em instantes.';
    if (status >= 500) return 'Erro interno no servidor. Tente novamente.';
    return 'Erro inesperado (HTTP ' + status + ').';
  }

  async function parseBody(res) {
    const text = await res.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return { message: text.length < 200 ? text : null }; }
  }

  async function api(path, options) {
    const opts = Object.assign({ method: 'GET', auth: true }, options || {});
    const headers = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.auth) {
      const token = getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
    }
    let res;
    try {
      res = await fetch(path, {
        method: opts.method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
    } catch (e) {
      throw new HttpError(0, friendlyMessage(0));
    }
    const body = await parseBody(res);
    if (!res.ok) {
      if (res.status === 401 && opts.auth) handleUnauthorized();
      throw new HttpError(res.status, friendlyMessage(res.status, body));
    }
    return body;
  }

  function handleUnauthorized() {
    logout('Sua sessão expirou. Faça login novamente.');
  }

  function stopRefresh() {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = null;
  }

  function startRefresh() {
    stopRefresh();
    loadVideos();
    refreshTimer = setInterval(loadVideos, REFRESH_MS);
  }

  function showAuth(message) {
    stopRefresh();
    show(el.appView, false);
    show(el.userBox, false);
    show(el.authView, true);
    showAlert(el.authAlert, message || '');
  }

  function showApp(user) {
    el.userName.textContent = user.name || 'Usuário';
    el.userEmail.textContent = user.email || '';
    show(el.authView, false);
    show(el.userBox, true);
    show(el.appView, true);
    startRefresh();
  }

  function logout(message) {
    setToken(null);
    resetSelection();
    el.videosBody.innerHTML = '';
    showAuth(message);
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    show(el.loginForm, name === 'login');
    show(el.registerForm, name === 'register');
    showAlert(el.authAlert, '');
  }

  function formValues(form) {
    const data = {};
    new FormData(form).forEach((v, k) => { data[k] = String(v).trim(); });
    return data;
  }

  function setBusy(form, busy) {
    form.querySelectorAll('input, button').forEach((n) => { n.disabled = busy; });
  }

  async function doLogin(email, password) {
    const res = await api('/api/auth/login', { method: 'POST', body: { email, password }, auth: false });
    setToken(res.accessToken);
    const me = await api('/api/auth/me');
    showApp(me);
  }

  async function onLogin(ev) {
    ev.preventDefault();
    const { email, password } = formValues(el.loginForm);
    if (!email || !password) { showAlert(el.authAlert, 'Informe e-mail e senha.'); return; }
    setBusy(el.loginForm, true);
    showAlert(el.authAlert, '');
    try {
      await doLogin(email, password);
      el.loginForm.reset();
    } catch (e) {
      showAlert(el.authAlert, e.status === 401 ? 'E-mail ou senha incorretos.' : e.message);
    } finally {
      setBusy(el.loginForm, false);
    }
  }

  async function onRegister(ev) {
    ev.preventDefault();
    const { name, email, password } = formValues(el.registerForm);
    if (!name || !email || !password) { showAlert(el.authAlert, 'Preencha nome, e-mail e senha.'); return; }
    if (password.length < 6) { showAlert(el.authAlert, 'A senha precisa ter pelo menos 6 caracteres.'); return; }
    setBusy(el.registerForm, true);
    showAlert(el.authAlert, '');
    try {
      await api('/api/auth/register', { method: 'POST', body: { name, email, password }, auth: false });
      await doLogin(email, password);
      el.registerForm.reset();
      showToast('Conta criada com sucesso.');
    } catch (e) {
      showAlert(el.authAlert, e.status === 409 ? 'Já existe uma conta com este e-mail.' : e.message);
    } finally {
      setBusy(el.registerForm, false);
    }
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  function extOf(name) {
    const i = name.lastIndexOf('.');
    return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
  }

  function isAllowed(file) {
    return ALLOWED_EXT.includes(extOf(file.name));
  }

  function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    incoming.forEach((f) => {
      const dup = selectedFiles.some((s) => s.name === f.name && s.size === f.size && s.lastModified === f.lastModified);
      if (!dup) selectedFiles.push(f);
    });
    renderSelection();
  }

  function resetSelection() {
    selectedFiles = [];
    el.fileInput.value = '';
    renderSelection();
  }

  function renderSelection() {
    el.fileList.innerHTML = '';
    selectedFiles.forEach((f) => {
      const li = document.createElement('li');
      const ok = isAllowed(f);
      if (!ok) li.classList.add('invalid');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = f.name;
      const size = document.createElement('span');
      size.className = 'size';
      size.textContent = ok ? formatSize(f.size) : 'formato não suportado';
      li.append(name, size);
      el.fileList.appendChild(li);
    });
    const invalid = selectedFiles.filter((f) => !isAllowed(f)).length;
    let msg = '';
    if (invalid) msg = 'Remova os arquivos com formato não suportado. Aceitos: ' + ALLOWED_EXT.join(', ') + '.';
    else if (selectedFiles.length > MAX_FILES) msg = 'Selecione no máximo ' + MAX_FILES + ' arquivos por envio.';
    if (!uploading) showAlert(el.uploadAlert, msg);
    el.uploadBtn.disabled = uploading || !selectedFiles.length || !!msg;
    el.clearBtn.disabled = uploading || !selectedFiles.length;
    el.uploadBtn.textContent = selectedFiles.length > 1 ? 'Enviar ' + selectedFiles.length + ' vídeos' : 'Enviar';
  }

  function setProgress(pct, label) {
    el.progressBar.style.width = pct + '%';
    el.progressLabel.textContent = label || pct + '%';
  }

  function upload() {
    if (!selectedFiles.length || uploading) return;
    const token = getToken();
    const form = new FormData();
    selectedFiles.forEach((f) => form.append('videos', f, f.name));

    uploading = true;
    renderSelection();
    showAlert(el.uploadAlert, '');
    show(el.progress, true);
    setProgress(0);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/videos');
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);

    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.round((e.loaded / e.total) * 100);
      setProgress(pct, pct < 100 ? pct + '%' : 'Confirmando recebimento...');
    };

    const finish = () => {
      uploading = false;
      show(el.progress, false);
      setProgress(0);
    };

    xhr.onload = () => {
      let body = null;
      try { body = JSON.parse(xhr.responseText); } catch (e) {}
      finish();
      if (xhr.status === 401) { handleUnauthorized(); return; }
      if (xhr.status >= 200 && xhr.status < 300) {
        const count = body && body.videos ? body.videos.length : selectedFiles.length;
        resetSelection();
        showAlert(el.uploadAlert, count + (count === 1 ? ' vídeo enviado' : ' vídeos enviados') + ' para processamento.', 'success');
        loadVideos();
        return;
      }
      renderSelection();
      showAlert(el.uploadAlert, 'Falha no envio: ' + friendlyMessage(xhr.status, body));
    };

    xhr.onerror = () => {
      finish();
      renderSelection();
      showAlert(el.uploadAlert, 'Falha no envio: ' + friendlyMessage(0));
    };

    xhr.send(form);
  }

  function formatDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function cell(label, className) {
    const td = document.createElement('td');
    td.dataset.label = label;
    if (className) td.className = className;
    return td;
  }

  function renderVideos(videos) {
    el.videosBody.innerHTML = '';
    show(el.emptyState, videos.length === 0);
    videos.forEach((v) => {
      const tr = document.createElement('tr');

      const nameTd = cell('Arquivo', 'cell-name');
      const name = document.createElement('div');
      name.className = 'file-name';
      name.textContent = v.originalName;
      nameTd.appendChild(name);
      if (v.status === 'FAILED' && v.errorMessage) {
        const err = document.createElement('div');
        err.className = 'error-msg';
        err.textContent = v.errorMessage;
        nameTd.appendChild(err);
      }

      const statusTd = cell('Status');
      const badge = document.createElement('span');
      badge.className = 'badge badge-' + v.status;
      badge.textContent = STATUS_LABEL[v.status] || v.status;
      badge.title = v.status;
      statusTd.appendChild(badge);

      const framesTd = cell('Frames');
      framesTd.textContent = v.frameCount != null ? String(v.frameCount) : '-';

      const dateTd = cell('Enviado em', 'date');
      dateTd.textContent = formatDate(v.createdAt);

      const actionTd = cell('Ação', 'right');
      if (v.status === 'DONE') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-sm';
        btn.textContent = 'Baixar ZIP';
        btn.addEventListener('click', () => download(v, btn));
        actionTd.appendChild(btn);
      } else {
        actionTd.innerHTML = '<span class="muted">-</span>';
      }

      tr.append(nameTd, statusTd, framesTd, dateTd, actionTd);
      el.videosBody.appendChild(tr);
    });
  }

  async function loadVideos() {
    if (!getToken()) return;
    try {
      const res = await api('/api/videos');
      renderVideos((res && res.videos) || []);
      showAlert(el.listAlert, '');
      el.lastRefresh.textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR') + ' · a cada 3s';
    } catch (e) {
      if (e.status !== 401) showAlert(el.listAlert, 'Não foi possível carregar seus vídeos: ' + e.message);
    }
  }

  function filenameFrom(res, video) {
    const cd = res.headers.get('Content-Disposition') || '';
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
    if (m) {
      try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
    }
    return 'frames_' + video.originalName.replace(/\.[^.]+$/, '') + '.zip';
  }

  async function download(video, btn) {
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Baixando...';
    try {
      const res = await fetch(video.downloadUrl || '/api/videos/' + encodeURIComponent(video.id) + '/download', {
        headers: { Authorization: 'Bearer ' + getToken() }
      });
      if (res.status === 401) { handleUnauthorized(); return; }
      if (!res.ok) throw new HttpError(res.status, friendlyMessage(res.status, await parseBody(res)));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filenameFrom(res, video);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      showToast('Falha ao baixar "' + video.originalName + '": ' + (e.status === undefined ? friendlyMessage(0) : e.message));
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  }

  function bindDropzone() {
    const dz = el.dropzone;
    ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => {
      e.preventDefault();
      dz.classList.add('dragover');
    }));
    ['dragleave', 'dragend', 'drop'].forEach((t) => dz.addEventListener(t, (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
    }));
    dz.addEventListener('drop', (e) => {
      if (uploading) return;
      addFiles(e.dataTransfer && e.dataTransfer.files);
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());
  }

  async function init() {
    document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));
    el.loginForm.addEventListener('submit', onLogin);
    el.registerForm.addEventListener('submit', onRegister);
    el.logoutBtn.addEventListener('click', () => logout());
    el.fileInput.addEventListener('change', () => { addFiles(el.fileInput.files); el.fileInput.value = ''; });
    el.clearBtn.addEventListener('click', () => { resetSelection(); showAlert(el.uploadAlert, ''); });
    el.uploadBtn.addEventListener('click', upload);
    bindDropzone();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && refreshTimer) loadVideos();
    });

    if (!getToken()) { showAuth(); return; }
    try {
      const me = await api('/api/auth/me');
      showApp(me);
    } catch (e) {
      if (e.status !== 401) {
        setToken(null);
        showAuth(e.message);
      }
    }
  }

  init();
})();
