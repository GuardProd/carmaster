(() => {
  const config = document.currentScript.dataset
  const counterId = Number(config.counter)
  if (!Number.isSafeInteger(counterId) || counterId < 1 ||
      location.protocol !== 'https:' || location.origin !== config.origin ||
      document.querySelector('script[data-car-master-metrika]')) return

  window.ym ||= function () { (window.ym.a ??= []).push(arguments) }
  window.ym.l = Date.now()

  const tracker = document.createElement('script')
  tracker.async = true
  tracker.src = 'https://mc.yandex.ru/metrika/tag.js'
  tracker.dataset.carMasterMetrika = String(counterId)
  window.ym(counterId, 'init', { trackLinks: false, clickmap: false, webvisor: false })
  document.head.append(tracker)

  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element && event.target.closest('a[href]')
    if (!link) return
    const goal = link.protocol === 'tel:' ? 'phone_click' :
      (link.protocol === 'https:' && link.dataset.goal === 'route_click' ? 'route_click' : '')
    if (!goal) return

    const { page, service } = document.body.dataset
    window.ym(counterId, 'reachGoal', goal, {
      page_type: page,
      placement: link.dataset.placement || 'other',
      ...(service ? { service_slug: service } : {}),
    })
  }, { capture: true })
})()
