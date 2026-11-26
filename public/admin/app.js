import { icon } from '../src/icons.js'
import * as cloud from '../src/supabase.js?v=9'
import { initializePasswordLinks, readPasswordLink } from './recovery.js'
import { renderQrPanel } from './qr.js'
import { bindPushControls } from './push.js'

const passwordLink = cloud.cloudReady && readPasswordLink()
const managerMode = new URLSearchParams(location.search).get('mode') === 'manager'
const existingSession = !passwordLink && cloud.cloudReady && cloud.restoreSession()
const publicGuest = cloud.publicDemoEnabled && !managerMode && !passwordLink && !existingSession
const demo = await cloud.loadLocalManager(publicGuest)
const {
  adminBookings, adminList, adminRpc, adminShop, canManage, changeRow, photoUrl, removePhoto,
  restoreSession, signIn, signOut, updateShop, uploadPhoto,
} = demo ?? cloud

const byId = (id) => document.getElementById(id)
const login = byId('sign-in-panel')
const loginForm = byId('sign-in-form')
const demoEnter = byId('demo-enter')
const panel = byId('manager-panel')
const content = byId('manager-content')
const heading = byId('manager-title')
const actions = byId('section-actions')
const feedback = byId('manager-message')
const logout = byId('sign-out')
const guestLogin = byId('guest-login')
const tabs = {
  bookings: 'Записи',
  hours: 'График работы',
  services: 'Услуги и цены',
  photos: 'Фотографии',
  profile: 'Данные автосервиса',
  qr: 'QR-код для клиентов',
}
const statuses = { new: 'Новая', confirmed: 'Подтверждена', done: 'Выполнена', cancelled: 'Отменена', blocked: 'Заблокировано' }
const serviceIcons = { wrench: 'Инструмент', diagnostics: 'Диагностика', wheel: 'Колесо', oil: 'Масло' }
const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const asTime = (time) => time.slice(0, 5)
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 })
let shop
let active
let weekday
let filterStatus = ''
let view = 0
let busy = false
let services = []
let photos = []

function message(node, text, error = false) {
  node.textContent = text
  node.hidden = !text
  node.toggleAttribute('data-error', error)
}

function describe(error) {
  if (error.code === '23P01') return 'Это время пересекается с уже существующей записью или блокировкой.'
  if (error.message === 'invalid_time') return 'Проверьте время и рабочие часы. Прошедшие интервалы недоступны.'
  if (error.message === 'invalid_contact') return 'Проверьте имя и телефон в международном формате.'
  if (error.message === 'invalid_service') return 'Услуга больше недоступна. Обновите раздел.'
  if (error.status === 403 || error.code === '42501') return 'У этой учётной записи нет доступа к операции.'
  if (error.code === '23514' || error.code === '22P02') return 'Проверьте заполненные поля и сохраните ещё раз.'
  if (!error.status && error.name === 'Error') return error.message
  return 'Не удалось выполнить операцию. Попробуйте ещё раз.'
}

function signedOut(note = '', error = false) {
  view += 1
  active = undefined
  shop = undefined
  weekday = undefined
  filterStatus = ''
  services = []
  photos = []
  content.replaceChildren()
  actions.replaceChildren()
  byId('manager-shop').textContent = 'Car Master'
  login.hidden = false
  panel.hidden = true
  logout.hidden = true
  message(byId('login-message'), note, error)
}

async function showManager() {
  if (!await canManage()) {
    await signOut()
    signedOut('Для этой учётной записи не назначен доступ к автосервису.', true)
    return
  }
  shop = await adminShop()
  if (!shop) throw new Error('Автосервис не найден.')
  byId('manager-shop').textContent = shop.name
  const requestedDay = new URLSearchParams(location.search).get('date')
  weekday = requestedDay && /^\d{4}-\d{2}-\d{2}$/.test(requestedDay) && Number.isFinite(Date.parse(requestedDay)) ? requestedDay : shopToday()
  if (!demo) bindPushControls(byId('manager-push'))
  login.hidden = true
  panel.hidden = false
  logout.hidden = false
  await selectTab('bookings')
}

function shopToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: shop.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function options(entries, selected) {
  return entries.map(([value, name]) => `<option value="${safe(value)}" ${value === selected ? 'selected' : ''}>${safe(name)}</option>`).join('')
}

const button = (label, action, extra = '', primary = false) =>
  `<button class="button ${primary ? 'button-primary' : 'button-outline'}" type="button" data-action="${action}" ${extra}>${label}</button>`
const submitButton = (label = 'Сохранить') => `<button class="button button-primary" type="submit">${label}</button>`
const textField = (name, label, value = '', attributes = '') =>
  `<label>${label}<input class="field" name="${name}" value="${safe(value)}" ${attributes}></label>`
const noteField = (name, label, value = '', max = 500) =>
  `<label>${label}<textarea class="field" name="${name}" rows="3" maxlength="${max}">${safe(value)}</textarea></label>`
const empty = (text) => `<p class="manager-empty">${text}</p>`

function startControls() {
  actions.innerHTML = button('Закрыть время', 'block') + button('Добавить запись', 'manual', '', true)
}

function renderBookingFilters() {
  content.innerHTML = `
    <div class="manager-card"><div class="manager-filter">
      <label>Дата<input class="field" type="date" name="booking-date" value="${safe(weekday)}"></label>
      <label>Статус<select class="field" name="booking-status">${options([['', 'Все статусы'], ...Object.entries(statuses)], filterStatus)}</select></label>
      ${button('Обновить записи', 'refresh-bookings')}
    </div></div>
    <div id="entry-editor"></div>
    <div id="manager-records" class="manager-records">${empty('Загружаем записи…')}</div>`
}

async function loadBookings(current) {
  const records = byId('manager-records')
  records.innerHTML = empty('Загружаем записи…')
  let rows
  try {
    rows = await adminBookings(weekday, filterStatus)
  } catch (error) {
    if (current !== view || records !== byId('manager-records')) return
    records.innerHTML = empty('Записи не загрузились. Нажмите «Обновить записи».')
    await showError(error)
    return
  }
  if (current !== view || records !== byId('manager-records')) return
  if (!rows.length) {
    records.innerHTML = empty('На эту дату записей с выбранным статусом нет.')
    return
  }
  records.innerHTML = rows.map((row) => {
    const interval = `${row.starts_at.slice(11, 16)}–${row.ends_at.endsWith('T00:00:00') ? '00:00' : row.ends_at.slice(11, 16)}`
    const state = row.source === 'block'
      ? (row.status === 'blocked' ? button('Открыть время', 'unblock', `data-id="${safe(row.id)}"`) : '')
      : `<label>Статус <select class="field" data-status="${safe(row.id)}">${options(Object.entries(statuses).filter(([key]) => key !== 'blocked'), row.status)}</select></label>`
    return `<article class="manager-card">
      <div><span class="manager-badge" data-status="${safe(row.status)}">${statuses[row.status]}</span><h2>${interval} · ${safe(row.service_title)}</h2>
      ${row.customer_name ? `<p>${safe(row.customer_name)}${row.phone ? ` · <a href="tel:${safe(row.phone)}">${safe(row.phone)}</a>` : ''}</p>` : ''}
      ${row.car ? `<p>${safe(row.car)}</p>` : ''}${row.note ? `<p>${safe(row.note)}</p>` : ''}</div>${state}
    </article>`
  }).join('')
}

