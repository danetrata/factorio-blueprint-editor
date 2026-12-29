import zlib from 'node:zlib'
import { test, expect } from '@playwright/test'
import { encodeBlueprint as encode, packVersion as version } from './helpers/encode-blueprint'
import { suppressOverlays } from './helpers/overlays'

/*
    A cut keeps its circuit wires to the buildings left behind, as the game's cut
    tool has since 2.0.7. A recording of Factorio 2.1.28 set the rules: the cursor
    shows a wire while it reaches, the wire comes back on returning to reach, and
    each paste of one cut connects. A copy drops the wires, and
    paste-wires.spec.ts pins that.
*/

type Page = import('@playwright/test').Page
type Point = { x: number; y: number }
type Wire = [number, number, number, number]

/** Building 1 is the one to cut. Lamp 2 stays, 4 tiles east. */
const besideLamp = (name: string, wires: Wire[], direction?: number): string =>
    encode({
        item: 'blueprint',
        version: version(2, 0, 55),
        entities: [
            { entity_number: 1, name, position: { x: 0.5, y: 0.5 }, direction },
            { entity_number: 2, name: 'small-lamp', position: { x: 4.5, y: 0.5 } },
        ],
        wires,
    })

const LAMPS = besideLamp('small-lamp', [[1, 1, 2, 1]])

const api = <T>(page: Page, name: string): Promise<T> =>
    page.evaluate((n: string) => (window as any).__fbe_test[n](), name)

const entityCount = (page: Page): Promise<number> => api(page, 'entityContainerCount')
const wireCount = (page: Page): Promise<number> => api(page, 'wireCount')
const previews = (page: Page): Promise<number> => api(page, 'outsideWirePreviews')

const screenOf = (page: Page, entityNumber: number): Promise<Point> =>
    page.evaluate((n: number) => (window as any).__fbe_test.entityScreenPosition(n), entityNumber)

const loadSource = (page: Page, source: string): Promise<void> =>
    page.evaluate(async (src: string) => {
        const t = (window as any).__fbe_test
        await t.loadBp(await t.getBlueprintOrBookFromSource(src))
    }, source)

/** Loads the blueprint and answers where a tile is, counted from lamp 2. */
async function load(page: Page, source: string): Promise<(x: number, y?: number) => Point> {
    await suppressOverlays(page)
    await page.goto('/')
    await page.waitForFunction(() => (window as any).__fbe_test !== undefined, { timeout: 60_000 })
    await loadSource(page, source)
    const start = await screenOf(page, 2)
    await page.mouse.move(start.x, start.y)
    const tile = async (): Promise<number> =>
        ((await screenOf(page, 2)).x - (await screenOf(page, 1)).x) / 4
    for (let i = 0; i < 20 && (await tile()) > 24; i++) await page.mouse.wheel(0, 100)
    const lamp = await screenOf(page, 2)
    const size = await tile()
    return (x, y = 0) => ({ x: lamp.x + x * size, y: lamp.y + y * size })
}

/** Takes building 1 with the given tool, which leaves it on the cursor. */
async function take(page: Page, key: 'KeyX' | 'KeyC'): Promise<void> {
    const at = await screenOf(page, 1)
    await page.keyboard.press(`ControlOrMeta+${key}`)
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x + 3, at.y + 3, { steps: 3 })
    await page.mouse.up()
    expect(await api(page, 'editorMode')).toBe('PAINT')
}

const cut = async (page: Page): Promise<void> => {
    await take(page, 'KeyX')
    expect(await entityCount(page)).toBe(1)
    expect(await wireCount(page)).toBe(0)
}

async function pasteAt(page: Page, at: Point): Promise<void> {
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.up()
}

/** The two connectors of each exported wire, the lamp's last. */
async function connectors(page: Page): Promise<number[][]> {
    const text = await api<string>(page, 'encodeCurrentResult')
    const { blueprint } = JSON.parse(
        zlib.inflateSync(Buffer.from(text.slice(1), 'base64')).toString()
    )
    const lamp = blueprint.entities.find((e: any) => e.name === 'small-lamp').entity_number
    return ((blueprint.wires ?? []) as Wire[])
        .map(([a, ca, , cb]) => (a === lamp ? [cb, ca] : [ca, cb]))
        .sort((a, b) => a[0] - b[0])
}

const CASES: [string, string, Wire[]][] = [
    [
        'constant-combinator',
        'red and green',
        [
            [1, 1, 2, 1],
            [1, 2, 2, 2],
        ],
    ],
    [
        'decider-combinator',
        'its input',
        [
            [1, 1, 2, 1],
            [1, 2, 2, 2],
        ],
    ],
    [
        'decider-combinator',
        'its output',
        [
            [1, 3, 2, 1],
            [1, 4, 2, 2],
        ],
    ],
    [
        'medium-electric-pole',
        'red and green',
        [
            [1, 1, 2, 1],
            [1, 2, 2, 2],
        ],
    ],
]

