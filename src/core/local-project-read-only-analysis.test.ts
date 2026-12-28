// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { captureFrozenSourceSnapshot } from './frozen-project-snapshot'
import { adaptSourceGraph } from './graph-identity-v2-adapter'
import { measureAnalyzerSourceBuild } from './graph-producer-evidence-v1'
import { createHostRegistryIssuerV1, type HostRegistryIssueResultV1 } from './host-registry-issuer-v1'
import { localProjectApiPlugin } from './local-project-api'
import { createReadOnlyAnalysisHistoryService } from './read-only-analysis-history'
import { createLocalProjectReadOnlyAnalysis, type ReadOnlyAnalysisHost } from './local-project-read-only-analysis'
import { workbenchStateRoot } from './workbench-store'
import { analyzeProject } from './project'

const urlPath = '/__ripple/api/project/read-only-analysis'
const roots: string[] = []
let server: ViteDevServer
let origin: string

function git(root: string, ...args: string[]): string {
  return execFileSync('git', [
    '-C', root, '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Ripple Test', '-c', 'user.email=test@example.invalid', ...args,
  ], { encoding: 'utf8' }).trim()
}

function commit(root: string) {
  git(root, 'add', '.')
  git(root, 'commit', '-qm', 'snapshot')
}

function fixture(projectId: string, badSyntax = false) {
  const root = mkdtempSync(path.join(tmpdir(), 'ripple-analysis-http-'))
  roots.push(root)
  git(root, 'init', '-q')
  writeFileSync(path.join(root, 'App.tsx'), badSyntax
    ? 'export const invalid = (' : 'import "./theme.css"; export const App = () => <main className="card">分析</main>\n')
  writeFileSync(path.join(root, 'theme.css'), '/* 字节 */ :root{--ink:blue} .card{color:var(--ink)}\n')
  commit(root)
  return registered(projectId, root)
}

function registered(projectId: string, root: string, repository = 'fixture/http') {
  const snapshot = captureFrozenSourceSnapshot(root)
  const { sourceDigest, gitHead, rootTree } = snapshot
  const expected = { projectId, repository, gitHead: gitHead!, rootTree: rootTree!, sourceDigest }
  return { root: snapshot.root, snapshot, expected }
}

type Registration = NonNullable<ReturnType<ReadOnlyAnalysisHost['resolveProject']>>
let project: ReturnType<typeof fixture>
let drift: ReturnType<typeof fixture>
let registry: Map<string, Registration>
let lookups = 0

// Vite can substitute 5173 for port zero. Let Node bind an ephemeral port.
async function listenLocal(instance: ViteDevServer) {
  const http = instance.httpServer!
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
}

