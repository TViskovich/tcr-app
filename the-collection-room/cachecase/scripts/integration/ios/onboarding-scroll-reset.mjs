// Onboarding regression check on the iOS Simulator: every walkthrough step
// must open at the top after Next/Back, even when the previous step was
// scrolled — settled, or still moving when the button was pressed. The
// second case is iOS-only (Fabric recycles the native scroll view with its
// scroll animation still running, see lib/onboarding/scroll-reset.ts), so the
// web UI tests cannot catch it.
//
// The real Next/Back handlers run inside the app: this script finds them by
// testID through Metro's Hermes inspector (no touch driver needed) and
// measures the step's heading block against its ScrollView.
//
// Prerequisites: a booted simulator with the development client installed,
// connected to a local-only Metro and signed in to a LOCAL account that has
// completed (or isn't offered) the introduction — the steps are opened through
// the Dashboard's App Guide route (cachecase-dev://app-guide?step=N).
// Run:  node scripts/integration/ios/onboarding-scroll-reset.mjs
// Env:  METRO_URL (default http://127.0.0.1:8090), SIM (default booted),
//       DEVICE (the simulator's name as Metro lists it, default "iPhone 17 Pro").
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

import WebSocket from 'ws';

const METRO = process.env.METRO_URL ?? 'http://127.0.0.1:8090';
const SIM = process.env.SIM ?? 'booted';
const DEVICE = process.env.DEVICE ?? 'iPhone 17 Pro';

// --- Hermes inspector --------------------------------------------------------
const targets = await (await fetch(`${METRO}/json/list`)).json();
// Metro lists one target per connected device ("app.cachecase.dev (<device name>)").
const target = targets.find((t) => t.title === `app.cachecase.dev (${DEVICE})`);
if (!target) {
  throw new Error(
    `No "app.cachecase.dev (${DEVICE})" debug target on ${METRO} (found: ${targets.map((t) => t.title).join(', ') || 'none'}). ` +
      'Is the dev client running? Set DEVICE to the simulator name if it differs.',
  );
}
// Expo only accepts debugger sockets from loopback whose Origin is the server's
// own base URL — so connect through METRO even when Metro advertises a LAN host.
const debugPath = new URL(target.webSocketDebuggerUrl);
const ws = new WebSocket(`${METRO.replace(/^http/, 'ws')}${debugPath.pathname}${debugPath.search}`, { origin: METRO });
await new Promise((resolve, reject) => {
  ws.once('open', resolve);
  ws.once('error', reject);
});
let nextId = 0;
const pending = new Map();
ws.on('message', (data) => {
  const msg = JSON.parse(String(data));
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
function evaluate(expression) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => reject(new Error(`inspector timeout: ${expression.slice(0, 60)}`)), 10000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      const r = msg.result;
      if (r?.exceptionDetails) reject(new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)));
      else resolve(r?.result?.value);
    });
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  });
}

