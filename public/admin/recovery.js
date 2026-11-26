import { requestPasswordRecovery, setPasswordFromEmailLink, signOut } from '../src/supabase.js?v=9'

export function readPasswordLink() {
  const url = new URL(location.href)
  const fragment = new URLSearchParams(url.hash.slice(1))
  const type = fragment.get('type')
  const isPasswordLink = type === 'recovery' || type === 'invite'
  const errorFields = ['error', 'error_code', 'error_description']
  const hasError = errorFields.some((key) => fragment.has(key) || url.searchParams.has(key))
  if (!isPasswordLink && !hasError) return null

  url.hash = ''
  for (const key of errorFields) url.searchParams.delete(key)
  history.replaceState(history.state, '', url)
  const token = fragment.get('access_token')
  const validToken = isPasswordLink && !hasError && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token ?? '')
  return { type, token: validToken ? token : '' }
}

export function initializePasswordLinks(message, link) {
  const login = document.querySelector('#sign-in-form')
  const send = document.querySelector('#recover-form')
  const reset = document.querySelector('#new-password-form')
  const open = document.querySelector('#recover-open')
  const heading = document.querySelector('#login-title')
  const description = document.querySelector('#login-description')
  const feedback = document.querySelector('#login-message')
  const intro = { title: heading.textContent, description: description.textContent }
  const invitation = link?.type === 'invite'
  let token = link?.token
  let submitting = false

  function show(form, title, text, status = '', error = false) {
    for (const candidate of [login, send, reset]) candidate.hidden = candidate !== form
    heading.textContent = title
    description.textContent = text
    message(feedback, status, error)
    form.querySelector('input').focus()
  }

  function openRequest(status = '') {
    send.elements.email.value = login.elements.email.value
    show(send, 'Восстановление пароля', 'Укажите почту аккаунта менеджера.', status, Boolean(status))
  }

  function backToLogin(status = '', error = false) {
    token = undefined
    reset.reset()
    show(login, intro.title, intro.description, status, error)
  }

  function expiredLink() {
    token = undefined
    reset.reset()
    if (link?.type === 'recovery') {
      openRequest('Ссылка больше не действует. Запросите новую.')
    } else {
      backToLogin('Ссылка больше не действует. Попросите новое приглашение или восстановите пароль.', true)
    }
  }

  open.hidden = false
  open.addEventListener('click', () => openRequest())
  for (const button of document.querySelectorAll('[data-back-to-login]')) {
    button.addEventListener('click', () => backToLogin())
  }

  async function submit(event, action, onError) {
    event.preventDefault()
    if (submitting) return
    const form = event.currentTarget
    const buttons = form.querySelectorAll('button')
    submitting = true
    for (const button of buttons) button.disabled = true
    message(feedback, '')
    try {
      await action()
    } catch (error) {
      onError(error)
    } finally {
      submitting = false
      for (const button of buttons) button.disabled = false
    }
  }

  send.addEventListener('submit', (event) => submit(event, async () => {
    const email = send.elements.email.value.trim()
    await requestPasswordRecovery(email)
    login.elements.email.value = email
    message(feedback, 'Если аккаунт существует, письмо со ссылкой отправлено. Откройте ссылку из письма.')
  }, (error) => {
    message(feedback, error.status === 429 ? 'Подождите немного перед повторным запросом.' : 'Не удалось отправить ссылку. Попробуйте ещё раз.', true)
  }))

  reset.addEventListener('submit', (event) => submit(event, async () => {
    const { password, confirmation } = reset.elements
    if (password.value !== confirmation.value) {
      message(feedback, 'Пароли должны совпадать.', true)
      confirmation.focus()
      return
    }
    const email = await setPasswordFromEmailLink(token, password.value)
    if (email) login.elements.email.value = email
    backToLogin(invitation ? 'Пароль создан. Войдите в кабинет.' : 'Пароль обновлён. Войдите с новым паролем.')
  }, (error) => {
    if ([401, 403].includes(error.status) || ['bad_jwt', 'session_not_found', 'otp_expired'].includes(error.code)) {
      expiredLink()
    } else {
      message(feedback, ['weak_password', 'same_password'].includes(error.code)
        ? 'Выберите другой пароль, который отвечает требованиям Supabase.'
        : 'Не удалось сохранить пароль. Попробуйте ещё раз.', true)
    }
  }))

  if (token) {
    void signOut()
    show(reset, invitation ? 'Создайте пароль' : 'Новый пароль', invitation
      ? 'Вы получили приглашение в кабинет менеджера. Задайте пароль для первого входа.'
      : 'Задайте новый пароль для входа в кабинет.')
  } else if (link) {
    expiredLink()
  }
  return Boolean(link)
}
