import { useEffect, useRef } from 'react';
import type { Controller } from './controller';
import { gamepadCodes } from './gamepadCodes';

export function useGamepadNavigation(
  controller: Controller,
  enabled: boolean,
  onMenu: () => void,
  allowStart = true,
) {
  const settings = useRef({ enabled, onMenu, allowStart });
  settings.current = { enabled, onMenu, allowStart };
  useEffect(() => {
    let raf = 0,
      previous = new Set<string>(),
      previousDirection = 0,
      lastMove = 0;
    const frame = (now: number) => {
      const { enabled, onMenu, allowStart } = settings.current;
      const prefs = controller.prefs;
      const pad = navigator.getGamepads?.()[prefs.gamepadIndex];
      const held = new Set(gamepadCodes(pad, prefs.deadzone));
      const { confirm, back } = prefs.gamepadMenu;
      const edge = (code: string) => held.has(code) && !previous.has(code);
      const canNavigate = enabled && !document.querySelector('.listening');
      const directional = (code: string) => code !== confirm && code !== back && held.has(code);
      const direction =
        directional('b13') || directional('axis1+')
          ? 1
          : directional('b12') || directional('axis1-')
            ? -1
            : 0;
      if (canNavigate) {
        const root = document.querySelector('.overlay') ?? document.querySelector('main');
        const focusables = Array.from(
          root?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),summary',
          ) ?? [],
        ).filter((el) => el.getClientRects().length > 0);
        if (edge(back) || (allowStart && confirm !== 'b9' && back !== 'b9' && edge('b9'))) {
          controller.consumeMenuPress(edge(back) ? back : 'b9');
          onMenu();
        } else {
          if (direction && (direction !== previousDirection || now - lastMove > 220)) {
            const index = focusables.indexOf(document.activeElement as HTMLElement);
            const next =
              index < 0
                ? direction > 0
                  ? 0
                  : focusables.length - 1
                : (index + direction + focusables.length) % focusables.length;
            focusables[next]?.focus();
            lastMove = now;
          }
          const active = document.activeElement as HTMLElement;
          if (edge(confirm)) {
            controller.consumeMenuPress(confirm);
            if (
              focusables.includes(active) &&
              (active instanceof HTMLButtonElement ||
                (active instanceof HTMLInputElement && active.type === 'checkbox') ||
                active.tagName === 'SUMMARY')
            )
              active.click();
            else focusables[0]?.focus();
          }
          const horizontal =
            directional('b15') && edge('b15') ? 1 : directional('b14') && edge('b14') ? -1 : 0;
          if (horizontal && focusables.includes(active) && active instanceof HTMLSelectElement) {
            active.selectedIndex = Math.max(
              0,
              Math.min(active.options.length - 1, active.selectedIndex + horizontal),
            );
            active.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }
      previous = held;
      previousDirection = direction;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [controller]);
}
