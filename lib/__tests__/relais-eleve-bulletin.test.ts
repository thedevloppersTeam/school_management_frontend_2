/** Relais GET /api/students/[id]/bulletin (MPE-13) : chemin, cookie, identifiant encodé. Valeurs fictives. */
import { afterAll, beforeAll, expect, it } from 'vitest'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { NextRequest } from 'next/server'

const COOKIE = 'connect.sid=s%3Afictif.signature'
let server: http.Server
let recu: { method?: string; url?: string; cookie?: string } = {}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    recu = { method: req.method, url: req.url, cookie: req.headers.cookie }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ studentCode: 'T-1' }))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  process.env.BACKEND_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

it.each([
  ['eleve-1', '/api/students/eleve-1/bulletin'],
  ['../users/me?x=', '/api/students/..%2Fusers%2Fme%3Fx%3D/bulletin'],
])('%s', async (id, url) => {
  const { GET } = await import('@/app/api/students/[id]/bulletin/route')
  const res = await GET(new NextRequest('http://front.test/api/students/x/bulletin', { headers: { cookie: COOKIE } }), { params: Promise.resolve({ id }) })
  expect([res.status, await res.json()]).toEqual([200, { studentCode: 'T-1' }])
  expect(recu).toEqual({ method: 'GET', url, cookie: COOKIE })
})
