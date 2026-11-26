import { openBooking, priceLabel } from './booking.js'
import { gallery, services, shop, useCatalog } from './config.js'
import { icon } from './icons.js'
import { cloudCatalog, cloudRequested, loadLocalManager, photoUrl, publicDemoEnabled } from './supabase.js'
import { supabaseConfig } from './supabase-config.js'

function applyShop() {
  const weekdays = 'Вс Пн Вт Ср Чт Пт Сб'.split(' ')
  const days = shop.workdays
  const consecutive = days.length > 1 && days.every((day, index) => index === 0 || days[index - 1] + 1 === day)
  const schedule = consecutive
    ? `${weekdays[days[0]]}–${weekdays[days.at(-1)].toLowerCase()}`
    : days.map((day) => weekdays[day]).join(', ')
  const fullDay = shop.opens === '00:00' && shop.closes === '24:00'
  const hours = fullDay && days.length === 7 ? 'Понедельник — воскресенье. Круглосуточно, без выходных'
    : days.length ? schedule + ', ' + (fullDay ? 'круглосуточно' : shop.opens + '–' + shop.closes) : 'По согласованию'
  const content = { ...shop, hours }
  for (const node of document.querySelectorAll('[data-shop]')) node.textContent = content[node.dataset.shop]
  const brandLink = document.querySelector('.site-header .brand')
  brandLink.setAttribute('aria-label', `${shop.name}, главная`)
  const mapUrl = `https://yandex.ru/maps/?text=${encodeURIComponent(shop.mapQuery)}`
  for (const node of document.querySelectorAll('[data-map]')) {
    if (shop.mapQuery) node.href = mapUrl
    else node.hidden = true
  }
  for (const phone of document.querySelectorAll('[data-phone], [data-booking-phone]')) {
    if (shop.phone) phone.href = `tel:${shop.phone.replace(/[^+\d]/g, '')}`
    phone.hidden = !shop.phone || (phone.hasAttribute('data-booking-phone') && shop.bookingEnabled)
  }
  const messenger = document.querySelector('[data-messenger]')
  if (shop.messenger.startsWith('https://')) {
    messenger.href = shop.messenger
    messenger.hidden = false
  }
  if (shop.cloud || shop.demoEdited) {
    document.title = `${shop.name} — онлайн-запись в автосервис`
    if (shop.cover) {
      const hero = document.querySelector('.hero-photo')
      hero.src = shop.cover.src
      hero.alt = shop.cover.alt
      document.querySelector('[data-gallery-note]').hidden = true
    }
    if (!shop.demo) {
      document.querySelector('[data-gallery-note]').hidden = true
      document.querySelector('#garage').hidden = !gallery.length
      document.querySelectorAll('a[href="#garage"]').forEach((link) => { link.hidden = !gallery.length })
    }
    document.querySelector('[data-privacy]').href = shop.privacyUrl
  }
}

function makeNode(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

function renderCatalog() {
  const list = document.querySelector('#service-list')
  for (const service of services) {
    const card = makeNode('article', 'service-card')
    const symbol = makeNode('span', 'service-icon')
    symbol.innerHTML = icon(service.icon)
    const title = makeNode('h3', '', service.title)
    const description = makeNode('p', '', service.description)
    const meta = makeNode('div', 'service-meta')
    const duration = makeNode('span', 'duration')
    duration.innerHTML = icon('clock')
    duration.append(`${service.minutes} мин`)
    meta.append(makeNode('strong', '', priceLabel(service.price)), duration)
    const button = makeNode('button', 'button button-outline', 'Выбрать')
    button.type = 'button'
    button.disabled = !shop.bookingEnabled
    button.dataset.book = service.id
    button.setAttribute('aria-label', `Выбрать услугу: ${service.title}`)
    card.append(symbol, title, description, meta, button)
    list.append(card)
  }
  if (!services.length) list.append(makeNode('p', 'step-description', 'Услуги пока не добавлены.'))
}

function renderGallery() {
  const list = document.querySelector('#gallery-list')
  const toggle = document.querySelector('.gallery-toggle')
  const dialog = document.querySelector('#gallery-dialog')
  const preview = document.querySelector('#gallery-preview')
  const title = document.querySelector('#gallery-title-dialog')
  gallery.forEach((photo, index) => {
    const button = makeNode('button', 'gallery-item')
    button.type = 'button'
    button.hidden = index >= 2
    button.setAttribute('aria-label', `Открыть фото: ${photo.title}`)
    const image = makeNode('img')
    image.src = photo.src
    image.alt = photo.alt
    image.width = 1000
    image.height = 667
    image.loading = index < 2 ? 'eager' : 'lazy'
    image.fetchPriority = 'low'
    image.decoding = 'async'
    const caption = makeNode('span', 'gallery-caption')
    const expand = makeNode('span')
    expand.innerHTML = icon('expand')
    caption.append(makeNode('span', '', photo.title), expand)
    button.append(image, caption)
    button.addEventListener('click', () => {
      preview.src = photo.src
      preview.alt = photo.alt
      title.textContent = photo.title
      dialog.showModal()
    })
    list.append(button)
  })
  toggle.hidden = gallery.length <= 2
  if (!toggle.hidden) {
    toggle.textContent = `Все фотографии (${gallery.length})`
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') === 'true'
      toggle.setAttribute('aria-expanded', String(!expanded))
      toggle.textContent = expanded ? `Все фотографии (${gallery.length})` : 'Свернуть галерею'
      for (const photo of [...list.children].slice(2)) photo.hidden = expanded
    })
  }
}

