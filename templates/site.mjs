const escape = (value) => String(value).replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
const serviceUrl = (item) => '/uslugi/' + item.id + '/'
const fullUrl = (site, url) => new URL(url, site).href
const price = 'Стоимость зависит от автомобиля и объёма работ. После осмотра согласуем цену до начала ремонта.'
const suppliesUrl = '/avtomasla/'
const hoursText = 'Круглосуточно, без выходных'

const benefitIcons = {
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
  "repair": "<path d=\"M14 6a4 4 0 0 0-5 5L4 16a2.1 2.1 0 0 0 3 3l5-5a4 4 0 0 0 5-5l-3 2-2-2 2-3Z\"/>",
  "mobile": "<path d=\"M3 15v-4h12V7h3l3 4v4h-2m-6 0h-3m-4 0H3\"/><path d=\"M15 11h6\"/><circle cx=\"8\" cy=\"16\" r=\"2\"/><circle cx=\"16\" cy=\"16\" r=\"2\"/>",
  "supplies": "<path d=\"m5 8 7-4 7 4v8l-7 4-7-4V8Zm0 0 7 4 7-4m-7 4v8m-4-14 7 4\"/>",
  "price": "<path d=\"M7 4h10v16l-2.5-1.5L12 20l-2.5-1.5L7 20V4Zm3 5h4m-4 4h4\"/>"
}

const page = (url, title, description, heading, kind, content, options = {}) =>
  ({ url, title, description, heading, kind, content, ...options })

function phone(shop, placement, label = shop.phoneDisplay, style = 'button primary') {
  return '<a class="' + style + '" href="tel:' + escape(shop.phone) +
    '" data-goal="phone_click" data-placement="' + placement + '">' + escape(label) + '</a>'
}

function routeLink(config, placement) {
  return '<a class="button" href="' + escape(config.route) +
    '" data-goal="route_click" data-placement="' + placement +
    '" target="_blank" rel="noopener noreferrer">Построить маршрут</a>'
}

function contactFacts(config) {
  const { shop, hours } = config
  return `<dl class="facts">
    <div class="fact"><dt>Адрес</dt><dd><address>${escape(shop.address)}</address></dd></div>
    <div class="fact"><dt>График</dt><dd>${hours ? hoursText : 'Уточните время визита по телефону'}</dd></div>
    <div class="fact"><dt>Телефон</dt><dd>${phone(shop, 'contacts', shop.phoneDisplay, 'contact-phone')}</dd></div>
  </dl>`
}

function images(photo, hero = false, className = '') {
  return `<img src="/assets/${escape(photo.file)}" alt="${escape(photo.alt)}" width="${photo.width}" height="${photo.height}"
    ${hero ? 'class="hero-media" fetchpriority="high"' : 'loading="lazy"' + (className ? ' class="' + className + '"' : '')}>`
}

function withPhoto(content, photo) {
  return photo ? `<div class="section-with-photo"><div>${content}</div>${images(photo, false, 'section-photo')}</div>` : content
}

function productCarousel(group) {
  const slug = escape(group.id)
  const titleId = 'product-title-' + slug
  const trackId = 'product-track-' + slug
  return `<section class="product-group" aria-labelledby="${titleId}">
    <div class="product-group-head">
      <h3 id="${titleId}">${escape(group.title)}</h3>
      <div class="carousel-controls" data-carousel-controls hidden>
        <button type="button" aria-controls="${trackId}" aria-label="${escape(group.title)}: назад" data-carousel-step="-1"><span aria-hidden="true">←</span></button>
        <button type="button" aria-controls="${trackId}" aria-label="${escape(group.title)}: вперёд" data-carousel-step="1"><span aria-hidden="true">→</span></button>
      </div>
    </div>
    <ul class="product-track" id="${trackId}" tabindex="0" aria-labelledby="${titleId}">
      ${group.products.map(product => `<li class="product-card">${images(product)}<p>${escape(product.name)}</p></li>`).join('\n')}
    </ul>
  </section>`
}

