import { services, shop } from './config.js'
import { dateLabel, firstWorkday, getTimes, isWorkday, limit, plusDays, reserveTime, slotDate, today } from './availability.js'
import { icon } from './icons.js'
import { mountCaptcha, removeCaptcha } from './captcha.js'
import { sendBooking } from './supabase.js'

const formatMoney = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
export const priceLabel = (value) => value > 0 ? `от ${formatMoney.format(value)} ₽` : 'После осмотра'
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))

const dialog = document.querySelector('#booking-dialog')
const title = document.querySelector('#booking-title')
const count = document.querySelector('#booking-count')
const content = document.querySelector('#booking-content')
const indicator = document.querySelector('#booking-steps')
const steps = ['Услуга', 'Время', 'Контакты', 'Готово']
const titles = ['Выберите услугу', 'Дата и время', 'Контактные данные', 'Запись подтверждена']
let state
let rendering = 0

function newState(service) {
  return { service, day: firstWorkday(), time: '', step: service ? 1 : 0, fields: {}, busy: false, error: '' }
}

export function openBooking(serviceId) {
  if (dialog.open || !shop.bookingEnabled) return
  state = newState(services.find((service) => service.id === serviceId))
  render()
  dialog.showModal()
  title.focus()
}

dialog.addEventListener('close', () => {
  removeCaptcha(state?.captcha)
  rendering += 1
  state = undefined
  content.replaceChildren()
})

function goTo(step) {
  state.step = step
  state.error = ''
  render(true)
}

function render(focus = false) {
  removeCaptcha(state.captcha)
  state.captcha = undefined
  state.proof = ''
  const { step } = state
  const current = ++rendering
  title.textContent = titles[step]
  count.textContent = `Шаг ${step + 1} из ${steps.length}`
  indicator.innerHTML = steps.map((text, index) =>
    `<li ${index === step ? 'aria-current="step"' : ''} ${index < step ? 'data-completed' : ''}>${text}</li>`,
  ).join('')

  if (step === 0) renderServices()
  if (step === 1) renderSchedule(current)
  if (step === 2) renderContacts()
  if (step === 3) renderConfirmation()
  if (focus) {
    dialog.scrollTop = 0
    title.focus()
  }
}

function renderServices() {
  content.innerHTML = `<div class="book-options">${services.map((service) => `
    <button class="choice service-choice" type="button" data-service="${escape(service.id)}">
      <span><strong>${escape(service.title)}</strong><small>${service.minutes} мин</small></span>
      <span>${priceLabel(service.price)}</span>
    </button>`).join('')}</div>`
}

function renderSchedule(current) {
  const { service, day, error } = state
  const start = day < plusDays(today(), 7) ? today() : day
  const days = []
  for (let offset = 0; offset < 7 && plusDays(start, offset) <= limit(); offset += 1) {
    const date = plusDays(start, offset)
    days.push(`<button class="choice" type="button" data-day="${date}" aria-label="${dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}" aria-pressed="${date === day}" ${isWorkday(date) ? '' : 'disabled'}><small>${dateLabel(date, { weekday: 'short' })}</small>${Number(date.slice(-2))}</button>`)
  }
  content.innerHTML = `
    <p class="step-description schedule-service"><strong>${escape(service.title)}</strong><span>${priceLabel(service.price)}</span></p>
    <div class="date-grid" aria-label="Ближайшие даты">${days.join('')}</div>
    <div class="date-heading"><label for="booking-day">Другая дата</label><input class="field" id="booking-day" type="date" min="${today()}" max="${limit()}" value="${day}"></div>
    <h3 class="slot-label">Свободное время</h3>
    <div id="booking-times"><p class="step-description" role="status">Загружаем время…</p></div>
    <p class="form-error" id="schedule-error" role="alert">${escape(error)}</p>
    <div class="step-actions"><button class="button button-outline" type="button" data-back>Назад</button><button class="button button-primary" type="button" data-next disabled>К контактам</button></div>`

  getTimes(day, service).then((times) => {
    if (current !== rendering) return
    const timesNode = content.querySelector('#booking-times')
    if (!times.includes(state.time)) state.time = ''
    if (!times.length) {
      timesNode.innerHTML = '<p class="step-description" role="status">На эту дату свободного времени нет. Выберите другой день.</p>'
      return
    }
    timesNode.innerHTML = `<div class="time-grid">${times.map((time) =>
      `<button class="choice" type="button" data-time="${time}" aria-pressed="${time === state.time}">${time}</button>`,
    ).join('')}</div>`
    content.querySelector('[data-next]').disabled = !state.time
  }).catch(() => {
    if (current !== rendering) return
    content.querySelector('#booking-times').innerHTML = shop.cloud
      ? '<p class="form-error" role="alert">Расписание недоступно. Проверьте подключение и выберите дату снова.</p>'
      : '<p class="form-error" role="alert">Браузер не открыл хранилище расписания. Повторите попытку в обычной вкладке.</p>'
  })
}

