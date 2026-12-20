'use strict';

// Утилиты

const $ = (sel) => document.querySelector(sel);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function api(path, options = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch (e) {
    /* no JSON body */
  }
  if (res.status === 401) {
    showLogin();
    throw new Error((data && data.error) || 'Требуется авторизация');
  }
  if (!res.ok) {
    throw new Error((data && data.error) || `Ошибка ${res.status}`);
  }
  return data;
}

let toastTimer = null;
function toast(message, kind = 'info') {
  const el = $('#toast');
  el.textContent = message;
  el.className = 'toast ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4500);
}

function openModal(title, bodyHTML, onSubmit) {
  $('#modal-title').textContent = title;
  const form = $('#modal-form');
  form.innerHTML = bodyHTML;
  $('#modal-backdrop').classList.remove('hidden');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await onSubmit(data, form);
      closeModal();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
}

function closeModal() {
  $('#modal-backdrop').classList.add('hidden');
}

// Показать/скрыть поле «Тип автомобиля» в зависимости от типа «пассажира».
window.toggleCarType = function (select) {
  const form = select.closest('form');
  const wrap = form.querySelector('[data-cartype-wrap]');
  if (wrap) wrap.classList.toggle('hidden', select.value !== 'car');
  const carSel = form.querySelector('select[name="carType"]');
  if (carSel && select.value !== 'car') carSel.value = '';
};

// Метки

const TYPE_LABELS = { cargo: 'Груз', car: 'Автомобиль' };
const CAR_TYPE_LABELS = { passenger: 'Легковой', truck: 'Грузовик', tractor: 'Тягач с прицепом' };
const CAR_SPOTS = { passenger: 1, truck: 2, tractor: 3 };

function carSpotsLabel(carType) {
  return carType === 'tractor' ? '3 машиноместа' : `${CAR_SPOTS[carType]} машиноместо${CAR_SPOTS[carType] > 1 ? 'а' : ''}`;
}

// Состояние и навигация

let currentView = 'voyages';
let currentVoyageId = null;

function setView(view) {
  currentView = view;
  currentVoyageId = null;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
  switch (view) {
    case 'voyages': renderVoyages(); break;
    case 'destinations': renderDestinations(); break;
    case 'ferries': renderFerries(); break;
    case 'profile': renderProfile(); break;
  }
}

// Рейсы