for (const [name, what, wires] of CASES) {
    test(`a cut ${name} keeps the wires on ${what}`, async ({ page }) => {
        const tile = await load(page, besideLamp(name, wires, 4))
        await cut(page)
        await page.mouse.move(tile(-4, 2).x, tile(-4, 2).y)
        expect(await previews(page)).toBe(2)
        await pasteAt(page, tile(-4, 2))
        expect(await entityCount(page)).toBe(2)
        expect(await connectors(page)).toEqual(wires.map(w => [w[1], w[3]]))
    })
}

test('a wire goes out of reach and comes back', async ({ page }) => {
    const tile = await load(page, LAMPS)
    await cut(page)
    const seen: number[] = []
    for (const x of [-10, -11, -10]) {
        await page.mouse.move(tile(x).x, tile(x).y)
        seen.push(await previews(page))
    }
    expect(seen).toEqual([1, 0, 1])

    await pasteAt(page, tile(-11))
    expect(await entityCount(page)).toBe(2)
    expect(await wireCount(page)).toBe(0)
    await pasteAt(page, tile(-10))
    expect(await entityCount(page)).toBe(3)
    expect(await wireCount(page)).toBe(1)
})

test('each paste of one cut connects, and undo takes one paste back whole', async ({ page }) => {
    const tile = await load(page, LAMPS)
    await cut(page)
    await pasteAt(page, tile(-3))
    await page.keyboard.press('KeyQ')
    expect(await previews(page)).toBe(0)
    await page.keyboard.press('ControlOrMeta+KeyV')
    await pasteAt(page, tile(-2, 2))
    expect(await entityCount(page)).toBe(3)
    expect(await wireCount(page)).toBe(2)

    await page.keyboard.press('KeyQ')
    await page.keyboard.press('Control+KeyZ')
    expect(await entityCount(page)).toBe(2)
    expect(await wireCount(page)).toBe(1)
})

for (const [what, key] of [
    ['turned', 'KeyR'],
    ['flipped', 'KeyH'],
]) {
    test(`a cut keeps its wires when ${what}`, async ({ page }) => {
        const wires: Wire[] = [[1, 3, 2, 1]]
        const tile = await load(page, besideLamp('decider-combinator', wires, 4))
        await cut(page)
        await page.mouse.move(tile(-4, 2).x, tile(-4, 2).y)
        await page.keyboard.press(key)
        expect(await previews(page)).toBe(1)
        await pasteAt(page, tile(-4, 3))
        expect(await connectors(page)).toEqual([[3, 1]])
    })
}

test('a copy shows and connects no outside wire, even after a cut', async ({ page }) => {
    const tile = await load(page, LAMPS)
    await cut(page)
    await pasteAt(page, tile(-4))
    expect(await wireCount(page)).toBe(1)
    await page.keyboard.press('KeyQ')

    await page.mouse.move(tile(-4).x, tile(-4).y)
    await page.keyboard.press('ControlOrMeta+KeyC')
    await page.mouse.down()
    await page.mouse.move(tile(-4).x + 3, tile(-4).y + 3, { steps: 3 })
    await page.mouse.up()
    await page.mouse.move(tile(-2, 2).x, tile(-2, 2).y)
    expect(await previews(page)).toBe(0)
    await pasteAt(page, tile(-2, 2))
    expect(await entityCount(page)).toBe(3)
    expect(await wireCount(page)).toBe(1)
})

test('a cut drops the wire to a building that is gone', async ({ page }) => {
    const tile = await load(page, LAMPS)
    await cut(page)
    await page.keyboard.press('KeyQ')
    await page.mouse.move(tile(0).x, tile(0).y)
    await page.keyboard.down('Control')
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(tile(0).x + 3, tile(0).y + 3, { steps: 3 })
    await page.mouse.up({ button: 'right' })
    await page.keyboard.up('Control')
    expect(await entityCount(page)).toBe(0)

    await page.keyboard.press('ControlOrMeta+KeyV')
    await pasteAt(page, tile(-2))
    expect(await entityCount(page)).toBe(1)
    expect(await wireCount(page)).toBe(0)
})

test('a cut held or pasted into another blueprint brings no outside wire', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    const tile = await load(page, LAMPS)
    await cut(page)
    await page.mouse.move(tile(-3).x, tile(-3).y)
    expect(await previews(page)).toBe(1)

    // The same entity numbers, so a wire matched by number alone would connect.
    await loadSource(page, besideLamp('small-lamp', []))
    const lamp = await screenOf(page, 2)
    await page.mouse.move(lamp.x, lamp.y + 60)
    await page.keyboard.press('ControlOrMeta+KeyV')
    expect(await previews(page)).toBe(0)
    await pasteAt(page, { x: lamp.x, y: lamp.y + 100 })
    expect(await entityCount(page)).toBe(3)
    expect(await wireCount(page)).toBe(0)
    expect(errors).toEqual([])
})