function selectDay(day) {
  if (!day || day < today() || day > limit()) return
  state.day = day
  state.time = ''
  state.error = ''
  const usedCalendar = document.activeElement?.id === 'booking-day'
  render()
  const dayButton = content.querySelector(`[data-day="${day}"]:not(:disabled)`)
  const nextFocus = usedCalendar || !dayButton ? content.querySelector('#booking-day') : dayButton
  nextFocus.focus({ preventScroll: true })
}

function phoneDigits(value) {
  const text = value.trim()
  if (!/^\+?[\d\s().-]*$/.test(text)) return null
  const digits = text.replace(/\D/g, '')
  const international = text.startsWith('+')
  if (international && digits && !digits.startsWith('7')) return null
  const local = international || (digits.length === 11 && /^[78]/.test(digits)) ? digits.slice(1) : digits
  return local.length <= 10 ? local : null
}

function maskPhone(value) {
  const digits = phoneDigits(value)
  if (!digits || /^[78]\d{0,9}$/.test(value.trim())) return value
  let result = `+7 (${digits.slice(0, 3)}`
  if (digits.length >= 3) result += ')'
  if (digits.length > 3) result += ` ${digits.slice(3, 6)}`
  if (digits.length > 6) result += `-${digits.slice(6, 8)}`
  if (digits.length > 8) result += `-${digits.slice(8, 10)}`
  return result
}

function renderContacts() {
  const { fields, service, day, time } = state
  const date = dateLabel(day, { day: 'numeric', month: 'long' })
  content.innerHTML = `
    <p class="step-description">${escape(service.title)} · ${date}, ${time}</p>
    <form class="contact-form">
      <label>Имя<input class="field" name="name" type="text" autocomplete="name" required maxlength="80" value="${escape(fields.name ?? '')}"></label>
      <label>Телефон<input class="field" name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="+7 (___) ___-__-__" required value="${escape(fields.phone ?? '')}"></label>
      <label>Марка и модель авто <small>Необязательно</small><input class="field" name="car" type="text" placeholder="Например, Lada Vesta" maxlength="80" value="${escape(fields.car ?? '')}"></label>
      <label>Комментарий <small>Необязательно</small><textarea class="field" name="comment" rows="2" maxlength="500">${escape(fields.comment ?? '')}</textarea></label>
      <label class="consent"><input type="checkbox" name="consent" required ${fields.consent ? 'checked' : ''}><span>Даю <a href="./consent.html" target="_blank" rel="noopener">согласие на обработку персональных данных</a> для записи и связи со мной.</span></label>
      ${shop.cloud ? '<label hidden>Ваш сайт<input type="text" name="website" autocomplete="off" tabindex="-1"></label><div id="booking-captcha"></div><p id="booking-captcha-status" class="form-error" role="status"></p><button class="button button-outline" type="button" data-captcha-retry hidden>Повторить проверку</button>' : ''}
      <p class="form-error" role="alert"></p>
      <div class="step-actions"><button class="button button-outline" type="button" data-back>Назад</button><button class="button button-primary" type="submit" ${shop.cloud ? 'disabled' : ''}>Подтвердить запись</button></div>
    </form>`
  if (shop.cloud) showCaptcha()
}

