(() => {
  const position = (track, direction) => {
    const end = track.scrollWidth - track.clientWidth
    if (end <= 1) return
    const [first, second] = track.children
    const step = second.offsetLeft - first.offsetLeft
    const atStart = track.scrollLeft <= 2
    const atEnd = track.scrollLeft >= end - 2
    const next = direction < 0 && atStart ? end
      : direction > 0 && atEnd ? 0
      : track.scrollLeft + direction * step
    track.scrollTo({ left: next })
  }

  const enable = () => {
    for (const controls of document.querySelectorAll('[data-carousel-controls]')) {
      const track = controls.closest('.product-group')?.querySelector('.product-track')
      if (track?.children.length > 1) controls.hidden = false
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-carousel-step]')
    if (!button) return
    const track = document.getElementById(button.getAttribute('aria-controls'))
    if (track) position(track, Number(button.dataset.carouselStep))
  })

  document.addEventListener('keydown', event => {
    if (!event.target.matches?.('.product-track') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    position(event.target, event.key === 'ArrowLeft' ? -1 : 1)
  })

  enable()
  window.addEventListener('hashchange', enable)
})()