beforeAll(async () => {
  project = fixture('registered-project')
  const missing = registered('missing-receipt', project.root)
  const forged = registered('forged-verification', project.root)
  const badSignature = registered('bad-signature', project.root)
  const badPin = registered('bad-build-pin', project.root)
  const redirected = registered('redirected-project', project.root)
  drift = fixture('drifted-project')
  const broken = fixture('analysis-failure', true)
  const fixedRoot = process.env.RIPPLE_HOST_PRODUCER_FIXED_PROJECT
  const fixed = fixedRoot ? registered('test-only:webportflio', fixedRoot, 'allanhue/webportflio') : undefined
  const fixtures = [project, registered('second-project', project.root), missing, forged, badSignature, badPin, redirected, drift, broken, ...(fixed ? [fixed] : [])]
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const issue = createHostRegistryIssuerV1({ projects: fixtures.map(({ root, expected }) => ({
    checkoutRoot: root, binding: expected,
  })), privateKey })
  const pin = measureAnalyzerSourceBuild()
  registry = new Map(fixtures.map(({ root, expected }) => [expected.projectId, {
    checkoutRoot: root, expected, publicKey, analyzerBuildPin: pin, issueReceipt: () => issue(expected.projectId),
  }]))
  const override = (projectId: string, changes: Partial<Registration>) =>
    registry.set(projectId, { ...registry.get(projectId)!, ...changes })
  override(missing.expected.projectId, { issueReceipt: () => ({ status: 'unavailable', reason: 'signing-unavailable' }) })
  override(forged.expected.projectId, {
    issueReceipt: () => ({
      status: 'issued', receipt: { status: 'verified', binding: forged.expected },
    }) as unknown as HostRegistryIssueResultV1,
  })
  override(badSignature.expected.projectId, {
    issueReceipt: () => {
      const issued = issue(badSignature.expected.projectId)
      if (issued.status !== 'issued') throw new Error(JSON.stringify(issued))
      const signature = Buffer.from(issued.receipt.signature, 'base64url')
      signature[0] ^= 1
      return { status: 'issued', receipt: { ...issued.receipt, signature: signature.toString('base64url') } }
    },
  })
  override(badPin.expected.projectId, { analyzerBuildPin: { ...pin, buildSha256: '0'.repeat(64) } })
  const driftReceipt = issue(drift.expected.projectId)
  expect(driftReceipt.status).toBe('issued')
  override(drift.expected.projectId, { issueReceipt: () => driftReceipt })
  const linkRoot = mkdtempSync(path.join(tmpdir(), 'ripple-analysis-redirect-'))
  roots.unshift(linkRoot)
  const checkoutLink = path.join(linkRoot, 'checkout')
  symlinkSync(project.root, checkoutLink, process.platform === 'win32' ? 'junction' : 'dir')
  override(redirected.expected.projectId, { checkoutRoot: checkoutLink })

  server = await createServer({ configFile: false, logLevel: 'silent',
    plugins: [localProjectApiPlugin({ readOnlyAnalysisHost: { resolveProject(projectId) {
      lookups += 1
      return registry.get(projectId)
    } } })],
    server: { host: '127.0.0.1', port: 0 },
  })
  await listenLocal(server)
  origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
}, 30_000)

afterAll(async () => {
  await server?.close()
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

const post = (body: unknown, requestOrigin = origin, suffix = '') => fetch(origin + urlPath + suffix, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: requestOrigin }, body: JSON.stringify(body),
})

async function failed(projectId: string, status: number, code: string, hostReceiptStatus: string) {
  const response = await post({ projectId })
  expect(response.status).toBe(status)
  expect(await response.json()).toEqual({ code, hostReceiptStatus, producerEvidenceStatus: 'unavailable' })
}

type Failure = 'history-storage-invalid' | 'history-storage-unavailable'

function gate() {
  let open!: () => void
  const wait = new Promise<void>(resolve => { open = resolve })
  return { wait, open }
}

function historyScope() {
  const previous = process.env.RIPPLE_WORKBENCH_STATE_DIR
  const root = mkdtempSync(path.join(tmpdir(), 'ripple-http-history-'))
  process.env.RIPPLE_WORKBENCH_STATE_DIR = root
  const servers: ViteDevServer[] = []
  const pending = new Set<Promise<unknown>>()
  const releases = new Set<() => void>()
  let closed = false

  function guard() {
    if (workbenchStateRoot() !== path.resolve(root)) throw new Error('history root escaped')
  }

  function track<T>(task: Promise<T>) {
    pending.add(task)
    const done = () => pending.delete(task)
    void task.then(done, done)
    return task
  }

  function hashes() {
    guard()
    return readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => createHash('sha256').update(readFileSync(path.join(entry.parentPath, entry.name))).digest('hex'))
      .sort()
  }

  async function start(code?: Failure, paused = false) {
    guard()
    const storage = createReadOnlyAnalysisHistoryService()
    const entered = gate()
    const resume = gate()
    releases.add(resume.open)
    const instance = await createServer({ configFile: false, logLevel: 'silent',
      plugins: [localProjectApiPlugin({
        readOnlyAnalysisHost: { resolveProject: id => registry.get(id) },
        readOnlyAnalysisHistory: {
          capture(value) {
            return track((async () => {
              entered.open()
              if (paused) await resume.wait
              guard()
              if (code) throw new Error(code)
              return storage.capture(value)
            })())
          },
          list(id, limit) {
            guard()
            return storage.list(id, limit)
          },
        },
      })],
      server: { host: '127.0.0.1', port: 0 },
    })
    servers.push(instance)
    instance.httpServer!.prependListener('request', (_req, res) => {
      track(new Promise<void>(resolve => {
        res.once('finish', resolve)
        res.once('close', resolve)
      }))
    })
    await listenLocal(instance)
    const origin = 'http://127.0.0.1:' + (instance.httpServer!.address() as AddressInfo).port
    function request(suffix: string, body?: string) {
      if (closed) throw new Error('history scope closed')
      return track(fetch(origin + '/__ripple/api/project/read-only-history' + suffix, {
        method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', origin }, body,
      }))
    }
    return { entered: entered.wait, release: resume.open,
      capture: (projectId = project.expected.projectId) => request('/capture', JSON.stringify({ projectId })),
      list: () => request('?projectId=' + encodeURIComponent(project.expected.projectId) + '&limit=100'),
    }
  }

  async function close() {
    closed = true
    for (const release of releases) release()
    // A response close does not settle an outstanding storage promise.
    while (pending.size) await Promise.allSettled([...pending])
    await Promise.all(servers.map(instance => instance.close()))
    guard()
    if (previous === undefined) delete process.env.RIPPLE_WORKBENCH_STATE_DIR
    else process.env.RIPPLE_WORKBENCH_STATE_DIR = previous
    rmSync(root, { recursive: true, force: true })
    expect(existsSync(root)).toBe(false)
    expect(pending.size).toBe(0)
    expect(servers.every(instance => !instance.httpServer?.listening)).toBe(true)
  }

  return { hashes, close, start(code?: Failure, paused = false) {
    if (closed) throw new Error('history scope closed')
    return track(start(code, paused))
  } }
}