async function showCaptcha() {
  const container = content.querySelector('#booking-captcha')
  const form = container.closest('form')
  const retry = form.querySelector('[data-captcha-retry]')
  const submit = form.querySelector('[type="submit"]')
  const status = form.querySelector('#booking-captcha-status')
  const active = state
  const attempt = Symbol()
  const isCurrent = () => state === active && active.captchaAttempt === attempt && container.isConnected
  active.captchaAttempt = attempt
  if (active.captcha) removeCaptcha(active.captcha)
  active.captcha = undefined
  active.proof = ''
  retry.hidden = true
  container.hidden = false
  submit.disabled = true
  status.textContent = 'Подготавливаем форму…'

  const timer = setTimeout(() => fail('Проверка не завершилась. Нажмите «Повторить проверку».'), 25_000)
  function fail(text, retryable = true) {
    clearTimeout(timer)
    if (!isCurrent()) return
    active.proof = ''
    retry.hidden = !retryable
    container.hidden = !retryable
    submit.disabled = true
    status.textContent = text
  }
  const widget = await mountCaptcha(container, (token) => {
    clearTimeout(timer)
    if (!isCurrent()) return
    active.proof = token
    status.textContent = ''
    retry.hidden = true
    submit.disabled = active.busy
  }, (code) => {
    if (['110200', '400021'].includes(String(code))) {
      fail('Онлайн-запись недоступна по этому адресу. Откройте официальный сайт Car Master.', false)
    } else if (['110100', '110110', '400020', '400070'].includes(String(code))) {
      fail('Онлайн-запись временно недоступна. Свяжитесь с автосервисом.', false)
    } else {
      fail('Не удалось пройти проверку. Попробуйте ещё раз.')
    }
  })
  if (isCurrent()) active.captcha = widget
  else removeCaptcha(widget)
}

function renderConfirmation() {
  const { service, day, time } = state
  content.innerHTML = `
    <span class="confirmation-icon">${icon('check')}</span>
    <p class="step-description">${shop.cloud
      ? 'Запись добавлена в расписание автосервиса.'
      : (shop.guest ? 'Пробная заявка появилась в демо-кабинете на этом устройстве.' : 'Пробная запись сохранена в этом браузере. Контакты не сохраняются.')}</p>
    <dl class="confirmation-details">
      <div><dt>Услуга</dt><dd>${escape(service.title)}</dd></div>
      <div><dt>Дата и время</dt><dd>${dateLabel(day, { day: 'numeric', month: 'long' })}, ${time}</dd></div>
      <div><dt>Место</dt><dd>${escape(shop.location)}</dd></div>
    </dl>
    <div class="step-actions"><button class="button button-primary" type="button" data-calendar>${icon('calendar')} В календарь</button><button class="button button-outline" type="button" data-close>На главную</button></div>`
}

const icsDate = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
const icsText = (value) => value.replace(/\\/g, '\\\\').replace(/\r\n|[\r\n]/g, '\\n').replace(/([,;])/g, '\\$1')
const calendarEncoder = new TextEncoder()