function cards(items, placement = 'related') {
  return '<div class="cards">' + items.map(item => {
    const name = escape(item.name)
    const anchor = 'service-' + item.id
    const catalogLink = placement === 'home' ? '/uslugi/#' + anchor : ''
    const href = item.page ? serviceUrl(item) : catalogLink
    const title = href ? '<a href="' + href + '">' + name + '</a>' : name
    const id = placement === 'catalog' ? ' id="' + anchor + '"' : ''
    const priceText = item.priceLabel || (item.id === 'vyezdnye-uslugi' ? 'По согласованию' : 'После осмотра')
    return `<article class="card"${id}><h3>${title}</h3><p>${escape(item.description)}</p><p class="card-price">${escape(priceText)}</p></article>`
  }).join('\n') + '</div>'
}

function benefitCards(hours) {
  const items = [
    ...(hours ? [{ icon: 'clock', title: 'Работаем 24/7', description: 'Круглосуточно, без выходных.' }] : []),
    { icon: 'repair', title: 'Ремонт и обслуживание', description: 'Выполняем широкий спектр ремонтных работ, кроме малярных.' },
    { icon: 'mobile', title: 'Выездная помощь', description: 'Шиномонтаж в ближайших районах. Другие работы — по согласованию.', link: ['/uslugi/vyezdnoy-shinomontazh/', 'Выездной шиномонтаж'] },
    { icon: 'supplies', title: 'Запчасти и расходники', description: 'Запчасти, масла и фильтры в наличии.', link: ['/avtomasla/', 'Масла и расходники'] },
    { icon: 'price', title: 'Стоимость заранее', description: 'После осмотра согласуем цену до начала ремонта.' },
  ]
  return items.map(({ icon, title, description, link }) => `<li class="benefit-card${icon === 'clock' ? ' benefit-card-primary' : ''}">
    <span class="benefit-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${benefitIcons[icon]}</svg></span>
    <h3>${escape(title)}</h3><p>${escape(description)}</p>
    ${link ? '<a href="' + link[0] + '">' + escape(link[1]) + '</a>' : ''}
  </li>`).join('\n')
}

function hero(heading, description, config, { photo, callLabel = 'Позвонить в Car Master', highlight = '', showLocation = false } = {}) {
  const { shop } = config
  const location = showLocation ? `<div class="hero-location">
    <span class="hero-location-label">Адрес сервиса</span>
    <address><strong>${escape(shop.streetAddress)}</strong><span>${escape(shop.locality)}, ${escape(shop.postalCode)}</span></address>
  </div>` : ''
  const side = photo ? `<div class="hero-aside">${images(photo, true)}${location}</div>` : location
  return `<section class="hero" aria-labelledby="page-title">
    <div class="shell hero-inner${side ? ' with-side' : ''}">
      <div class="hero-copy">
        ${config.hours ? '<p class="hours-badge">' + hoursText + '</p>' : ''}
        <h1 id="page-title">${escape(heading)}</h1>
        <p class="lead">${escape(description)}</p>
        ${highlight ? `<p class="eyebrow">${escape(highlight)}</p>` : ''}
        <div class="actions">${phone(config.shop, 'hero', callLabel)}${routeLink(config, 'hero')}</div>
      </div>
      ${side}
    </div>
  </section>`
}

