import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'
import { suppressOverlays } from './helpers/overlays'

type Page = import('@playwright/test').Page

/*
    Two constant combinators joined by one green wire. The 2.0 `wires` form is
    [entity, connector, entity, connector], and 2 is the green circuit connector
    on a combinator's input side.
*/
const TWO_WIRED = encode({
    item: 'blueprint',
    version: version(2, 0, 55),
    entities: [
        { entity_number: 1, name: 'constant-combinator', position: { x: 0.5, y: 0.5 } },
        { entity_number: 2, name: 'constant-combinator', position: { x: 2.5, y: 0.5 } },
    ],
    wires: [[1, 2, 2, 2]],
})

async function load(page: Page, source = TWO_WIRED): Promise<void> {
    await suppressOverlays(page)
    await page.goto('/')
    await page.waitForFunction(() => (window as any).__fbe_test !== undefined, { timeout: 60_000 })
    await page.evaluate(async (src: string) => {
        const t = (window as any).__fbe_test
        await t.loadBp(await t.getBlueprintOrBookFromSource(src))
    }, source)
}

const mode = (page: Page): Promise<string> =>
    page.evaluate(() => (window as any).__fbe_test.editorMode())

const saved = (page: Page): Promise<string | null> =>
    page.evaluate(() => localStorage.getItem('keybinds2'))

test('Alt + R holds a red wire and puts it back', async ({ page }) => {
    await load(page)
    await page.keyboard.press('Alt+KeyR')
    expect(await mode(page)).toBe('PAINT')
    await page.keyboard.press('Alt+KeyR')
    expect(await mode(page)).not.toBe('PAINT')
})

/** By element, since suppressOverlays leaves the pane under the canvas. */
async function openControls(page: Page): Promise<void> {
    await page.evaluate(() => {
        const names = [...document.querySelectorAll<HTMLElement>('.dg .property-name')]
        names.find(n => n.textContent === 'Edit Controls')?.click()
    })
}

test('the controls window changes, saves and resets a key', async ({ page }) => {
    await load(page)
    await openControls(page)
    const dialog = page.locator('#controls-dialog')
    const key = (action: string, slot = 'keyCombo') =>
        dialog.locator(`[data-action="${action}"][data-slot="${slot}"]`)
    const status = dialog.getByRole('status')

    // Every action has a row, and none fell through to its code name.
    await expect(dialog.getByText('Other', { exact: true })).toHaveCount(0)

    await key('rotate').click()
    await page.keyboard.press('Shift+KeyT')
    await expect(key('rotate')).toHaveText('Shift + T')
    expect(JSON.parse((await saved(page)) ?? '{}')).toEqual({ rotate: 'Shift+KeyT' })

    // The key is recorded, not run: E would open the inventory behind the window.
    await key('flipVertical', 'secondKeyCombo').click()
    await page.keyboard.press('KeyE')
    await expect(status).toContainText('Open or close the inventory')
    await dialog.getByText('Remove the key there').click()
    await expect(key('inventory')).toHaveText('Not set')
    expect(await page.evaluate(() => (window as any).__fbe_test.openDialogCount())).toBe(0)

    await key('mine').click()
    await key('mine').click({ button: 'middle' })
    await expect(key('mine')).toHaveText('Middle-click')
    await key('mine').click()
    await key('mine').click()
    await expect(key('mine')).toHaveText('Left-click')

    await key('undo').click()
    await page.keyboard.press('Escape')
    await expect(status).toHaveText('Nothing changed.')
    await expect(dialog).toBeVisible()

    await key('showInfo').click()
    await page.keyboard.press('ShiftLeft')
    await expect(key('showInfo')).toHaveText('Left Shift')

    await page.reload()
    await page.waitForFunction(() => (window as any).__fbe_test !== undefined)
    expect(await page.evaluate(() => (window as any).__fbe_test.keyCombos())).toEqual({
        rotate: 'Shift+KeyT',
        'flipVertical.second': 'KeyE',
        inventory: '',
        mine: 'ClickL',
        showInfo: 'ShiftLeft',
    })

    await openControls(page)
    await dialog.getByText('Reset everything').click()
    await expect(key('rotate')).toHaveText('R')
    expect(await saved(page)).toBeNull()
})

test('the controls window shows the whole warning about a shared key', async ({ page }) => {
    await load(page)
    await openControls(page)
    await page.locator('#controls-dialog button[data-action=flipHorizontal]').first().click()
    await page.keyboard.press('v')
    const status = page.locator('#controls-dialog [role=status]')
    await expect(status).toContainText('The same key is set for: Flip vertical')

    for (const size of [
        { width: 1280, height: 720 },
        { width: 390, height: 844 },
    ]) {
        await page.setViewportSize(size)
        const hidden = await status.evaluate(line => line.scrollHeight - line.clientHeight)
        expect(hidden, `${size.width} px wide`).toBe(0)
    }
})