async function renderEntry(kind) {
  const editor = byId('entry-editor')
  if (kind === 'manual') services = await adminList('shop_services', { active: 'eq.true', order: 'sort_order,title' })
  if (editor !== byId('entry-editor')) return
  if (kind === 'manual' && !services.length) {
    message(feedback, 'Сначала добавьте доступную услугу в разделе «Услуги».', true)
    return
  }
  const manual = kind === 'manual'
  const metadata = manual
    ? `<label>Услуга<select class="field" name="service" required>${options(services.map((item) => [item.id, `${item.title} · ${item.minutes} мин`]))}</select></label>
      <div class="manager-columns">${textField('customer', 'Имя клиента', '', 'required minlength="2" maxlength="80"')}${textField('phone', 'Телефон', '', 'type="tel" required maxlength="24" placeholder="+7 999 000-00-00"')}</div>`
    : textField('minutes', 'Длительность, мин', shop.slot_minutes, 'type="number" required min="5" max="1440"')
  const time = Date.parse(weekday) < Date.parse(shopToday()) ? shopToday() : weekday
  editor.innerHTML = `<form class="manager-card manager-form" data-form="${kind}">
    <h2>${manual ? 'Запись от менеджера' : 'Закрыть время для записи'}</h2>
    <div class="manager-columns">${textField('day', 'Дата', time, `type="date" required min="${shopToday()}"`)}${textField('time', 'Начало', asTime(shop.opens), 'type="time" required')}</div>
    ${metadata}${noteField('note', 'Комментарий')}
    <div class="manager-actions">${submitButton(manual ? 'Добавить запись' : 'Заблокировать')}${button('Отмена', 'cancel-entry')}</div>
  </form>`
  editor.querySelector('input').focus()
}

function renderHours() {
  const alwaysOpen = asTime(shop.opens) === '00:00' && asTime(shop.closes) === '24:00' && shop.workdays.length === 7
  content.innerHTML = `<form class="manager-card manager-form" data-form="hours">
    <label class="consent"><input name="always-open" type="checkbox" ${alwaysOpen ? 'checked' : ''}>Круглосуточно, без выходных</label>
    <fieldset class="manager-custom-hours" data-custom-hours>
    <fieldset class="manager-days"><legend>Рабочие дни</legend>
      ${[['Пн', 1], ['Вт', 2], ['Ср', 3], ['Чт', 4], ['Пт', 5], ['Сб', 6], ['Вс', 0]].map(([day, value]) =>
        `<label><input name="workdays" type="checkbox" value="${value}" ${shop.workdays.includes(value) ? 'checked' : ''}>${day}</label>`).join('')}
    </fieldset>
    <div class="manager-columns">${textField('opens', 'Открытие', asTime(shop.opens), 'type="time" required')}${textField('closes', 'Закрытие', asTime(shop.closes) === '24:00' ? '00:00' : asTime(shop.closes), 'type="time" required')}</div>
    <p class="manager-note">Закрытие в 00:00 означает конец рабочего дня.</p>
    </fieldset>
    <div class="manager-columns"><label>Шаг записи<select class="field" name="slot_minutes">${options([[15, '15 минут'], [30, '30 минут'], [60, '60 минут']], shop.slot_minutes)}</select></label>
    ${textField('advance_days', 'Запись вперёд, дней', shop.advance_days, 'type="number" min="1" max="90" required')}</div>
    <p class="manager-note">Часовой пояс: ${safe(shop.timezone)}. Изменения действуют на свободное время. Созданные записи остаются в календаре.</p>
    ${submitButton()}
  </form>`
  const toggle = content.querySelector('[name=always-open]')
  const custom = content.querySelector('[data-custom-hours]')
  const sync = () => { custom.hidden = custom.disabled = toggle.checked }
  toggle.addEventListener('change', sync)
  sync()
}

function renderProfile() {
  content.innerHTML = `<form class="manager-card manager-form" data-form="profile">
    ${textField('name', 'Название', shop.name, 'required maxlength="100"')}
    ${noteField('description', 'Описание', shop.description)}
    ${textField('address', 'Адрес', shop.address, 'maxlength="250"')}
    ${textField('map_query', 'Адрес для поиска на карте', shop.map_query, 'maxlength="250" placeholder="По умолчанию используется адрес выше"')}
    <div class="manager-columns">${textField('phone', 'Телефон', shop.phone, 'type="tel" maxlength="24" placeholder="+7 999 000-00-00"')}
    ${textField('messenger', 'Ссылка на мессенджер', shop.messenger, 'type="url" maxlength="250" placeholder="https://…"')}</div>
    ${submitButton()}
  </form>`
}