export function makePages(config) {
  const { shop, services, hours, media, counter } = config
  const detail = new Map(services.filter(item => item.page).map(item => [item.id, item]))
  const photosByPlacement = new Map(media.flatMap(photo => (photo.placements ?? []).map(placement => [placement, photo])))
  const unplaced = media.filter(photo => !photo.placements?.length)
  const homePhoto = photosByPlacement.get('home-hero') ?? unplaced[0]
  const exterior = photosByPlacement.get('contacts')
  const approachPhotos = media.filter(photo => photo.placements?.includes('contacts-approach'))
  const homeHeading = hours ? 'Круглосуточный автосервис в Алтуфьево' : 'Автосервис в Алтуфьево'
  const homeTitle = hours ? 'Круглосуточный автосервис в Алтуфьево — Car Master' : 'Автосервис в Алтуфьево — Car Master'
  const homeIntro = 'Шиномонтаж, замена масла и ГРМ, сход-развал на Алтуфьевском шоссе.'
  const home = hero(homeHeading, homeIntro, config, { photo: homePhoto, showLocation: true, highlight: 'Запчасти, масла и фильтры в наличии' }) + `
    <section class="shell section" id="services">
      ${withPhoto('<h2>Популярные услуги</h2>', photosByPlacement.get('home-services'))}
      ${cards(services.slice(0, 4), 'home')}<div class="actions"><a class="button" href="/uslugi/">Все услуги</a></div>
    </section>
    <section class="shell section" aria-labelledby="advantages-title">
      <div class="advantages-panel">
        ${withPhoto('<h2 id="advantages-title">Что доступно в <span>Car Master</span></h2>', photosByPlacement.get('home-benefits'))}
        <ul class="advantages">${benefitCards(hours)}</ul>
      </div>
    </section>
    ${unplaced.length > 1 ? '<section class="shell section"><h2>Фото автосервиса</h2><div class="cards">' +
      unplaced.slice(1).map(photo => images(photo)).join('\n') + '</div></section>' : ''}
    <section class="shell section" id="contact">
      ${withPhoto(`<h2>Как добраться</h2>${contactFacts(config)}
        <div class="actions">${routeLink(config, 'contacts')}<a class="button" href="/kontakty/">Контакты</a></div>`,
      photosByPlacement.get('home-contact') ?? exterior)}
    </section>`
  const catalog = `<section class="shell section">
    ${withPhoto(`<h1>Услуги автосервиса</h1><p class="lead">${price}</p>
      <p class="eyebrow">Запчасти, масла и фильтры в наличии</p>`, photosByPlacement.get('catalog'))}
    <h2>Перечень услуг</h2>${cards(services, 'catalog')}
    <section class="retail-note"><h2>Масла, антифриз и фильтры в наличии</h2><p>Запчасти и расходники можно купить в автосервисе.</p><a href="/avtomasla/#assortiment">Посмотреть масла и антифризы</a></section>
    <div class="actions">${phone(shop, 'catalog', 'Позвонить в сервис')}</div>
  </section>`
  const contact = `<section class="shell section">
    ${withPhoto(`<h1>Контакты Car Master</h1><h2>Адрес, телефон и график</h2>${contactFacts(config)}
      <div class="actions">${phone(shop, 'contacts', 'Позвонить в сервис')}${routeLink(config, 'contacts')}</div>`, exterior)}
  </section>
  ${approachPhotos.length ? `<section class="shell section" aria-labelledby="approach-title">
    <h2 id="approach-title">Как выглядит здание</h2>
    <div class="approach-photos">${approachPhotos.map(photo => images(photo, false, 'section-photo')).join('\n')}</div>
  </section>` : ''}`
  const suppliesHeading = 'Автомасла и расходные материалы в Алтуфьево'
  const supplies = hero(suppliesHeading, 'Моторные масла, антифриз и фильтры можно приобрести непосредственно в Car Master.', config, { photo: photosByPlacement.get('retail'), callLabel: 'Уточнить наличие и стоимость' }) + `
    <section class="shell section" id="assortiment" aria-labelledby="inventory-title">
      <div class="inventory-banner">
        <h2 id="inventory-title">Масла, антифриз и фильтры <span>в наличии</span></h2>
        <p>Запчасти и расходники можно купить прямо в автосервисе.</p>
      </div>
      ${config.products.map(productCarousel).join('\n')}
      <p class="product-caption">На карточках — иллюстрации ассортимента. Подходящую позицию и объём уточняйте по телефону.</p>
    </section>
    <section class="shell section"><div class="readable">
      <h2>Подбор расходников</h2>
      <p>Позвоните перед визитом, чтобы уточнить наличие подходящего масла, антифриза или фильтра и его стоимость.</p>
      <p>Если вам нужна <a href="/uslugi/zamena-masla/">замена масла</a>, при наличии подходящих позиций расходники можно купить на месте. Также можно <a href="/uslugi/#service-zamena-antifriza">заменить антифриз</a>.</p>
    </div></section>`
  const privacy = `<section class="shell section"><div class="readable"><h1>Конфиденциальность</h1>
    <p>Этот сайт публикует сведения об автосервисе и способы связи. Веб-форм для отправки контактных данных на сайте нет.</p>
    ${counter ? '<p>Яндекс Метрика измеряет посещения и нажатия на кнопки звонка и маршрута. События содержат тип страницы, место ссылки и код услуги. Вебвизор отключён.</p>' : ''}
    <p>При посещении хостинг может записывать технические данные в журналы доступа. При открытии маршрута дальнейшую работу карты определяют правила Яндекса.</p>
    <p>По вопросам, связанным с сайтом, свяжитесь с автосервисом.</p>
    <div class="actions">${phone(shop, 'privacy')}</div>
  </div></section>`
  return [
    page('/', homeTitle, (hours ? 'Круглосуточный автосервис Car Master в Алтуфьево. ' : 'Автосервис Car Master в Алтуфьево. ') +
      'Шиномонтаж, замена масла и ремонт автомобилей. Запчасти, масла и фильтры в наличии. Телефон и маршрут.', homeHeading, 'home', home),
    page('/uslugi/', 'Услуги автосервиса в Алтуфьево — Car Master', 'Услуги Car Master на Алтуфьевском шоссе: шиномонтаж, замена масла, диагностика и другие работы. Запчасти в наличии, стоимость согласуем после осмотра.', 'Услуги автосервиса', 'catalog', catalog),
    page('/kontakty/', 'Адрес, телефон и график Car Master — Алтуфьево', 'Контакты Car Master: ' + shop.address + '. Телефон ' + shop.phoneDisplay + ', график и маршрут.', 'Контакты Car Master', 'contacts', contact),
    page(suppliesUrl, suppliesHeading + ' — Car Master', 'Моторные масла, антифриз и фильтры в Car Master на Алтуфьевском шоссе. Уточните наличие и стоимость по телефону.', suppliesHeading, 'retail', supplies),
    ...[...detail.values()].map(item => {
      const tire24 = config.tireHours && item.id === 'shinomontazh'
      const heading = (tire24 ? 'Круглосуточный шиномонтаж' : item.name) + ' в Алтуфьево'
      const title = tire24 ? 'Шиномонтаж 24 часа в Алтуфьево — Car Master' : item.page.title
      const intro = item.description
      const description = tire24 ? 'Шиномонтаж 24 часа на Алтуфьевском шоссе. Сезонная замена и балансировка колёс в Car Master. Телефон и маршрут.' : item.page.description
      const related = item.page.related.map(id => detail.get(id)).filter(Boolean)
      const photo = photosByPlacement.get('service:' + item.id) ?? photosByPlacement.get('service')
      const content = hero(heading, intro, config, { photo, highlight: item.priceLabel }) + `
        <section class="shell section"><div class="readable"><h2>Перед визитом</h2><p>${escape(item.page.detail)}</p>
          <p>${escape(price)}</p><address>${escape(shop.address)}</address></div></section>
        ${item.id === 'zamena-masla' ? '<section class="shell section" id="tehnicheskie-zhidkosti"><div class="readable"><h2>Масла, фильтры и технические жидкости</h2><p>В сервисе можно купить <a href="/avtomasla/">масло, фильтр или антифриз</a>. В каталоге есть <a href="/uslugi/#service-zamena-antifriza">замена антифриза</a>.</p></div></section>' : ''}
        <section class="shell section"><h2>Другие услуги сервиса</h2>${cards(related)}</section>`
      return page(serviceUrl(item), title, description, heading, 'service', content, { service: item })
    }),
    page('/privacy.html', 'Конфиденциальность — Car Master', 'Сведения о работе сайта и контакты Car Master.', 'Конфиденциальность', 'privacy', privacy, { utility: true }),
    page('/404.html', 'Страница не найдена — Car Master', 'Вернитесь в каталог услуг автосервиса Car Master.', 'Страница не найдена', 'error',
      '<section class="shell section"><h1>Страница не найдена</h1><p>Адрес мог измениться.</p><a class="button" href="/uslugi/">Перейти к услугам</a></section>', { utility: true }),
  ]
}

