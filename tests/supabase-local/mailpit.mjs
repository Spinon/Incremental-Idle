import { setTimeout as delay } from 'node:timers/promises'

const api = 'http://127.0.0.1:55424/api/v1'
const subject = 'ADM-04 local OTP'

function check(ok) {
  if (!ok) throw new Error('Mailpit: resposta ou parametro invalido')
}

async function request(path, options) {
  try {
    const response = await fetch(api + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    check(response.ok)
    if (options?.method !== 'DELETE') return await response.json()
  } catch {
    // Fetch and JSON errors can include the address or message contents.
    throw new Error('Mailpit: falha na requisicao local')
  }
}

export function createTestMailbox(email) {
  check(typeof email === 'string' && email.length <= 64 + '@example.invalid'.length)
  check(/^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*@example\.invalid$/.test(email))
  const search = '/search?query=' + encodeURIComponent('to:' + email)
  let messageId

  function matches(message) {
    return message?.Subject === subject && Array.isArray(message.To)
      && message.To.length === 1 && message.To[0]?.Address === email
  }

  async function findId() {
    const result = await request(search)
    check(Array.isArray(result?.messages))
    const message = result.messages.find(matches)
    if (!message) return
    const id = message.ID
    check(typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id))
    return id
  }

  return {
    async readCode() {
      const deadline = Date.now() + 15000
      while (Date.now() < deadline) {
        const id = await findId()
        if (id) {
          messageId = id
          const message = await request('/message/' + encodeURIComponent(id))
          check(matches(message) && message.ID === id && typeof message.HTML === 'string')
          const match = /ADM-04 local OTP:\s*<strong>(\d{6})<\/strong>/.exec(message.HTML)
          check(match)
          return match[1]
        }
        await delay(250)
      }
      throw new Error('Mailpit: tempo de espera esgotado')
    },

    async cleanup() {
      // Fall back to search if the test failed before reading the message.
      const id = messageId ?? await findId()
      // Mailpit treats an empty deletion request as a mailbox purge.
      if (!id) return
      await request('/messages', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ IDs: [id] }),
      })
      check(!(await findId()))
      messageId = undefined
    },
  }
}