async function renderServices(current) {
  actions.innerHTML = button('Добавить услугу', 'new-service', '', true)
  const result = await adminList('shop_services', { order: 'sort_order,title' })
  if (current !== view) return
  services = result
  content.innerHTML = `<div id="service-editor"></div><div class="manager-records">${services.map((item) => `
    <article class="manager-card"><div><h2>${safe(item.title)}</h2>
    <p>${item.price > 0 ? money.format(item.price) : 'После осмотра'} · ${item.minutes} мин · ${item.active ? 'На витрине' : 'Скрыта'}</p>
    ${item.description ? `<p>${safe(item.description)}</p>` : ''}</div>
    <div class="manager-actions">${button('Изменить', 'edit-service', `data-id="${safe(item.id)}"`)}
    ${button('Удалить', 'delete-service', `data-id="${safe(item.id)}"`)}</div></article>
  `).join('') || empty('Добавьте первую услугу для записи.')}</div>`
}

function serviceEditor(item) {
  const editor = byId('service-editor')
  if (!editor) return
  editor.innerHTML = `<form class="manager-card manager-form" data-form="service" data-id="${safe(item?.id)}">
    <h2>${item ? 'Изменить услугу' : 'Новая услуга'}</h2>
    ${textField('title', 'Название', item?.title, 'required maxlength="100"')}
    ${noteField('description', 'Описание', item?.description)}
    <div class="manager-columns">${textField('price', 'Цена, ₽ (0 — после осмотра)', item?.price ?? 0, 'type="number" min="0" max="10000000" required')}
    ${textField('minutes', 'Длительность, мин', item?.minutes ?? 30, 'type="number" min="5" max="720" required')}</div>
    <div class="manager-columns"><label>Иконка<select class="field" name="icon">${options(Object.entries(serviceIcons), item?.icon ?? 'wrench')}</select></label>
    ${textField('sort_order', 'Порядок на витрине', item?.sort_order ?? 0, 'type="number" min="0" max="10000" required')}</div>
    <label class="manager-check"><input type="checkbox" name="active" ${(item?.active ?? true) ? 'checked' : ''}> Показывать на витрине</label>
    <div class="manager-actions">${submitButton()}${button('Отмена', 'cancel-service')}</div>
  </form>`
  editor.querySelector('input').focus()
}

async function renderPhotos(current) {
  const result = await adminList('shop_photos', { order: 'created_at.desc' })
  if (current !== view) return
  photos = result
  content.innerHTML = `
    <form class="manager-card manager-form" data-form="photo">
      <div class="manager-columns">
        <label>Фото<input class="field" name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label>
        ${textField('title', 'Подпись к фото', '', 'required maxlength="100"')}
      </div>
      <p class="manager-note">JPG, PNG или WebP до 5 МБ. Последнее добавленное фото используется на первом экране.</p>
      ${submitButton('Загрузить фото')}
    </form>
    <div class="manager-photos">${photos.map((item, index) =>
      `<article class="manager-card manager-photo"><img src="${safe(photoUrl(item.path))}" alt="${safe(item.title)}" loading="lazy">
      ${index === 0 ? '<span class="manager-badge">Обложка</span>' : ''}<h2>${safe(item.title)}</h2>
      ${button('Удалить', 'delete-photo', `data-id="${safe(item.id)}"`)}</article>`).join('') || empty('Добавьте фотографии вашего автосервиса.')}</div>`
}

async function selectTab(tab, focus = false) {
  if (!shop) return
  const current = ++view
  active = tab
  heading.textContent = tabs[tab]
  message(feedback, '')
  actions.replaceChildren()
  content.innerHTML = empty('Загружаем…')
  for (const control of panel.querySelectorAll('[data-tab]')) {
    if (control.dataset.tab === tab) control.setAttribute('aria-current', 'page')
    else control.removeAttribute('aria-current')
  }
  if (focus) heading.focus()
  try {
    if (tab === 'bookings') {
      startControls()
      renderBookingFilters()
      await loadBookings(current)
    }
    if (tab === 'hours') renderHours()
    if (tab === 'profile') renderProfile()
    if (tab === 'services') await renderServices(current)
    if (tab === 'photos') await renderPhotos(current)
    if (tab === 'qr') renderQrPanel(content)
  } catch (error) {
    if (current !== view) return
    content.replaceChildren()
    await showError(error)
  }
}

async function showError(error) {
  if (error.status === 401) {
    await signOut()
    signedOut('Сессия завершилась. Войдите снова.')
  } else {
    message(feedback, describe(error), true)
  }
}