function crumbItems(item) {
  if (item.kind === 'home' || item.utility) return []
  return [
    { name: 'Главная', url: '/' },
    ...(item.service ? [{ name: 'Услуги', url: '/uslugi/' }] : []),
    { name: item.service?.name || item.heading, url: item.url },
  ]
}

function breadcrumbs(crumbs) {
  if (!crumbs.length) return ''
  return '<nav class="shell breadcrumbs" aria-label="Хлебные крошки"><ol>' +
    crumbs.map((crumb, i) => i === crumbs.length - 1 ? '<li aria-current="page">' + escape(crumb.name) + '</li>' :
      '<li><a href="' + escape(crumb.url) + '">' + escape(crumb.name) + '</a></li>').join('') + '</ol></nav>'
}

function schema(item, config, crumbs) {
  const { shop, site, hours, media } = config
  const provider = {
    '@type': 'AutoRepair',
    '@id': fullUrl(site, '/#car-master'),
    name: shop.name,
    url: site.href,
    telephone: shop.phone,
    address: { '@type': 'PostalAddress', streetAddress: shop.streetAddress, addressLocality: shop.locality, postalCode: shop.postalCode, addressCountry: 'RU' },
  }
  if (media.length) provider.image = fullUrl(site, '/assets/' + media[0].file)
  if (hours) {
    provider.openingHoursSpecification = {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: '00:00',
      closes: '23:59',
    }
  }
  const graph = [provider]
  if (item.service) graph.push({
    '@type': 'Service',
    name: item.service.name,
    description: item.service.description,
    url: fullUrl(site, item.url),
    provider: { '@id': provider['@id'] },
  })
  if (crumbs.length) graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({ '@type': 'ListItem', position: i + 1, name: crumb.name, item: fullUrl(site, crumb.url) })),
  })
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')
}