const historyTest = it.extend<{ scope: ReturnType<typeof historyScope> }>({
  scope: async ({}, use) => {
    const scope = historyScope()
    try { await use(scope) } finally { await scope.close() }
  },
})

describe('registered read-only analysis over HTTP', () => {
  it('fails closed when the server is started without a trusted host', () => {
    expect(createLocalProjectReadOnlyAnalysis()('registered-project')).toEqual({
      status: 'failed', code: 'host-config-unavailable',
      hostReceiptStatus: 'unavailable', producerEvidenceStatus: 'unavailable',
    })
  })

  it('projects the independently verified frozen graph into exactly seven fields', async () => {
    const { expected, root, snapshot } = project
    const { gitHead, ...identity } = expected
    const direct = adaptSourceGraph({ graph: analyzeProject(snapshot), snapshot, registry: { ...identity, head: gitHead } })
    if (direct.status !== 'available-content-only') throw new Error(JSON.stringify(direct))
    const response = await post({ projectId: expected.projectId })
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      projectId: expected.projectId, sourceDigest: expected.sourceDigest, graphDigest: direct.result.digest,
      mappingCount: 1, unresolvedCount: direct.result.canonical.unresolved.length,
      hostReceiptStatus: 'verified', producerEvidenceStatus: 'available-producer-evidence',
    })
    expect(git(root, 'status', '--porcelain')).toBe('')
    expect(git(root, 'rev-parse', 'HEAD')).toBe(expected.gitHead)
  }, 40_000)

  historyTest('captures a verified history record and reads it back through the isolated history API', async ({ scope }) => {
    const service = await scope.start()
    const capture = await service.capture()
    expect(capture.status).toBe(201)
    const saved = await capture.json() as { recordId: string; deduplicated: boolean; summary: { graphDigest: string } }
    expect(saved.recordId).toMatch(/^[a-f0-9]{64}$/)
    expect(saved.deduplicated).toBe(false)
    expect(saved.summary.graphDigest).toMatch(/^[a-f0-9]{64}$/)
    const repeat = await service.capture()
    expect(repeat.status).toBe(200)
    expect(await repeat.json()).toMatchObject({ deduplicated: true, recordId: saved.recordId })
    const history = await service.list()
    expect(history.status).toBe(200)
    expect((await history.json()).records).toHaveLength(1)
  }, 90_000)

  for (const code of ['history-storage-invalid', 'history-storage-unavailable'] as const) {
    historyTest('returns only an error code for ' + code, async ({ scope }) => {
      const service = await scope.start(code)
      const before = scope.hashes()
      const response = await service.capture()
      expect(response.status).toBe(503)
      expect(await response.json()).toStrictEqual({ code })
      expect(scope.hashes()).toEqual(before)
    })
  }

  historyTest('does not leak proof fields or alter another project on storage failure', async ({ scope }) => {
    const good = await scope.start()
    expect((await good.capture()).status).toBe(201)
    const before = scope.hashes()
    expect(before).toHaveLength(1)
    const bad = await scope.start('history-storage-unavailable')
    const response = await bad.capture('second-project')
    expect(response.status).toBe(503)
    expect(await response.json()).toStrictEqual({ code: 'history-storage-unavailable' })
    expect(scope.hashes()).toEqual(before)
  })

  it('drains paused storage on exceptional exit and restores the prior state directory', async () => {
    const previous = process.env.RIPPLE_WORKBENCH_STATE_DIR
    const scope = historyScope()
    let request: Promise<Response> | undefined
    const interrupted = async () => {
      try {
        const service = await scope.start('history-storage-invalid', true)
        request = service.capture()
        await service.entered
        throw new Error('simulated test interruption')
      } finally {
        await scope.close()
      }
    }
    await expect(interrupted()).rejects.toThrow('simulated test interruption')
    expect((await request)?.status).toBe(503)
    expect(process.env.RIPPLE_WORKBENCH_STATE_DIR).toBe(previous)
  })

  historyTest('late failure cannot reset a second pending injection', async ({ scope }) => {
    const a = await scope.start('history-storage-invalid', true)
    const b = await scope.start('history-storage-unavailable', true)
    const late = a.capture()
    await a.entered
    const next = b.capture()
    await b.entered
    a.release()
    const first = await late
    expect(first.status).toBe(503)
    expect(await first.json()).toStrictEqual({ code: 'history-storage-invalid' })
    b.release()
    const second = await next
    expect(second.status).toBe(503)
    expect(await second.json()).toStrictEqual({ code: 'history-storage-unavailable' })
  })

  it('rejects method, origin, query and caller-supplied authority before registry lookup', async () => {
    const before = lookups
    expect((await fetch(origin + urlPath)).status).toBe(405)
    expect((await post({ projectId: project.expected.projectId }, 'https://foreign.invalid')).status).toBe(403)
    expect((await post({ projectId: project.expected.projectId }, origin, '?head=caller')).status).toBe(400)
    for (const field of ['projectRoot', 'receipt', 'publicKey', 'analyzerBuildPin', 'verificationResult']) {
      const response = await post({ projectId: project.expected.projectId, [field]: 'caller-controlled' })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ code: 'invalid-request' })
    }
    expect(lookups).toBe(before)
    await failed(project.root, 404, 'project-unregistered', 'unavailable')
  })

  it('fails closed for a missing receipt, forged verified result and tampered signature', async () => {
    await failed('missing-receipt', 503, 'host-receipt-unavailable', 'unavailable')
    await failed('forged-verification', 409, 'host-receipt-rejected', 'rejected')
    await failed('bad-signature', 409, 'host-receipt-rejected', 'rejected')
  })

  it('returns no analysis summary with a wrong build pin', async () => {
    await failed('bad-build-pin', 503, 'producer-evidence-unavailable', 'verified')
  }, 20_000)

  it('rejects project drift even with a previously valid signed receipt', async () => {
    writeFileSync(path.join(drift.root, 'theme.css'), ':root{--ink:green}\n')
    commit(drift.root)
    await failed(drift.expected.projectId, 409, 'project-drift', 'rejected')
    await failed('redirected-project', 409, 'project-drift', 'rejected')
  })

  it('returns a public code when the Analyzer throws after receipt verification', async () => {
    await failed('analysis-failure', 503, 'analysis-failed', 'verified')
  })

  it.skipIf(!process.env.RIPPLE_HOST_PRODUCER_FIXED_PROJECT)('analyzes the pinned webportflio checkout through HTTP', async () => {
    const registration = registry.get('test-only:webportflio')!
    expect(registration.expected.gitHead).toBe('b244f857457d2a07f118155602eef9097fd322bd')
    const response = await post({ projectId: registration.expected.projectId })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      projectId: 'test-only:webportflio', sourceDigest: '8b290a1fad716fc674f572a93ad9256a509610925c1539d565afa115930a214c',
      graphDigest: 'f06aa70dfd13a88f0c32d33d00ffa368f8c984da9c567587cef47553952562d3', mappingCount: 252, unresolvedCount: 253,
      hostReceiptStatus: 'verified', producerEvidenceStatus: 'available-producer-evidence',
    })
  }, 90_000)
})