async function operate(control, action) {
  if (busy || !shop) return
  busy = true
  const current = view
  const tab = active
  control.disabled = true
  message(feedback, '')
  try {
    const result = await action()
    if (typeof result === 'string' && current === view) {
      await selectTab(tab)
      if (active === tab) message(feedback, result)
    }
  } catch (error) {
    if (current === view) await showError(error)
  } finally {
    busy = false
    control.disabled = false
  }
}

const normalizePhone = (value) => {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 10) return '+7' + digits
  if (digits.length === 11 && digits.startsWith('8') && !value.startsWith('+')) return '+7' + digits.slice(1)
  return digits ? '+' + digits : ''
}

panel.addEventListener('submit', (event) => {
  event.preventDefault()
  const form = event.target
  const values = new FormData(form)
  const value = (name) => String(values.get(name) ?? '').trim()
  operate(form.querySelector('button[type="submit"]'), async () => {
    switch (form.dataset.form) {
      case 'hours': {
        const alwaysOpen = values.has('always-open')
        const opens = alwaysOpen ? '00:00' : value('opens')
        const closes = alwaysOpen || value('closes') === '00:00' ? '24:00' : value('closes')
        if (opens >= closes) throw new Error('Время закрытия должно быть позже открытия.')
        shop = await updateShop({
          workdays: alwaysOpen ? [0, 1, 2, 3, 4, 5, 6] : values.getAll('workdays').map(Number), opens, closes,
          slot_minutes: Number(value('slot_minutes')), advance_days: Number(value('advance_days')),
        })
        return 'График сохранён.'
      }
      case 'profile':
        shop = await updateShop({
          name: value('name'), description: value('description'), address: value('address'), map_query: value('map_query'),
          phone: normalizePhone(value('phone')), messenger: value('messenger'),
        })
        byId('manager-shop').textContent = shop.name
        return 'Данные автосервиса сохранены.'
      case 'service':
        await changeRow('shop_services', form.dataset.id, {
          title: value('title'), description: value('description'), price: Number(value('price')), minutes: Number(value('minutes')),
          icon: value('icon'), sort_order: Number(value('sort_order')), active: values.has('active'),
        })
        return 'Услуга сохранена.'
      case 'photo':
        if (!value('title')) throw new Error('Добавьте подпись к фотографии.')
        await uploadPhoto(values.get('file'), value('title'))
        return 'Фотография загружена.'
      case 'block':
      case 'manual': {
        const block = form.dataset.form === 'block'
        await adminRpc('motorbox_manager_entry', {
          p_day: value('day'), p_time: value('time'), p_minutes: block ? Number(value('minutes')) : null,
          p_service: block ? null : value('service'), p_name: value('customer'),
          p_phone: normalizePhone(value('phone')), p_note: value('note'),
        })
        weekday = value('day')
        filterStatus = ''
        return block ? 'Время закрыто для онлайн-записи.' : 'Запись добавлена.'
      }
    }
  })
})

panel.addEventListener('click', ({ target }) => {
  const control = target.closest('button')
  if (!control || busy) return
  if (control.dataset.tab) {
    selectTab(control.dataset.tab, true)
    return
  }
  const id = control.dataset.id
  switch (control.dataset.action) {
    case 'refresh-bookings':
      message(feedback, '')
      loadBookings(++view)
      break
    case 'block':
    case 'manual':
      operate(control, () => renderEntry(control.dataset.action))
      break
    case 'cancel-entry':
      byId('entry-editor').replaceChildren()
      break
    case 'new-service':
      serviceEditor()
      break
    case 'edit-service':
      serviceEditor(services.find((item) => item.id === id))
      break
    case 'cancel-service':
      byId('service-editor').replaceChildren()
      break
    case 'delete-service':
      if (window.confirm('Удалить услугу из каталога? Созданные записи останутся в календаре.')) {
        operate(control, async () => {
          await changeRow('shop_services', id)
          return 'Услуга удалена.'
        })
      }
      break
    case 'delete-photo':
      if (window.confirm('Удалить фотографию с витрины?')) {
        operate(control, async () => await removePhoto(photos.find((item) => item.id === id))
          ? 'Фотография удалена.'
          : 'Фото снято с витрины. Не удалось удалить файл из хранилища.')
      }
      break
    case 'unblock':
      operate(control, async () => {
        await adminRpc('motorbox_update_status', { p_booking: id, p_status: 'cancelled' })
        return 'Блокировка снята.'
      })
      break
  }
})