function foldCalendarLine(line) {
  let bytes = 0
  let result = ''
  for (const character of line) {
    const size = calendarEncoder.encode(character).length
    if (bytes + size > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += character
    bytes += size
  }
  return result
}

function downloadCalendar() {
  const { service, day, time } = state
  const start = slotDate(day, time)
  const end = new Date(start.getTime() + service.minutes * 60_000)
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Car Master//Booking//RU', 'BEGIN:VEVENT',
    `UID:${state.bookingId ?? (day + '-' + time.replace(':', ''))}@car-master-booking`,
    `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(service.title)}`, `LOCATION:${icsText(shop.location)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Запись в Car Master',
    'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ]
  const url = URL.createObjectURL(new Blob([lines.map(foldCalendarLine).join('\r\n')], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'car-master-booking.ics'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

content.addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (!button || !state || state.busy) return
  if (button.hasAttribute('data-service')) {
    state.service = services.find((service) => service.id === button.dataset.service)
    state.time = ''
    goTo(1)
  }
  if (button.hasAttribute('data-day')) selectDay(button.dataset.day)
  if (button.hasAttribute('data-time')) {
    state.time = button.dataset.time
    content.querySelector('#schedule-error').textContent = ''
    for (const choice of content.querySelectorAll('[data-time]')) choice.setAttribute('aria-pressed', String(choice === button))
    content.querySelector('[data-next]').disabled = false
  }
  if (button.hasAttribute('data-next') && state.time) goTo(2)
  if (button.hasAttribute('data-back')) goTo(state.step - 1)
  if (button.hasAttribute('data-calendar')) downloadCalendar()
  if (button.hasAttribute('data-captcha-retry')) showCaptcha()
})

content.addEventListener('change', ({ target }) => {
  if (target.id === 'booking-day') {
    if (target.value && target.checkValidity()) selectDay(target.value)
    else target.value = state.day
  }
  if (target.name === 'consent') state.fields.consent = target.checked
})

content.addEventListener('input', ({ target, inputType }) => {
  if (!target.name || target.name === 'consent') return
  if (target.name === 'phone') {
    let { value } = target
    if (inputType === 'deleteContentBackward' && state.fields.phone === `${value})`) value = value.slice(0, -1)
    target.value = maskPhone(value)
  }
  target.setCustomValidity('')
  state.fields[target.name] = target.value
})

function bookingErrorMessage(error) {
  switch (error.code) {
    case 'verification_failed': return 'Сервер отклонил проверку. Пройдите её ещё раз.'
    case 'verification_unavailable': return 'Сервис проверки временно недоступен. Попробуйте позже.'
    case 'invalid_form': return 'Сервер не принял данные формы. Проверьте имя и телефон и попробуйте снова.'
    case 'setup_required': return 'Онлайн-запись настраивается. Попробуйте позже.'
    case 'booking_unavailable': return 'Сервер записи временно недоступен. Проверьте расписание перед повторной попыткой.'
    default:
      if (!error.status) return 'Не удалось связаться с сервером записи. Проверьте соединение и попробуйте ещё раз.'
      return 'Сервер не подтвердил запись. Код ответа: ' + error.status + '.'
  }
}

content.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!state || state.busy || (shop.cloud && !state.proof)) return
  const form = event.target
  const name = form.elements.namedItem('name')
  const phone = form.elements.namedItem('phone')
  const number = phoneDigits(phone.value)
  name.setCustomValidity(name.value.trim().length >= 2 ? '' : 'Укажите имя, минимум 2 символа.')
  phone.setCustomValidity(number?.length === 10 ? '' : 'Введите российский номер из 10 цифр после +7.')
  if (!form.reportValidity()) return

  const active = state
  const submit = form.querySelector('[type="submit"]')
  const close = dialog.querySelector('[data-close]')
  active.busy = true
  submit.disabled = true
  close.disabled = true
  const bookingError = form.querySelector('[role="alert"]')
  bookingError.textContent = ''
  try {
    let reserved
    if (shop.cloud) {
      const data = new FormData(form)
      const campaign = new URLSearchParams(window.location.search)
      const utm = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']
        .filter((key) => campaign.has(key)).map((key) => [key, campaign.get(key).slice(0, 150)]))
      try {
        const saved = await sendBooking({
          serviceId: active.service.id, day: active.day, time: active.time,
          name: name.value.trim(), phone: '+7' + number,
          car: data.get('car').trim(), note: data.get('comment').trim(), consent: data.has('consent'),
          website: data.get('website'), page: window.location.pathname, utm, proof: active.proof,
        })
        active.bookingId = saved.id
        reserved = true
      } catch (error) {
        if (error.status !== 409) throw error
        reserved = false
      }
    } else {
      const contacts = shop.guest ? {
        name: name.value.trim(), phone: '+7' + number,
        car: form.elements.car.value.trim(), note: form.elements.comment.value.trim(),
      } : undefined
      reserved = await reserveTime(active.day, active.time, active.service, contacts)
    }
    if (state !== active) return
    if (reserved) {
      state.fields = {}
      goTo(3)
    } else {
      state.time = ''
      state.error = 'Это время уже недоступно. Выберите другой вариант.'
      state.step = 1
      render(true)
    }
  } catch (error) {
    if (state !== active) return
    bookingError.textContent = bookingErrorMessage(error)
    if (shop.cloud) showCaptcha()
  } finally {
    active.busy = false
    submit.disabled = shop.cloud && !active.proof
    close.disabled = false
  }
})

dialog.addEventListener('cancel', (event) => {
  if (state?.busy) event.preventDefault()
})