const mobileLinks = [...document.querySelectorAll('.mobile-nav a')]
const setActiveLink = () => {
  const location = window.location.hash || '#main'
  for (const link of mobileLinks) {
    if (link.hash === location) link.setAttribute('aria-current', 'location')
    else link.removeAttribute('aria-current')
  }
}
window.addEventListener('hashchange', setActiveLink)

const installer = document.querySelector('[data-install]')
let installEvent
const standalone = window.matchMedia('(display-mode: standalone)')
function reflectInstallState() {
  installer.hidden = standalone.matches || window.navigator.standalone === true
}
standalone.addEventListener('change', reflectInstallState)
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  installEvent = event
})
window.addEventListener('appinstalled', () => {
  installEvent = undefined
  installer.hidden = true
})

async function installApp() {
  if (!window.isSecureContext) {
    const message = makeNode('p', 'step-description', 'Для установки откройте HTTPS-ссылку приложения.')
    document.querySelector('#install-content').replaceChildren(message)
    document.querySelector('#install-dialog').showModal()
    return
  }
  if (installEvent) {
    const prompt = installEvent
    installEvent = undefined
    try {
      const choice = await prompt.prompt()
      if (choice.outcome === 'accepted') installer.hidden = true
      return
    } catch {
      // Use browser-specific manual steps below if the prompt is unavailable.
    }
  }
  const { userAgent, maxTouchPoints } = navigator
  const appleMobile = /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
  const android = /Android/i.test(userAgent)
  let instructions
  if (appleMobile) {
    instructions = ['Откройте ссылку в Safari.', 'Нажмите «Поделиться», затем «На экран Домой».', 'Если доступен переключатель «Открывать как веб‑приложение», включите его. Нажмите «Добавить».']
  } else if (android) {
    instructions = ['Откройте ссылку в Chrome.', 'В меню ⋮ выберите «Установить и создать ярлык» или «Добавить на главный экран». Нажмите «Установить».']
  } else {
    instructions = ['В Chrome или Edge откройте меню браузера и выберите установку приложения.']
  }
  const list = makeNode('ol', 'install-instructions')
  list.append(...instructions.map((step) => makeNode('li', '', step)))
  document.querySelector('#install-content').replaceChildren(list)
  document.querySelector('#install-dialog').showModal()
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button')
  if (!button) return
  if (button.hasAttribute('data-book')) openBooking(button.dataset.book)
  if (button.hasAttribute('data-install')) installApp()
  if (button.hasAttribute('data-close')) button.closest('dialog').close()
})

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon)
setActiveLink()
reflectInstallState()

if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('PWA cache:', error))
}

const bookButton = document.querySelector('[data-book]')
const bookingState = document.querySelector('#booking-state')
function setBookingMessage(text) {
  bookingState.textContent = text
  bookingState.hidden = !text
}

async function start() {
  const type = new URLSearchParams(location.hash.slice(1)).get('type')
  if (cloudRequested && (type === 'invite' || type === 'recovery')) {
    location.replace('/admin' + location.hash)
    return
  }
  const guest = publicDemoEnabled && (!cloudRequested || new URLSearchParams(location.search).get('demo') === '1')
  if (cloudRequested && !guest) {
    bookButton.disabled = true
    setBookingMessage('Загружаем услуги…')
    try {
      useCatalog(await cloudCatalog(), photoUrl)
    } catch {
      shop.bookingEnabled = false
    }
  } else {
    try {
      const local = await loadLocalManager(guest)
      if (local) {
        useCatalog(await local.demoCatalog(), local.photoUrl, false)
        shop.demoEdited = true
      }
    } catch {
      // Show the default catalog if access to IndexedDB is unavailable.
    }
  }
  if (guest) {
    shop.guest = true
    shop.label = 'Автосервис в Москве'
    shop.privacyUrl = './privacy.html?mode=guest'
  }
  shop.bookingEnabled = Boolean(shop.bookingEnabled && services.length && shop.workdays.length
    && (shop.cloud ? supabaseConfig.turnstileSiteKey : shop.guest))
  applyShop()
  renderCatalog()
  renderGallery()
  bookButton.disabled = !shop.bookingEnabled
  bookButton.hidden = !shop.bookingEnabled && Boolean(shop.phone)
  setBookingMessage(!shop.bookingEnabled ? (shop.phone ? '' : 'Онлайн-запись пока недоступна.') : shop.guest ? 'Предпросмотр. Пробная запись сохраняется только на этом устройстве.' : '')
}
start()
