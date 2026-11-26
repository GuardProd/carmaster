export function renderQrPanel(container) {
  const storefront = new URL('/', location.origin).href
  container.innerHTML = `
    <div class="manager-card manager-qr">
      <div class="manager-form">
        <p class="manager-note">Покажите код клиенту. Камера телефона откроет страницу записи, где можно установить приложение.</p>
        <label>Ссылка для клиентов<input class="field" type="url" data-qr-link readonly></label>
        <div class="manager-actions">
          <button class="button button-primary" type="button" data-qr-generate>Сгенерировать QR-код</button>
          <button class="button button-outline" type="button" data-qr-copy>Скопировать ссылку</button>
          <button class="button button-outline" type="button" data-qr-download hidden>Скачать PNG</button>
        </div>
        <p class="manager-note" data-qr-status role="status" hidden></p>
      </div>
      <canvas data-qr-image role="img" aria-label="QR-код со ссылкой на приложение" hidden></canvas>
    </div>`
  const link = container.querySelector('[data-qr-link]')
  const generate = container.querySelector('[data-qr-generate]')
  const copy = container.querySelector('[data-qr-copy]')
  const save = container.querySelector('[data-qr-download]')
  const canvas = container.querySelector('[data-qr-image]')
  const status = container.querySelector('[data-qr-status]')
  link.value = storefront

  function report(text) {
    status.textContent = text
    status.hidden = false
  }

  generate.addEventListener('click', async () => {
    generate.disabled = true
    try {
      const { default: qrcode } = await import('../vendor/qrcode-generator.mjs')
      const qr = qrcode(0, 'M')
      qr.addData(storefront)
      qr.make()
      const modules = qr.getModuleCount()
      const scale = 12
      const border = 4
      canvas.width = (modules + border * 2) * scale
      canvas.height = canvas.width
      const context = canvas.getContext('2d')
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#000'
      for (let row = 0; row < modules; row += 1) {
        for (let column = 0; column < modules; column += 1) {
          if (qr.isDark(row, column)) context.fillRect((column + border) * scale, (row + border) * scale, scale, scale)
        }
      }
      canvas.hidden = false
      save.hidden = false
      generate.hidden = true
      report('QR-код готов.')
    } catch {
      report('Не удалось создать QR-код. Попробуйте ещё раз.')
    } finally {
      generate.disabled = false
    }
  })

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(storefront)
      report('Ссылка скопирована.')
    } catch {
      link.focus()
      link.select()
      report('Скопируйте выделенную ссылку.')
    }
  })

  save.addEventListener('click', () => {
    canvas.toBlob((blob) => {
      if (!blob) {
        report('Не удалось сохранить изображение.')
        return
      }
      const url = URL.createObjectURL(blob)
      const download = document.createElement('a')
      download.href = url
      download.download = 'car-master-qr.png'
      document.body.append(download)
      download.click()
      download.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    })
  })
}
