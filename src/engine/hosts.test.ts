/** Unit tests for host behaviors beyond the S1–S6 catalog (Agent A). */

import { describe, expect, it } from 'vitest'
import { runProgram } from './index'

const logs = (events: Awaited<ReturnType<typeof runProgram>>) =>
  events.filter((e) => e.t === 'CONSOLE').map((e) => e.args.join(' '))
const err = (events: Awaited<ReturnType<typeof runProgram>>) =>
  events.find((e) => e.t === 'RUNTIME_ERROR')

describe('timers', () => {
  it('clearTimeout cancels a pending timer', async () => {
    const events = await runProgram(
      `const id = setTimeout(() => console.log('nope'), 10);
clearTimeout(id);
console.log('done');`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['done'])
  })

  it('setInterval fires repeatedly then is cleared', async () => {
    const events = await runProgram(
      `let n = 0;
const id = setInterval(() => {
  n += 1;
  console.log('tick ' + n);
  if (n === 3) clearInterval(id);
}, 5);`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['tick 1', 'tick 2', 'tick 3'])
  })

  it('queueMicrotask runs before the next macrotask', async () => {
    const events = await runProgram(
      `console.log('a');
setTimeout(() => console.log('timeout'), 0);
queueMicrotask(() => console.log('micro'));
console.log('b');`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['a', 'b', 'micro', 'timeout'])
  })
})

describe('async/await (engine ordering, not simulated)', () => {
  it('orders awaits as the real engine does', async () => {
    const events = await runProgram(
      `async function main() {
  console.log('1');
  await null;
  console.log('3');
}
console.log('0');
main();
console.log('2');`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['0', '1', '2', '3'])
  })
})

describe('browser DOM + simulate-event', () => {
  const code = `const btn = document.getElementById('demo');
btn.addEventListener('click', () => console.log('clicked'));
console.log('ready');`

  it('addEventListener registers but does not fire without an event', async () => {
    const events = await runProgram(code, { host: 'browser' })
    expect(logs(events)).toEqual(['ready'])
  })

  it('a simulated click fires the listener as a task', async () => {
    const events = await runProgram(code, {
      host: 'browser',
      simulateEvents: ['listener-1'],
    })
    expect(logs(events)).toEqual(['ready', 'clicked'])
    expect(events.some((e) => e.t === 'WEBAPI_ADD' && e.kind === 'event')).toBe(true)
  })

  it('getElementById returns null for an unknown id', async () => {
    const events = await runProgram(
      `console.log(document.getElementById('nope'));`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['null'])
  })
})

describe('errors', () => {
  it('surfaces a thrown error as RUNTIME_ERROR with a line', async () => {
    const events = await runProgram(
      `console.log('before');
throw new Error('kaboom');`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['before'])
    expect(err(events)?.message).toMatch(/kaboom/)
    expect(err(events)?.line).toBe(2)
  })

  it('reports a syntax error as a friendly RUNTIME_ERROR (no crash)', async () => {
    const events = await runProgram(`function (`, { host: 'browser' })
    expect(err(events)?.message).toMatch(/SyntaxError/)
    // EVAL_START and EVAL_DONE must still bracket the stream.
    expect(events[0].t).toBe('EVAL_START')
    expect(events[events.length - 1].t).toBe('EVAL_DONE')
  })

  it('node process.nextTick is absent in the browser → ReferenceError', async () => {
    const events = await runProgram(`process.nextTick(() => {});`, {
      host: 'browser',
    })
    expect(err(events)?.message).toMatch(/process/)
  })
})

describe('safety', () => {
  it('halts an infinite loop via the CPU budget instead of hanging', async () => {
    const events = await runProgram(`while (true) {}`, {
      host: 'browser',
    })
    expect(err(events)).toBeTruthy()
  }, 10000)

  it('caps a microtask flood', async () => {
    const events = await runProgram(
      `function flood() { Promise.resolve().then(flood); }
flood();`,
      { host: 'browser', stepBudget: 500 },
    )
    expect(err(events)?.message).toMatch(/budget|flood|infinite/i)
  }, 10000)
})

describe('stream discipline', () => {
  it('seq is monotonic from 1; EVAL_START first, EVAL_DONE last', async () => {
    const events = await runProgram(`console.log('x');`, { host: 'browser' })
    expect(events[0].t).toBe('EVAL_START')
    expect(events[events.length - 1].t).toBe('EVAL_DONE')
    for (let i = 0; i < events.length; i++) expect(events[i].seq).toBe(i + 1)
  })

  it('emits LOOP_TICK captions at decision points', async () => {
    const events = await runProgram(
      `setTimeout(() => console.log('t'), 0);`,
      { host: 'browser' },
    )
    const ticks = events.filter((e) => e.t === 'LOOP_TICK')
    expect(ticks.length).toBeGreaterThan(0)
    expect(ticks.every((t) => typeof (t as { why: string }).why === 'string')).toBe(true)
  })
})