async function renderVoyages() {
  const voyages = await api('/voyages');
  $('#app').innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Рейсы</h2>
        <button class="btn btn-primary" data-action="add-voyage">+ Добавить рейс</button>
      </div>
      ${voyages.length === 0 ? '<p class="empty">Рейсов пока нет</p>' : `
      <table class="table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Пункт назначения</th>
            <th>Паром</th>
            <th>Грузы</th>
            <th>Машиноместа</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${voyages.map((v) => `
            <tr>
              <td><strong>${esc(v.id)}</strong></td>
              <td>${esc(v.destination_name)}</td>
              <td>${esc(v.ferry_name)}</td>
              <td>${usageBadge(v.cargo_used, v.cargo_cells)}</td>
              <td>${usageBadge(v.cars_used, v.car_spots)}</td>
              <td class="actions">
                <button class="btn btn-sm" data-action="open-voyage" data-id="${esc(v.id)}">Грузы и авто</button>
                <button class="btn btn-sm" data-action="edit-voyage" data-id="${esc(v.id)}">Изменить</button>
                <button class="btn btn-sm btn-danger" data-action="delete-voyage" data-id="${esc(v.id)}">Удалить</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`}
    </div>`;
}

function usageBadge(used, total) {
  const full = used >= total;
  return `<span class="badge ${full ? 'full' : 'ok'}">${used}/${total}</span>`;
}

async function voyageForm(existing) {
  const [destinations, ferries] = await Promise.all([api('/destinations'), api('/ferries')]);
  const destOptions = destinations.map((d) => `<option value="${d.id}" ${existing && existing.destination_id == d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  const ferryOptions = ferries.map((f) => `<option value="${esc(f.id)}" ${existing && existing.ferry_id == f.id ? 'selected' : ''}>${esc(f.name)} (${f.car_spots} маш., ${f.cargo_cells} яч.)</option>`).join('');

  return `
    <div class="field">
      <label for="v-id">ID рейса</label>
      <input id="v-id" name="id" required value="${existing ? esc(existing.id) : ''}" ${existing ? 'readonly' : ''} />
      <div class="hint">${existing ? 'ID не редактируется' : 'Строка, уникальная; после создания не редактируется'}</div>
    </div>
    <div class="field">
      <label for="v-dest">Пункт назначения</label>
      <select id="v-dest" name="destinationId" required>${destOptions}</select>
    </div>
    <div class="field">
      <label for="v-ferry">Паром</label>
      <select id="v-ferry" name="ferryId" required>${ferryOptions}</select>
    </div>
    <div class="form-actions">
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
      <button type="submit" class="btn btn-primary">Сохранить</button>
    </div>`;
}

async function openVoyageForm(existing) {
  openModal(existing ? 'Изменить рейс' : 'Добавить рейс', await voyageForm(existing), async (data) => {
    if (existing) {
      await api(`/voyages/${existing.id}`, { method: 'PUT', body: data });
      toast('Рейс обновлён', 'success');
    } else {
      await api('/voyages', { method: 'POST', body: data });
      toast('Рейс добавлен', 'success');
    }
    renderVoyages();
  });
}

// Рейс — грузы и автомобили

async function renderVoyageDetail(voyageId) {
  currentVoyageId = voyageId;
  const [voyages, passengers] = await Promise.all([
    api('/voyages'),
    api(`/voyages/${voyageId}/passengers`),
  ]);
  const v = voyages.find((x) => x.id === voyageId);
  $('#app').innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <button class="btn btn-sm" data-action="back">← К рейсам</button>
        <h2>Рейс ${esc(v.id)}</h2>
      </div>
      <div class="usage">
        Пункт назначения: <strong>${esc(v.destination_name)}</strong> ·
        Паром: <strong>${esc(v.ferry_name)}</strong> ·
        Грузы: <strong>${v.cargo_used}/${v.cargo_cells}</strong> ячеек ·
        Машиноместа: <strong>${v.cars_used}/${v.car_spots}</strong>
      </div>
      <div class="panel-head sub">
        <h3>Грузы и автомобили на рейсе</h3>
        <button class="btn btn-primary" data-action="add-passenger">+ Добавить</button>
      </div>
      ${passengers.length === 0 ? '<p class="empty">На рейсе пока нет грузов и автомобилей</p>' : `
      <table class="table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Наименование</th>
            <th>Тип</th>
            <th>Тип автомобиля</th>
            <th>Занимает</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${passengers.map((p) => `
            <tr>
              <td><strong>${esc(p.id)}</strong></td>
              <td>${esc(p.name)}</td>
              <td>${TYPE_LABELS[p.type]}</td>
              <td>${p.type === 'car' ? CAR_TYPE_LABELS[p.carType] : '—'}</td>
              <td>${p.type === 'cargo' ? '1 ячейка' : carSpotsLabel(p.carType)}</td>
              <td class="actions">
                <button class="btn btn-sm" data-action="edit-passenger" data-id="${esc(p.id)}">Изменить</button>
                <button class="btn btn-sm" data-action="transfer-passenger" data-id="${esc(p.id)}">Перенести</button>
                <button class="btn btn-sm btn-danger" data-action="delete-passenger" data-id="${esc(p.id)}">Удалить</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`}
    </div>`;
}

function passengerForm(existing) {
  const isCar = existing ? existing.type === 'car' : false;
  const typeValue = existing ? existing.type : 'cargo';
  const carValue = existing && existing.carType ? existing.carType : 'passenger';
  return `
    <div class="field">
      <label>ID</label>
      <input name="id" required value="${existing ? esc(existing.id) : ''}" ${existing ? 'readonly' : ''} />
      <div class="hint">${existing ? 'ID не редактируется' : 'Строка, уникальная'}</div>
    </div>
    <div class="field">
      <label>Наименование</label>
      <input name="name" required value="${existing ? esc(existing.name) : ''}" />
    </div>
    <div class="field">
      <label>Тип «пассажира»</label>
      <select name="type" onchange="toggleCarType(this)">
        <option value="cargo" ${typeValue === 'cargo' ? 'selected' : ''}>Груз</option>
        <option value="car" ${typeValue === 'car' ? 'selected' : ''}>Автомобиль</option>
      </select>
    </div>
    <div class="field ${isCar ? '' : 'hidden'}" data-cartype-wrap>
      <label>Тип автомобиля</label>
      <select name="carType">
        <option value="passenger" ${carValue === 'passenger' ? 'selected' : ''}>Легковой (1 машиноместо)</option>
        <option value="truck" ${carValue === 'truck' ? 'selected' : ''}>Грузовик (2 машиноместа)</option>
        <option value="tractor" ${carValue === 'tractor' ? 'selected' : ''}>Тягач с прицепом (3 машиноместа)</option>
      </select>
    </div>
    <div class="form-actions">
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
      <button type="submit" class="btn btn-primary">Сохранить</button>
    </div>`;
}

function openPassengerForm(existing) {
  openModal(existing ? 'Изменить груз/автомобиль' : 'Добавить груз/автомобиль', passengerForm(existing), async (data) => {
    const payload = { id: data.id, name: data.name, type: data.type, carType: data.type === 'car' ? data.carType : null };
    if (existing) {
      await api(`/passengers/${existing.id}`, { method: 'PUT', body: payload });
      toast('Параметры обновлены', 'success');
    } else {
      await api(`/voyages/${currentVoyageId}/passengers`, { method: 'POST', body: payload });
      toast('Добавлено на рейс', 'success');
    }
    renderVoyageDetail(currentVoyageId);
  });
}

async function openTransferForm(passengerId) {
  const [voyages, passengers] = await Promise.all([
    api('/voyages'),
    api(`/voyages/${currentVoyageId}/passengers`),
  ]);
  const passenger = passengers.find((p) => p.id === passengerId);
  const others = voyages.filter((v) => v.id !== currentVoyageId);
  const options = others
    .map((v) => `<option value="${esc(v.id)}">${esc(v.id)} — ${esc(v.destination_name)} (${esc(v.ferry_name)})</option>`)
    .join('');

  openModal(`Перенос «${esc(passenger.name)}»`, `
    <div class="usage">Перенос возможен только на рейс с тем же пунктом назначения.</div>
    <div class="field">
      <label>Целевой рейс</label>
      <select name="voyageId" required>
        <option value="">— выберите рейс —</option>
        ${options}
      </select>
    </div>
    <div class="form-actions">
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
      <button type="submit" class="btn btn-primary">Перенести</button>
    </div>`, async (data) => {
    await api(`/passengers/${passengerId}/transfer`, { method: 'POST', body: data });
    toast('Перенесено на другой рейс', 'success');
    renderVoyageDetail(currentVoyageId);
  });
}

// Пункты назначения

async function renderDestinations() {
  const destinations = await api('/destinations');
  $('#app').innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Пункты назначения</h2>
        <button class="btn btn-primary" data-action="add-destination">+ Добавить пункт</button>
      </div>
      ${destinations.length === 0 ? '<p class="empty">Пунктов назначения нет</p>' : `
      <table class="table">
        <thead><tr><th>ID</th><th>Название</th><th></th></tr></thead>
        <tbody>
          ${destinations.map((d) => `
            <tr>
              <td>${d.id}</td>
              <td>${esc(d.name)}</td>
              <td class="actions">
                <button class="btn btn-sm" data-action="edit-destination" data-id="${d.id}" data-name="${esc(d.name)}">Переименовать</button>
                <button class="btn btn-sm btn-danger" data-action="delete-destination" data-id="${d.id}" data-name="${esc(d.name)}">Удалить</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`}
    </div>`;
}

function openDestinationForm(existing) {
  openModal(existing ? 'Переименовать пункт назначения' : 'Добавить пункт назначения', `
    <div class="field">
      <label>Название</label>
      <input name="name" required value="${existing ? esc(existing.name) : ''}" />
    </div>
    <div class="form-actions">
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
      <button type="submit" class="btn btn-primary">Сохранить</button>
    </div>`, async (data) => {
    if (existing) {
      await api(`/destinations/${existing.id}`, { method: 'PUT', body: data });
      toast('Пункт переименован', 'success');
    } else {
      await api('/destinations', { method: 'POST', body: data });
      toast('Пункт добавлен', 'success');
    }
    renderDestinations();
  });
}

// Паромы

async function renderFerries() {
  const ferries = await api('/ferries');
  $('#app').innerHTML = `
    <div class="panel">
      <div class="panel-head">
        <h2>Паромы</h2>
        <button class="btn btn-primary" data-action="add-ferry">+ Добавить паром</button>
      </div>
      ${ferries.length === 0 ? '<p class="empty">Паромов нет</p>' : `
      <table class="table">
        <thead><tr><th>ID</th><th>Наименование</th><th>Машиномест</th><th>Ячеек для грузов</th><th></th></tr></thead>
        <tbody>
          ${ferries.map((f) => `
            <tr>
              <td><strong>${esc(f.id)}</strong></td>
              <td>${esc(f.name)}</td>
              <td>${f.car_spots}</td>
              <td>${f.cargo_cells}</td>
              <td class="actions">
                <button class="btn btn-sm" data-action="edit-ferry" data-id="${esc(f.id)}">Изменить</button>
                <button class="btn btn-sm btn-danger" data-action="delete-ferry" data-id="${esc(f.id)}">Удалить</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>`}
    </div>`;
}

function openFerryForm(existing) {
  openModal(existing ? 'Изменить паром' : 'Добавить паром', `
    <div class="field">
      <label>ID</label>
      <input name="id" required value="${existing ? esc(existing.id) : ''}" ${existing ? 'readonly' : ''} />
    </div>
    <div class="field">
      <label>Наименование</label>
      <input name="name" required value="${existing ? esc(existing.name) : ''}" />
    </div>
    <div class="field">
      <label>Количество машиномест</label>
      <input name="carSpots" type="number" min="0" step="1" required value="${existing ? existing.car_spots : ''}" />
    </div>
    <div class="field">
      <label>Количество ячеек для грузов</label>
      <input name="cargoCells" type="number" min="0" step="1" required value="${existing ? existing.cargo_cells : ''}" />
    </div>
    <div class="form-actions">
      <button type="button" class="btn" onclick="closeModal()">Отмена</button>
      <button type="submit" class="btn btn-primary">Сохранить</button>
    </div>`, async (data) => {
    const payload = { id: data.id, name: data.name, carSpots: Number(data.carSpots), cargoCells: Number(data.cargoCells) };
    if (existing) {
      await api(`/ferries/${existing.id}`, { method: 'PUT', body: payload });
      toast('Паром обновлён', 'success');
    } else {
      await api('/ferries', { method: 'POST', body: payload });
      toast('Паром добавлен', 'success');
    }
    renderFerries();
  });
}

// Профиль

function initial(name) {
  return (name || '?').trim().charAt(0).toUpperCase() || '?';
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

async function loadHeader() {
  try {
    const p = await api('/profile');
    $('#current-user').textContent = p.displayName || p.username;
    const img = $('#header-avatar');
    if (p.avatar) {
      img.src = p.avatar;
      img.classList.remove('hidden');
    } else {
      img.classList.add('hidden');
      img.removeAttribute('src');
    }
  } catch (e) {
    /* ignore */
  }
}

async function renderProfile() {
  const p = await api('/profile');
  $('#app').innerHTML = `
    <div class="panel">
      <div class="panel-head"><h2>Профиль</h2></div>
      <div class="profile-layout">
        <div class="profile-avatar">
          ${p.avatar
            ? `<img src="${esc(p.avatar)}" class="avatar avatar-lg" alt="Аватар" />`
            : `<div class="avatar avatar-lg avatar-placeholder">${esc(initial(p.displayName || p.username))}</div>`}
          <div class="avatar-actions">
            <button class="btn btn-sm" data-action="upload-avatar">Загрузить фото</button>
            ${p.avatar ? '<button class="btn btn-sm btn-danger" data-action="remove-avatar">Удалить</button>' : ''}
          </div>
          <input type="file" id="avatar-file" accept="image/png,image/jpeg,image/gif,image/webp" class="hidden" />
        </div>
        <div class="profile-info">
          <div class="field">
            <label>Логин</label>
            <input value="${esc(p.username)}" readonly />
          </div>
          <div class="field">
            <label>Отображаемое имя</label>
            <input id="display-name" value="${esc(p.displayName)}" placeholder="Как вас отображать" />
          </div>
          <button class="btn btn-primary" data-action="save-profile">Сохранить</button>
        </div>
      </div>

      <hr class="divider" />
      <h3>Смена пароля</h3>
      <form id="password-form" class="profile-password">
        <div class="field">
          <label>Текущий пароль</label>
          <input name="currentPassword" type="password" autocomplete="current-password" required />
        </div>
        <div class="field">
          <label>Новый пароль</label>
          <input name="newPassword" type="password" autocomplete="new-password" minlength="4" required />
        </div>
        <div class="field">
          <label>Повторите новый пароль</label>
          <input name="confirmPassword" type="password" autocomplete="new-password" minlength="4" required />
        </div>
        <button type="submit" class="btn btn-primary">Сменить пароль</button>
      </form>
    </div>`;

  const fileInput = document.getElementById('avatar-file');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast('Файл больше 2 МБ', 'error');
      return;
    }
    try {
      const dataUrl = await readFileAsDataURL(file);
      await api('/profile/avatar', { method: 'POST', body: { dataUrl } });
      toast('Аватар обновлён', 'success');
      renderProfile();
      loadHeader();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    if (d.newPassword !== d.confirmPassword) {
      toast('Пароли не совпадают', 'error');
      return;
    }
    try {
      await api('/profile/password', {
        method: 'PUT',
        body: { currentPassword: d.currentPassword, newPassword: d.newPassword },
      });
      toast('Пароль изменён', 'success');
      e.target.reset();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// Обработка действий (делегирование событий)

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const id = el.dataset.id;

  switch (action) {
    case 'back':
      setView('voyages');
      break;

    // Рейсы
    case 'add-voyage': await openVoyageForm(null); break;
    case 'edit-voyage': {
      const voyages = await api('/voyages');
      const v = voyages.find((x) => x.id === id);
      await openVoyageForm(v);
      break;
    }
    case 'delete-voyage':
      if (confirm(`Удалить рейс ${id} и все его грузы/автомобили?`)) {
        try {
          await api(`/voyages/${id}`, { method: 'DELETE' });
          toast('Рейс удалён', 'success');
          renderVoyages();
        } catch (err) { toast(err.message, 'error'); }
      }
      break;
    case 'open-voyage': await renderVoyageDetail(id); break;

    // Пассажиры
    case 'add-passenger': openPassengerForm(null); break;
    case 'edit-passenger': {
      const passengers = await api(`/voyages/${currentVoyageId}/passengers`);
      const p = passengers.find((x) => x.id === id);
      openPassengerForm(p);
      break;
    }
    case 'transfer-passenger': await openTransferForm(id); break;
    case 'delete-passenger':
      if (confirm(`Удалить груз/автомобиль ${id}?`)) {
        try {
          await api(`/passengers/${id}`, { method: 'DELETE' });
          toast('Удалено', 'success');
          renderVoyageDetail(currentVoyageId);
        } catch (err) { toast(err.message, 'error'); }
      }
      break;

    // Пункты назначения
    case 'add-destination': openDestinationForm(null); break;
    case 'edit-destination':
      openDestinationForm({ id, name: el.dataset.name });
      break;
    case 'delete-destination':
      if (confirm(`Удалить пункт назначения «${el.dataset.name}»?`)) {
        try {
          await api(`/destinations/${id}`, { method: 'DELETE' });
          toast('Пункт удалён', 'success');
          renderDestinations();
        } catch (err) { toast(err.message, 'error'); }
      }
      break;

    // Паромы
    case 'add-ferry': openFerryForm(null); break;
    case 'edit-ferry': {
      const ferries = await api('/ferries');
      const f = ferries.find((x) => x.id === id);
      openFerryForm(f);
      break;
    }
    case 'delete-ferry':
      if (confirm(`Удалить паром ${id}?`)) {
        try {
          await api(`/ferries/${id}`, { method: 'DELETE' });
          toast('Паром удалён', 'success');
          renderFerries();
        } catch (err) { toast(err.message, 'error'); }
      }
      break;

    // Профиль
    case 'save-profile': {
      const displayName = (document.getElementById('display-name').value || '').trim();
      try {
        await api('/profile', { method: 'PUT', body: { displayName } });
        toast('Профиль сохранён', 'success');
        loadHeader();
      } catch (err) { toast(err.message, 'error'); }
      break;
    }
    case 'upload-avatar':
      document.getElementById('avatar-file').click();
      break;
    case 'remove-avatar':
      if (confirm('Удалить аватар?')) {
        try {
          await api('/profile/avatar', { method: 'DELETE' });
          toast('Аватар удалён', 'success');
          renderProfile();
          loadHeader();
        } catch (err) { toast(err.message, 'error'); }
      }
      break;
  }
});

// Вкладки
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => setView(tab.dataset.view));
});

// Закрытие модального окна
$('#modal-close').addEventListener('click', closeModal);
$('#modal-backdrop').addEventListener('click', (e) => {
  if (e.target === $('#modal-backdrop')) closeModal();
});

// Авторизация

function showLogin() {
  $('#login-screen').classList.remove('hidden');
  $('#app-shell').classList.add('hidden');
  $('#login-error').textContent = '';
}

function showApp(username) {
  $('#login-screen').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');
  $('#current-user').textContent = username;
  setView('voyages');
  loadHeader();
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target).entries());
  try {
    const me = await api('/auth/login', { method: 'POST', body: data });
    showApp(me.username);
  } catch (err) {
    $('#login-error').textContent = err.message;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch (e) {
    /* игнорируем ошибку выхода */
  }
  showLogin();
});

// Тема (светлая / тёмная)

function applyThemeIcon() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const btn = $('#theme-toggle');
  if (btn) btn.textContent = dark ? '☀️' : '🌙';
}

function toggleTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = dark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) {}
  applyThemeIcon();
}

$('#theme-toggle').addEventListener('click', toggleTheme);
applyThemeIcon();

// Старт: попытка восстановить сессию.
(async function init() {
  try {
    const me = await api('/auth/me');
    showApp(me.username);
  } catch (e) {
    showLogin();
  }
})();
