import { expect, it } from 'vite-plus/test'
import { createFrameCalls } from '../packages/website/src/frameCalls'

function make() {
    const editor = { drawing: true }
    const listeners: ((settings: object) => void)[] = []
    const made = createFrameCalls({
        editor,
        load: source => Promise.resolve(source === 'good'),
        read: () => Promise.resolve('0abc'),
        onEntityClick: listener => listeners.push(listener),
    })
    return {
        ...made,
        editor,
        click: (settings: object) => listeners.at(-1)?.(settings),
    }
}

it('loads and reads through the editor page', async () => {
    const { calls } = make()
    expect(await calls.load('good')).toBe(true)
    expect(await calls.load('bad')).toBe(false)
    expect(await calls.read()).toBe('0abc')
})

it('tells the page about an edit, and stays quiet before the page asks', () => {
    const { calls, edited } = make()
    edited()
    let edits = 0
    calls.onEdit(() => edits++)
    edited()
    edited()
    expect(edits).toBe(2)
})

it('gives the settings of a clicked building', () => {
    const { calls, click } = make()
    const seen: object[] = []
    calls.onClick(settings => seen.push(settings))
    click({ name: 'inserter' })
    expect(seen).toEqual([{ name: 'inserter' }])
})

it('stops and starts the drawing', () => {
    const { calls, editor } = make()
    calls.draw(false)
    expect(editor.drawing).toBe(false)
    calls.draw(true)
    expect(editor.drawing).toBe(true)
})
