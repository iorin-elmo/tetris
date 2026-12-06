import { expect, test, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/transport/server';
import { createGame } from '../../packages/engine/src/index';

async function meter(page: Page) {
  await page.addInitScript(() => {
    const record = { starts: 0, contexts: [] as AudioContext[] };
    (window as unknown as { audioMeter: typeof record }).audioMeter = record;
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) {
        super(options);
        record.contexts.push(this);
        const create = this.createOscillator.bind(this);
        this.createOscillator = () => {
          const node = create(),
            start = node.start.bind(node);
          node.start = (when?: number) => {
            record.starts++;
            start(when);
          };
          return node;
        };
      }
    };
  });
}
const starts = (page: Page) =>
  page.evaluate(() => (window as unknown as { audioMeter: { starts: number } }).audioMeter.starts);

test('real keyboard operations have immediate sound, a blocked move stays quiet, and volume zero mutes', async ({
  page,
}) => {
  await meter(page);
  await page.goto('/');
  await page.getByRole('button', { name: /40 LINES タイムアタック/ }).click();
  await expect(page.locator('.field')).toBeVisible();
  await page.keyboard.press('ArrowLeft', { delay: 50 });
  await expect.poll(() => starts(page)).toBe(1);
  await page.keyboard.press('KeyX');
  await expect.poll(() => starts(page)).toBe(2);
  await page.keyboard.press('KeyC');
  await expect.poll(() => starts(page)).toBe(4);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => starts(page)).toBe(6);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowLeft');
  const atWall = await starts(page);
  await page.keyboard.press('ArrowLeft', { delay: 50 });
  await page.waitForTimeout(100);
  expect(await starts(page)).toBe(atWall);
  await page.getByRole('button', { name: '設定を開く' }).click();
  await page.getByRole('button', { name: '画面・音', exact: true }).click();
  const volume = page.getByRole('slider', { name: /効果音/ });
  await volume.focus();
  await page.keyboard.press('Home');
  await expect(page.getByRole('button', { name: '効果音を確認' })).toBeDisabled();
  await page.getByRole('button', { name: /保存して閉じる/ }).click();
  await page.getByRole('button', { name: 'ゲームに戻る', exact: true }).click();
  await page.keyboard.press('ArrowRight', { delay: 50 });
  await page.keyboard.press('KeyC');
  await page.keyboard.press('ArrowUp');
  expect(await starts(page)).toBe(atWall);
  await page.getByRole('button', { name: '設定を開く' }).click();
  await page.getByRole('button', { name: '画面・音', exact: true }).click();
  await page.getByRole('slider', { name: /効果音/ }).focus();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: '効果音を確認' }).click();
  await expect.poll(() => starts(page)).toBe(atWall + 7);
});

test('online-only play unlocks audio and confirmed T-spin/REN/B2B are not doubled by echo or snapshots', async ({
  page,
  browser,
}) => {
  await meter(page);
  const app = createGameServer({ database: ':memory:', countdownMs: 700 });
  const port = await app.listen(0);
  const other = await browser.newContext(),
    guest = await other.newPage();
  for (const p of [page, guest])
    await p.addInitScript(
      (url) => localStorage.setItem('stacklane.preferences', JSON.stringify({ wsUrl: url })),
      `ws://127.0.0.1:${port}/ws`,
    );
  let echoed = false;
  await page.routeWebSocket('**/ws', (ws) => {
    const server = ws.connectToServer();
    server.onMessage((raw) => {
      const m = JSON.parse(raw.toString());
      ws.send(raw);
      if (!echoed && m.type === 'match.event' && m.kind === 'lock' && m.payload.spin === 'full') {
        echoed = true;
        ws.send(raw);
      }
    });
  });
  try {
    await page.goto('/');
    await page.getByRole('button', { name: /オンラインで遊ぶ/ }).click();
    await page.getByRole('button', { name: /新しい部屋を作る/ }).click();
    await expect(page.locator('.room-code')).toBeVisible();
    const code = (await page.locator('.room-code').textContent())!;
    await guest.goto(`/?room=${code}`);
    await guest.getByRole('button', { name: /コードで参加する/ }).click();
    await expect(page.locator('.member-row')).toHaveCount(2);
    await page.getByRole('button', { name: /対戦をはじめる/ }).click();
    await expect.poll(() => !!app.service.rooms.get(code)?.match).toBe(true);
    const match = app.service.rooms.get(code)!.match!,
      player = match.players[0];
    player.rules.lockDelayTicks = 600;
    player.state = createGame(1, player.rules);
    player.state.active = { kind: 'T', x: 3, y: 37, rotation: 3 };
    for (let x = 0; x < 10; x++) {
      if (x !== 4) player.state.board[37 * 10 + x] = 8;
      if (![3, 4, 5].includes(x)) player.state.board[38 * 10 + x] = 8;
    }
    player.state.board[39 * 10 + 3] = 8;
    player.state.b2b = true;
    player.state.streak = 2;
    await expect(page.locator('.field')).toBeVisible({ timeout: 10000 });
    expect(await starts(page)).toBe(0);
    await page.keyboard.press('KeyX');
    await expect.poll(() => player.state.active?.rotation).toBe(0);
    await expect.poll(() => starts(page)).toBe(2);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.clear-spin')).toHaveText('T-SPIN');
    await expect(page.locator('.clear-type')).toHaveText('DOUBLE');
    await expect.poll(() => starts(page)).toBe(9);
    expect(echoed).toBe(true);
    await page.waitForTimeout(350);
    expect(await starts(page)).toBe(9);
    await guest.keyboard.press('ArrowLeft');
    await guest.keyboard.press('ArrowUp');
    await page.waitForTimeout(150);
    expect(await starts(page)).toBe(9);
  } finally {
    await other.close();
    await app.close();
  }
});

test('synthesized effects produce finite distinct audio, decay to silence and increase REN pitch', async ({
  page,
}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/game/sound-design.ts';
    const { scheduleSound } = await import(path);
    const render = async (kind: string, ren = 0) => {
      const context = new OfflineAudioContext(1, 24000, 48000);
      scheduleSound(context, context.destination, kind, 0, ren);
      const data = (await context.startRendering()).getChannelData(0);
      let energy = 0,
        peak = 0,
        tail = 0,
        crossings = 0;
      for (let i = 0; i < data.length; i++) {
        if (!Number.isFinite(data[i])) throw new Error('Non-finite sample');
        energy += data[i] ** 2;
        peak = Math.max(peak, Math.abs(data[i]));
        if (i > 22000) tail = Math.max(tail, Math.abs(data[i]));
        if (i && data[i] > 0 && data[i - 1] <= 0) crossings++;
      }
      return { energy, peak, tail, crossings };
    };
    const kinds = ['move', 'rotate', 'touch', 'lock', 'tSpin', 'tetris', 'perfectClear'];
    return {
      effects: await Promise.all(kinds.map((kind) => render(kind))),
      ren1: await render('ren', 1),
      ren5: await render('ren', 5),
    };
  });
  for (const sound of result.effects) {
    expect(sound.energy).toBeGreaterThan(0.01);
    expect(sound.peak).toBeLessThan(1);
    expect(sound.tail).toBeLessThan(0.00001);
  }
  expect(new Set(result.effects.map((s) => Math.round(s.energy * 1000))).size).toBe(result.effects.length);
  expect(result.ren5.crossings).toBeGreaterThan(result.ren1.crossings);
});
