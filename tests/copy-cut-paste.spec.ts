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

const wireCount = (page: Page): Promise<number> =>
    page.evaluate(() => (window as any).__fbe_test.wireCount())

const entityCount = (page: Page): Promise<number> =>
    page.evaluate(() => (window as any).__fbe_test.entityContainerCount())

async function screenOf(page: Page, entityNumber: number): Promise<{ x: number; y: number }> {
    const at = await page.evaluate(
        (n: number) => (window as any).__fbe_test.entityScreenPosition(n),
        entityNumber
    )
    if (!at) throw new Error(`no entity ${entityNumber} in the loaded blueprint`)
    return at
}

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

async function sweep(page: Page, button: 'left' | 'right' = 'left'): Promise<void> {
    const from = await screenOf(page, 1)
    const to = await screenOf(page, 2)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down({ button })
    await page.mouse.move(to.x, to.y, { steps: 3 })
    await page.mouse.up({ button })
}

async function placeAt(page: Page, dy: number): Promise<void> {
    const at = await page.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }))
    await page.mouse.move(at.x, at.y + dy)
    await page.mouse.down()
    await page.mouse.up()
}

test('copy takes a tool, and paste repeats the last copy with its wire', async ({ page }) => {
    await load(page)
    await page.keyboard.press('ControlOrMeta+KeyC')
    await sweep(page)
    expect(await mode(page)).toBe('PAINT')
    await placeAt(page, 150)
    expect(await entityCount(page)).toBe(4)
    expect(await wireCount(page)).toBe(2)

    await page.keyboard.press('KeyQ')
    await page.keyboard.press('ControlOrMeta+KeyV')
    expect(await mode(page)).toBe('PAINT')
    await placeAt(page, -150)
    expect(await entityCount(page)).toBe(6)
    expect(await wireCount(page)).toBe(3)
})

test('cut removes the buildings, keeps them on the cursor, and undo brings them back', async ({
    page,
}) => {
    await load(page)
    await page.keyboard.press('ControlOrMeta+KeyX')
    await sweep(page)
    expect(await mode(page)).toBe('PAINT')
    expect(await entityCount(page)).toBe(0)
    await placeAt(page, 150)
    expect(await entityCount(page)).toBe(2)
    expect(await wireCount(page)).toBe(1)
    await page.keyboard.press('KeyQ')
    await page.keyboard.press('Control+KeyZ')
    await page.keyboard.press('Control+KeyZ')
    expect(await entityCount(page)).toBe(2)
    expect(await wireCount(page)).toBe(1)
})

for (const away of ['KeyQ', 'Escape', 'right-click']) {
    test(`${away} puts the cut tool away and removes nothing`, async ({ page }) => {
        await load(page)
        const at = await screenOf(page, 1)
        await page.mouse.move(at.x, at.y)
        await page.keyboard.press('ControlOrMeta+KeyX')
        if (away === 'right-click') await page.mouse.click(at.x, at.y, { button: 'right' })
        else await page.keyboard.press(away)
        expect(await entityCount(page)).toBe(2)
        // The next drag pans again.
        await page.mouse.move(at.x, at.y - 200)
        await page.mouse.down()
        expect(await mode(page)).toBe('PAN')
        await page.mouse.up()
    })
}
