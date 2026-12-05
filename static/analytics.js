const counterId = Number(document.currentScript.dataset.counter)
if (counterId > 0) {
  window.ym = window.ym || function () { (window.ym.a ??= []).push(arguments) }
  window.ym.l = Date.now()
  const tracker = document.createElement('script')
  tracker.async = true
  tracker.src = 'https://mc.yandex.ru/metrika/tag.js'
  document.head.append(tracker)
  window.ym(counterId, 'init', { trackLinks: false, clickmap: false, webvisor: false })

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-goal]')
    const goal = link?.dataset.goal
    if (goal !== 'phone_click' && goal !== 'route_click') return
    const { page, service } = document.body.dataset
    window.ym(counterId, 'reachGoal', goal, {
      page_type: page,
      placement: link.dataset.placement,
      ...(service ? { service_slug: service } : {}),
    })
  })
}
