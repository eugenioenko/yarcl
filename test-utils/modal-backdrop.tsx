import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { Button, CommandPalette, Dialog, Drawer, Input } from '@yarcl/react';
import { page } from './page';

/** Checks that modal dismissal requires a complete pointer click on the backdrop in both brands. */
export function testModalBackdrop() {
  beforeEach(async () => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.mouse.move(0, 0);
  });
  afterEach(async () => { await page.mouse.up(); });

  for (const kind of ['dialog', 'right drawer', 'left drawer', 'command palette'] as const) {
    async function openEditor(closeOnBackdrop = true) {
      const changed = vi.fn();
      const props = {
        title: 'Edit group',
        trigger: <Button>Open editor</Button>,
        onOpenChange: changed,
        closeOnBackdrop,
        children: <Input aria-label="Group name" defaultValue="example-group" />,
      };
      const screen = await render(<main className="yarcl-root">{kind === 'dialog'
        ? <Dialog {...props} />
        : kind === 'command palette'
          ? <CommandPalette commands={[]} label="Edit group" trigger={props.trigger} onOpenChange={changed} inputValue="example-group" />
          : <Drawer {...props} side={kind === 'left drawer' ? 'left' : 'right'} />}</main>);
      await page.getByRole('button', { name: 'Open editor', exact: true }).click();
      const dialog = screen.container.querySelector('dialog')!;
      await expect.poll(() => dialog.matches(':modal')).toBe(true);
      changed.mockClear();
      const input = dialog.querySelector('input')!;
      const frame = dialog.getBoundingClientRect();
      const box = input.getBoundingClientRect();
      const y = box.top + box.height / 2;
      return {
        dialog, input, changed,
        inside: { x: kind === 'left drawer' ? box.left + 8 : box.right - 8, y },
        outside: { x: kind === 'left drawer' ? frame.right + 20 : frame.left - 20, y },
      };
    }

    async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y);
      await page.mouse.up();
    }

    test(`selecting text out of a ${kind} keeps it open`, async () => {
      const { dialog, input, changed, inside, outside } = await openEditor();
      await drag(inside, outside);
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
      expect(input.selectionEnd! - input.selectionStart!).toBeGreaterThan(0);
    });

    test(`pressing the backdrop and releasing inside a ${kind} keeps it open`, async () => {
      const { dialog, changed, inside, outside } = await openEditor();
      await drag(outside, inside);
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
    });

    test(`a complete backdrop click closes a ${kind} and restores focus`, async () => {
      const { dialog, changed, outside } = await openEditor();
      await page.mouse.click(outside.x, outside.y);
      await expect.poll(() => dialog.open).toBe(false);
      expect(changed).toHaveBeenCalledExactlyOnceWith(false);
      expect(document.activeElement?.textContent).toBe('Open editor');
    });

    test(`a short touch drag from the backdrop into a ${kind} keeps it open despite pointer capture`, async () => {
      const { dialog, changed, inside } = await openEditor();
      const box = dialog.getBoundingClientRect();
      const edge = kind === 'left drawer' ? box.right : box.left;
      const direction = kind === 'left drawer' ? -1 : 1;
      let captured = false;
      let releaseTarget: EventTarget | null = null;
      dialog.addEventListener('pointerup', (event) => {
        captured = dialog.hasPointerCapture(event.pointerId);
        releaseTarget = event.target;
      }, { once: true });
      await page.touch.drag({ x: edge - direction * 2, y: inside.y }, { x: edge + direction * 2, y: inside.y });
      expect(captured).toBe(true);
      expect(releaseTarget).toBe(dialog);
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
    });

    test(`a normal backdrop tap closes a ${kind}`, async () => {
      const { dialog, changed, outside } = await openEditor();
      await page.touch.tap(outside.x, outside.y);
      await expect.poll(() => dialog.open).toBe(false);
      expect(changed).toHaveBeenCalledExactlyOnceWith(false);
    });

    if (kind !== 'command palette') test(`a ${kind} with backdrop dismissal disabled stays open`, async () => {
      const { dialog, changed, outside } = await openEditor(false);
      await page.mouse.click(outside.x, outside.y);
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
      await page.keyboard.press('Escape');
      await expect.poll(() => dialog.open).toBe(false);
    });

    test(`a cancelled backdrop press does not dismiss a ${kind}`, async () => {
      const { dialog, changed, outside } = await openEditor();
      let pointerId = 0;
      dialog.addEventListener('pointerdown', (event) => { pointerId = event.pointerId; }, { once: true });
      await page.mouse.move(outside.x, outside.y);
      await page.mouse.down();
      dialog.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId }));
      await page.mouse.up();
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
      await page.mouse.click(outside.x, outside.y);
      await expect.poll(() => dialog.open).toBe(false);
    });

    test(`a ${kind} can dismiss after a text selection and reopen cleanly`, async () => {
      const { dialog, changed, inside, outside } = await openEditor();
      await drag(inside, outside);
      expect(dialog.open).toBe(true);
      await page.mouse.click(outside.x, outside.y);
      await expect.poll(() => dialog.open).toBe(false);
      await page.getByRole('button', { name: 'Open editor', exact: true }).click();
      await expect.poll(() => dialog.open).toBe(true);
      changed.mockClear();
      await drag(outside, inside);
      expect(dialog.open).toBe(true);
      expect(changed).not.toHaveBeenCalled();
    });
  }
}
