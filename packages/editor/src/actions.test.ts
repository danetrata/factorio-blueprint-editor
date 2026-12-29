import { expect, it, vi } from 'vite-plus/test'
import { ActionRegistry, MouseButton } from './actions'

it('runs pending button and modifier releases before replacing them', () => {
    const calls: string[] = []
    const registry = new ActionRegistry({
        test: {
            trigger: { button: MouseButton.Left },
            modifiers: { shift: true },
            callbacks: {
                onPress: () => (calls.push('press'), true),
                onRelease: () => {
                    calls.push('release')
                },
            },
            modifierCallbacks: {
                onPress: () => (calls.push('modifier press'), true),
                onRelease: () => {
                    calls.push('modifier release')
                },
            },
        },
    })
    const action = registry.get('test')
    if (!action) throw new Error('test action missing')
    const modifiers = { shift: true }
    const pointer = { button: MouseButton.Left } as PointerEvent
    action.pressMod(modifiers, 'Shift')
    action.press(modifiers, pointer)
    // A keyup filtered by the editor never reaches the registry.
    action.pressMod(modifiers, 'Shift')
    action.press(modifiers, pointer)
    action.forceRelease()
    expect(calls).toEqual([
        'modifier press',
        'press',
        'modifier release',
        'modifier press',
        'release',
        'press',
        'release',
        'modifier release',
    ])
})

function keysOf(actions: Record<string, { combo: string; second?: string; works?: boolean }>) {
    const calls: string[] = []
    const registry = new ActionRegistry({})
    for (const [name, { combo, second, works }] of Object.entries(actions)) {
        registry.add(name, {
            second,
            callbacks: {
                onPress: () => (calls.push(name), works ?? true),
                onRelease: () => {
                    calls.push(`${name} ends`)
                },
            },
        })
        const action = registry.get(name)
        if (action) action.keyCombo = combo
    }
    class Key {
        public constructor(
            public code: string,
            public key: string
        ) {}
        public preventDefault() {}
    }
    vi.stubGlobal('KeyboardEvent', Key)
    const down = (code: string, key = code) => registry.pressKey(new Key(code, key) as never)
    const up = (code: string, key = code) => registry.releaseKey(new Key(code, key) as never)
    return { registry, calls, down, up }
}

it('runs an action by either key, and an unset key by neither', () => {
    const { registry, calls, down, up } = keysOf({ undo: { combo: 'KeyZ', second: 'KeyU' } })
    down('KeyU')
    up('KeyU')
    down('KeyZ')
    up('KeyZ')
    expect(calls).toEqual(['undo', 'undo ends', 'undo', 'undo ends'])
    const undo = registry.get('undo')
    if (undo) undo.keyCombo = ''
    down('KeyZ')
    expect(calls).toHaveLength(4)
})

it('keeps a paste with nothing to paste from flipping instead', () => {
    const { calls, down } = keysOf({
        flip: { combo: 'KeyV' },
        paste: { combo: 'Control+KeyV', works: false },
    })
    down('ControlLeft', 'Control')
    down('KeyV')
    expect(calls).toEqual(['paste'])
})

it('leaves Command to the browser, and ends a held key with it', () => {
    const { calls, down, up } = keysOf({ rotate: { combo: 'KeyR' }, move: { combo: 'KeyW' } })
    down('KeyW')
    down('MetaLeft', 'Meta')
    down('KeyR')
    // macOS sends no keyup for W here.
    up('MetaLeft', 'Meta')
    expect(calls).toEqual(['move', 'move ends'])
})

it('leaves Control + V to the clipboard when only V has an action', () => {
    const { calls, down } = keysOf({ flip: { combo: 'KeyV' } })
    down('ControlLeft', 'Control')
    down('KeyV')
    expect(calls).toEqual([])
})