// Helpers installed once in the app's JS runtime (development build only).
await evaluate(`(function () {
  function fibers(visit) {
    var hook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!hook) throw new Error('React DevTools hook missing');
    hook.renderers.forEach(function (_, rid) {
      hook.getFiberRoots(rid).forEach(function (root) {
        var stack = [root.current];
        while (stack.length) {
          var f = stack.pop();
          if (visit(f) === true) return;
          if (f.sibling) stack.push(f.sibling);
          if (f.child) stack.push(f.child);
        }
      });
    });
  }
  function byTestID(testID, test) {
    var found = null;
    fibers(function (f) {
      if (found || !f.memoizedProps || f.memoizedProps.testID !== testID) return false;
      for (var g = f; g; g = g.child) if (test(g)) { found = g; return true; }
      return false;
    });
    return found;
  }
  globalThis.__obPress = function (testID) {
    var f = byTestID(testID, function (g) { return g.memoizedProps && typeof g.memoizedProps.onPress === 'function'; });
    if (!f) return 'missing ' + testID;
    f.memoizedProps.onPress({ nativeEvent: {} });
    return 'ok';
  };
  function scrollView() {
    var f = byTestID('onboarding-scroll', function (g) { return g.stateNode && typeof g.stateNode.scrollToEnd === 'function'; });
    return f && f.stateNode;
  }
  globalThis.__obScrollToEnd = function (animated) {
    var sv = scrollView();
    if (!sv) return 'missing scroll';
    sv.scrollToEnd({ animated: animated });
    return 'ok';
  };
  // Scroll mid-animation, then press: the case that leaked the offset.
  globalThis.__obScrollThenPress = function (testID, delayMs) {
    var r = globalThis.__obScrollToEnd(true);
    if (r !== 'ok') return r;
    setTimeout(function () { globalThis.__obPress(testID); }, delayMs);
    return 'ok';
  };
  globalThis.__obMeasure = function () {
    globalThis.__obMeasured = null;
    var out = {};
    var left = 2;
    ['onboarding-scroll', 'onboarding-step-copy'].forEach(function (id) {
      // Measure the host node directly: Fabric only creates a view's public
      // instance (with measureInWindow) when something holds a ref to it.
      var f = byTestID(id, function (g) { return g.tag === 5 && g.stateNode && g.stateNode.node; });
      if (!f) { out[id] = null; if (--left === 0) globalThis.__obMeasured = out; return; }
      globalThis.nativeFabricUIManager.measureInWindow(f.stateNode.node, function (x, y, w, h) {
        out[id] = { y: y, h: h };
        if (--left === 0) globalThis.__obMeasured = out;
      });
    });
    return 'ok';
  };
  globalThis.__obStep = function () {
    var step = null;
    fibers(function (f) {
      var id = f.memoizedProps && f.memoizedProps.testID;
      if (typeof id === 'string' && id.indexOf('onboarding-step-') === 0 && id !== 'onboarding-step-copy') { step = Number(id.slice(16)); return true; }
      return false;
    });
    return step;
  };
  return 'ok';
})()`);

async function call(expr) {
  const r = await evaluate(expr);
  if (r !== 'ok') throw new Error(`${expr} → ${r}`);
}
/** How far the step's content is scrolled: heading top vs. ScrollView top (pt). */
async function offset() {
  await call('__obMeasure()');
  for (let i = 0; i < 20; i++) {
    await sleep(50);
    const m = await evaluate('globalThis.__obMeasured');
    if (m) {
      const scroll = m['onboarding-scroll'];
      const copy = m['onboarding-step-copy'];
      if (!scroll || !copy) throw new Error('step views not found');
      return Math.round((scroll.y - copy.y) * 10) / 10;
    }
  }
  throw new Error('measure timed out');
}

// --- Checks ------------------------------------------------------------------
let failed = 0;
function check(name, ok, detail) {
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed++;
}
const NAMES = ['Welcome', 'Upload anything', 'Collections', 'Build your showcase'];
// Settles the step-in animation and the window in which an inherited scroll
// is undone, so the next scroll counts as the collector's own.
const SETTLE_MS = 1800;

async function transition(label, button, expectStep, mode) {
  if (mode === 'moving') {
    await call(`__obScrollThenPress(${JSON.stringify(button)}, 120)`);
  } else {
    await call('__obScrollToEnd(false)');
    await sleep(300);
    await call(`__obPress(${JSON.stringify(button)})`);
  }
  await sleep(SETTLE_MS);
  const step = await evaluate('__obStep()');
  const y = await offset();
  check(`${label} (${mode === 'moving' ? 'pressed mid-scroll' : 'after scrolling'}) → ${NAMES[expectStep]} opens at the top`, step === expectStep && Math.abs(y) <= 1, `step ${step}, offset ${y}pt`);
}

try {
  for (const mode of ['settled', 'moving']) {
    // Development links: Welcome, then Upload anything. Each link's step is
    // part of the walkthrough's key, so this always remounts a fresh one.
    execFileSync('xcrun', ['simctl', 'openurl', SIM, 'cachecase-dev://app-guide?step=0']);
    await sleep(1500);
    execFileSync('xcrun', ['simctl', 'openurl', SIM, 'cachecase-dev://app-guide?step=1']);
    await sleep(3000);
    check(`[${mode}] Upload anything opens at the top`, Math.abs(await offset()) <= 1);
    await sleep(SETTLE_MS);
    await transition('Next', 'onboarding-next', 2, mode);
    await transition('Next', 'onboarding-next', 3, mode);
    await transition('Back', 'onboarding-back', 2, mode);
    await transition('Back', 'onboarding-back', 1, mode);
  }
  // A step still scrolls normally once it has opened.
  await call('__obScrollToEnd(false)');
  await sleep(400);
  const y = await offset();
  check('scrolling after a step opens still works', y > 100, `offset ${y}pt`);
} finally {
  ws.close();
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