export function render(item, config) {
  const canonical = fullUrl(config.site, item.url)
  const crumbs = crumbItems(item)
  const nav = [['/', 'Главная'], ['/uslugi/', 'Услуги'], ['/avtomasla/', 'Масла и фильтры'], ['/kontakty/', 'Контакты']].map(([href, name]) =>
    '<a href="' + href + '"' + (href === item.url ? ' aria-current="page"' : '') + '>' + name + '</a>').join('')
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#fffaf7">
  <title>${escape(item.title)}</title>
  <meta name="description" content="${escape(item.description)}">
  ${(item.utility || !config.production) ? '<meta name="robots" content="noindex, nofollow">' : ''}
  ${!item.utility ? '<link rel="canonical" href="' + escape(canonical) + '">' : ''}
  <meta property="og:type" content="website">
  <meta property="og:locale" content="ru_RU">
  <meta property="og:title" content="${escape(item.title)}">
  <meta property="og:description" content="${escape(item.description)}">
  <meta property="og:url" content="${escape(canonical)}">
  ${config.media[0] ? '<meta property="og:image" content="' + escape(fullUrl(config.site, '/assets/' + config.media[0].file)) + '">' : ''}
  <link rel="icon" href="/assets/brand.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/site.css?v=${config.cssVersion}">
  ${item.kind === 'retail' && config.products.length ? '<script defer src="/product-carousel.js"></script>' : ''}
  ${!item.utility ? '<script type="application/ld+json">' + schema(item, config, crumbs) + '</script>' : ''}
  ${config.counter ? '<script defer src="/analytics.js" data-counter="' + config.counter + '" data-origin="' + escape(config.site.origin) + '"></script>' : ''}
</head>
<body data-page="${item.kind}"${item.service ? ' data-service="' + escape(item.service.id) + '"' : ''}>
  <a class="skip" href="#main">К содержанию</a>
  <header class="header"><div class="shell header-inner">
    <a class="brand" href="/" aria-label="Car Master, главная"><img src="/assets/brand.svg" alt="" width="50" height="50"><span class="brand-name">Car Master</span></a>
    <nav class="nav" aria-label="Основное меню">${nav}</nav>
  </div></header>
  <main id="main">${breadcrumbs(crumbs)}${item.content}</main>
  <footer class="footer"><div class="shell footer-inner">
    <a href="/kontakty/">${escape(config.shop.address)}</a>
    <a href="/privacy.html">Конфиденциальность</a>
  </div></footer>
  <div class="fixed-call">${phone(config.shop, 'mobile_bar', 'Позвонить: ' + config.shop.phoneDisplay)}</div>
</body>
</html>`
}