panel.addEventListener('change', ({ target }) => {
  if (busy) {
    if (target.name === 'booking-date') target.value = weekday
    if (target.name === 'booking-status') target.value = filterStatus
    if (target.dataset.status) target.value = target.querySelector('option[selected]').value
    return
  }
  if (target.name === 'booking-date' || target.name === 'booking-status') {
    if (target.name === 'booking-date' && !target.value) {
      target.value = weekday
      return
    }
    if (target.name === 'booking-date') weekday = target.value
    else filterStatus = target.value
    message(feedback, '')
    loadBookings(++view)
  }
  if (target.dataset.status) {
    const previous = target.querySelector('option[selected]').value
    const status = target.value
    target.value = previous
    operate(target, async () => {
      await adminRpc('motorbox_update_status', { p_booking: target.dataset.status, p_status: status })
      return 'Статус изменён.'
    })
  }
})

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!cloud.cloudReady || busy) return
  busy = true
  const control = loginForm.querySelector('button')
  const recover = byId('recover-open')
  control.disabled = true
  recover.disabled = true
  message(byId('login-message'), 'Проверяем вход…')
  try {
    await signIn(loginForm.elements.email.value.trim(), loginForm.elements.password.value)
    loginForm.reset()
    await showManager()
  } catch (error) {
    loginForm.elements.password.value = ''
    if (error.code === 'invalid_credentials' || error.status === 400) {
      message(byId('login-message'), 'Проверьте почту и пароль.', true)
    } else {
      message(byId('login-message'), 'Не удалось войти. Попробуйте ещё раз.', true)
    }
  } finally {
    busy = false
    control.disabled = false
    recover.disabled = false
  }
})

logout.addEventListener('click', async () => {
  if (busy) return
  const leaving = signOut()
  signedOut(demo ? 'Вы вышли из демокабинета.' : 'Вы вышли из кабинета.')
  await leaving
})

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon)

if (demo) {
  loginForm.hidden = true
  guestLogin.hidden = !publicGuest || !cloud.cloudReady
  demoEnter.hidden = false
  byId('demo-notice').hidden = false
  byId('login-title').textContent = 'Демо-кабинет'
  byId('login-description').textContent = 'Посмотрите заявки, измените цену или попробуйте закрыть время в расписании.'
  if (publicGuest) {
    byId('manager-storefront').href = '/?demo=1'
    byId('manager-storefront').textContent = 'Витрина демо'
    byId('demo-notice').textContent = 'Пробные настройки и заявки сохраняются в этом браузере. Для проверки откройте «Витрина демо» и используйте вымышленные контакты.'
  }
  signedOut()
  demoEnter.addEventListener('click', async () => {
    demoEnter.disabled = true
    try {
      await signIn(publicGuest)
      await showManager()
    } catch {
      await signOut()
      signedOut('Не удалось открыть демо. Разрешите сохранение данных для этого сайта и попробуйте ещё раз.', true)
    } finally {
      demoEnter.disabled = false
    }
  })
  try {
    if (restoreSession()) await showManager()
  } catch {
    signedOut('Не удалось восстановить сеанс демо.', true)
  }
} else if (!cloud.cloudReady) {
  for (const item of loginForm.elements) item.disabled = true
  signedOut('Кабинет готов к подключению. Для входа нужно настроить проект Supabase и создать учётную запись менеджера.')
} else if (!initializePasswordLinks(message, passwordLink) && existingSession) {
  loginForm.hidden = true
  message(byId('login-message'), 'Проверяем вход…')
  showManager().catch(async (error) => {
    if (error.status === 401) {
      await signOut()
      signedOut('Сессия завершилась. Войдите снова.')
    } else {
      signedOut('Не удалось открыть кабинет. Повторите вход.', true)
    }
  }).finally(() => { loginForm.hidden = false })
}
