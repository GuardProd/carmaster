export const shop = {
  "name": "Car Master",
  "label": "Автосервис в Москве",
  "description": "Шиномонтаж, диагностика и ремонт автомобиля. Выберите услугу и время визита. Стоимость мастер рассчитает после осмотра.",
  "location": "г. Москва, Алтуфьевское шоссе, д. 18, к. 1",
  "mapQuery": "Car Master, Москва, Алтуфьевское шоссе, 18, корпус 1",
  "contactNote": "Малярные работы в сервисе не выполняются.",
  "phone": "+7 (925) 819-19-17",
  "messenger": "",
  "timeZone": "Europe/Moscow",
  "workdays": [
    0,
    1,
    2,
    3,
    4,
    5,
    6
  ],
  "opens": "00:00",
  "closes": "24:00",
  "slotMinutes": 30,
  "advanceDays": 28,
  "demo": true,
  "cloud": false,
  "bookingEnabled": true,
  "privacyUrl": "./privacy.html"
}

export const services = [
  {
    "id": "tires",
    "icon": "wheel",
    "title": "Шиномонтаж",
    "price": 0,
    "minutes": 60,
    "description": "Сезонная замена и балансировка колёс."
  },
  {
    "id": "ac",
    "icon": "wrench",
    "title": "Заправка кондиционеров",
    "price": 0,
    "minutes": 60,
    "description": "Заправка автомобильного кондиционера."
  },
  {
    "id": "suspension-check",
    "icon": "diagnostics",
    "title": "Диагностика ходовой",
    "price": 0,
    "minutes": 60,
    "description": "Проверка подвески и поиск причин стука или люфта."
  },
  {
    "id": "electronics",
    "icon": "diagnostics",
    "title": "Диагностика электроники",
    "price": 0,
    "minutes": 60,
    "description": "Поиск неисправностей в электронных системах автомобиля."
  },
  {
    "id": "alignment",
    "icon": "wheel",
    "title": "Сход-развал",
    "price": 0,
    "minutes": 60,
    "description": "Проверка и регулировка углов установки колёс."
  },
  {
    "id": "oil",
    "icon": "oil",
    "title": "Замена масла",
    "price": 0,
    "minutes": 30,
    "description": "Замена моторного масла и масляного фильтра."
  },
  {
    "id": "engine",
    "icon": "wrench",
    "title": "Двигатель",
    "price": 0,
    "minutes": 60,
    "description": "Осмотр двигателя и согласование объёма ремонта."
  },
  {
    "id": "suspension",
    "icon": "wrench",
    "title": "Ремонт ходовой части",
    "price": 0,
    "minutes": 60,
    "description": "Осмотр и ремонт деталей подвески."
  },
  {
    "id": "headlamps",
    "icon": "wrench",
    "title": "Ремонт фар",
    "price": 0,
    "minutes": 60,
    "description": "Проверка и ремонт автомобильных фар."
  },
  {
    "id": "other",
    "icon": "wrench",
    "title": "Другие работы",
    "price": 0,
    "minutes": 60,
    "description": "Опишите задачу при записи. Выполняем любые работы, кроме малярных."
  }
]

export const gallery = [
  {
    "src": "./assets/workshop.webp",
    "title": "Сервисный бокс",
    "alt": "Автомобиль в сервисном боксе Car Master"
  },
  {
    "src": "./assets/tires.webp",
    "title": "Шиномонтаж",
    "alt": "Шиномонтажный станок и колесо в боксе"
  },
  {
    "src": "./assets/service.webp",
    "title": "Работа мастера",
    "alt": "Мастер работает рядом с автомобилем"
  }
]

export function useCatalog(data, makePhotoUrl, cloud = true) {
  const remote = data.shop
  Object.assign(shop, {
    name: remote.name,
    label: 'Автосервис в Москве',
    description: remote.description,
    location: remote.address || 'Адрес уточняется',
    mapQuery: remote.map_query || remote.address,
    contactNote: 'Малярные работы в сервисе не выполняются.',
    phone: remote.phone,
    messenger: remote.messenger,
    timeZone: remote.timezone,
    workdays: [...new Set(remote.workdays)].sort((a, b) => a - b),
    opens: remote.opens.slice(0, 5),
    closes: remote.closes.slice(0, 5),
    slotMinutes: remote.slot_minutes,
    advanceDays: remote.advance_days,
    demo: remote.demo,
    cloud,
    bookingEnabled: remote.booking_enabled,
    privacyUrl: remote.privacy_url || './privacy.html',
  })
  services.splice(0, services.length, ...data.services)
  const photos = data.photos.map((photo) => ({ src: makePhotoUrl(photo.path), title: photo.title, alt: photo.alt || photo.title }))
  if (photos.length || !cloud) gallery.splice(0, gallery.length, ...photos)
  shop.cover = photos.find((photo, index) => !data.photos[index].sample)
}
