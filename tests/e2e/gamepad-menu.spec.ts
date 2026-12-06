import { expect, test, type Page } from '@playwright/test';

type TestPad = { buttons: { pressed: boolean }[]; axes: number[] };

function setButton(page: Page, index: number, pressed: boolean) {
  return page.evaluate(
    ({ index, pressed }) => {
      (window as unknown as { testPad: TestPad }).testPad.buttons[index].pressed = pressed;
    },
    { index, pressed },
  );
}

async function press(page: Page, index: number) {
  await setButton(page, index, true);
  await page.waitForTimeout(130);
  await setButton(page, index, false);
  await page.waitForTimeout(50);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      id: 'Test Pad',
      connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    (window as unknown as { testPad: typeof pad }).testPad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  });
});

test('menu bindings default to A/B for older saves and can be remapped using the pad', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('stacklane.preferences')) {
      localStorage.setItem('stacklane.preferences', JSON.stringify({ dasMs: 200, volume: 0.4 }));
    }
  });
  await page.goto('/');
  const settings = page.getByRole('heading', { name: 'プレイ設定' });
  await press(page, 1);
  await expect(settings).toBeVisible();
  await expect(page.getByLabel('DAS (ms)')).toHaveValue('200');
  const confirm = page.getByRole('button', { name: /^ゲームパッドの決定：/ });
  const back = page.getByRole('button', { name: /^ゲームパッドの戻る：/ });
  await expect(confirm).toHaveText('b0');
  await expect(back).toHaveText('b1');

  // The button that opens capture must not assign itself, even if held.
  await confirm.focus();
  await setButton(page, 0, true);
  await expect(confirm).toHaveText('入力待ち…');
  await page.waitForTimeout(150);
  await expect(confirm).toHaveText('入力待ち…');
  await setButton(page, 0, false);
  await press(page, 2);
  await expect(confirm).toHaveText('b2');

  await back.focus();
  await press(page, 2);
  await expect(back).toHaveText('入力待ち…');
  await setButton(page, 1, true);
  await expect(back).toHaveText('b1');
  // The newly assigned button must not dismiss the modal until pressed again.
  await page.waitForTimeout(150);
  await expect(settings).toBeVisible();
  await setButton(page, 1, false);
  await page.waitForTimeout(50);
  await back.click();
  await press(page, 3);
  await expect(back).toHaveText('b3');

  await press(page, 1);
  await expect(settings).toBeVisible();
  await press(page, 3);
  await expect(settings).not.toBeVisible();
  await page.reload();
  await press(page, 1);
  await expect(settings).not.toBeVisible();
  await press(page, 3);
  await expect(settings).toBeVisible();
  await expect(confirm).toHaveText('b2');
  await expect(back).toHaveText('b3');
  await press(page, 3);

  const mode = page.getByRole('button', { name: /40 LINES タイムアタック/ });
  await mode.focus();
  await press(page, 0);
  await expect(mode).toBeVisible();
  await press(page, 2);
  await expect(mode).not.toBeVisible();
  await press(page, 9);
  await expect(page.getByRole('heading', { name: 'PAUSED' })).toBeVisible();
  await press(page, 3);
  await expect(page.getByRole('heading', { name: 'PAUSED' })).not.toBeVisible();
});

test('assigning an occupied menu button swaps the bindings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定を開く' }).click();
  const confirm = page.getByRole('button', { name: /^ゲームパッドの決定：/ });
  const back = page.getByRole('button', { name: /^ゲームパッドの戻る：/ });
  await confirm.click();
  await press(page, 1);
  await expect(confirm).toHaveText('b1');
  await expect(back).toHaveText('b0');
});

test('play and menu can share Start as the pause and back button', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'stacklane.preferences',
      JSON.stringify({ gamepadMenu: { confirm: 'b0', back: 'b9' } }),
    ),
  );
  await page.addInitScript(() => {
    // Deliver the next press on a display frame between two 60 Hz game ticks.
    const raf = window.requestAnimationFrame.bind(window);
    let last = 0;
    let heldFrame = -1;
    window.requestAnimationFrame = (callback) =>
      raf((now) => {
        if (document.documentElement.hasAttribute('data-press-start')) {
          document.documentElement.removeAttribute('data-press-start');
          (window as unknown as { testPad: TestPad }).testPad.buttons[9].pressed = true;
          heldFrame = now;
        }
        if (now !== heldFrame) last = now;
        callback(last);
      });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /40 LINES タイムアタック/ }).click();
  await press(page, 9);
  const paused = page.getByRole('heading', { name: 'PAUSED' });
  await expect(paused).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-press-start', ''));
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }),
  );
  await expect(paused).not.toBeVisible();
  await setButton(page, 9, false);
});

test('an assigned stick direction runs only the menu action', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定を開く' }).click();
  const confirm = page.getByRole('button', { name: /^ゲームパッドの決定：/ });
  await confirm.click();
  const setAxis = (value: number) =>
    page.evaluate((v) => {
      (window as unknown as { testPad: TestPad }).testPad.axes[1] = v;
    }, value);
  await setAxis(1);
  await expect(confirm).toHaveText('axis1+');
  await setAxis(0);
  await press(page, 1);
  const mode = page.getByRole('button', { name: /40 LINES タイムアタック/ });
  await mode.focus();
  await setAxis(1);
  await expect(mode).not.toBeVisible();
});
