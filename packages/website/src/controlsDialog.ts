import EDITOR from '@fbe/editor'

/*
    The window that edits the keys. Every change applies and is saved at once,
    so there is no save button to forget.
*/

type Action = Parameters<Parameters<typeof EDITOR.forEachAction>[0]>[0]
type Slot = 'keyCombo' | 'secondKeyCombo'

/** Names follow the game's own control settings where the game has the control. */
const GROUPS: readonly (readonly [string, Readonly<Record<string, string>>])[] = [
    [
        'Building',
        {
            build: 'Build',
            mine: 'Mine',
            pipette: 'Pipette tool and clear cursor',
            rotate: 'Rotate',
            reverseRotate: 'Reverse rotate',
            flipHorizontal: 'Flip horizontal',
            flipVertical: 'Flip vertical',
            openEntityGUI: "Open object's GUI",
            copyEntitySettings: 'Copy entity settings',
            pasteEntitySettings: 'Paste entity settings',
            increaseTileBuildingArea: 'Larger tile building area',
            decreaseTileBuildingArea: 'Smaller tile building area',
        },
    ],
    [
        'Tools',
        {
            undo: 'Undo',
            redo: 'Redo',
            copperWire: 'Copper wire',
            redWire: 'Red wire',
            greenWire: 'Green wire',
        },
    ],
    [
        'View and windows',
        {
            moveUp: 'Move up',
            moveLeft: 'Move left',
            moveDown: 'Move down',
            moveRight: 'Move right',
            pan: 'Drag map',
            showInfo: 'Toggle Alt-mode',
            showInfoRight: 'Toggle Alt-mode, right key',
            inventory: 'Open or close the inventory',
            closeWindow: 'Close the window',
        },
    ],
    [
        'Quickbar',
        {
            ...Object.fromEntries(
                Array.from({ length: 10 }, (_, i) => [`quickbar${i + 1}`, `Shortcut ${i + 1}`])
            ),
            quickbarPage1: 'Select quickbar 1',
            quickbarPage2: 'Select quickbar 2',
            changeActiveQuickbar: 'Rotate active quickbars',
        },
    ],
    [
        'Only in this editor',
        {
            zoomIn: 'Zoom in',
            zoomOut: 'Zoom out',
            focus: 'Show the whole blueprint',
            selectGroup: 'Select buildings',
            copySelection: 'Copy by dragging',
            deleteSelection: 'Delete by dragging',
            moveEntityUp: 'Move the building up',
            moveEntityLeft: 'Move the building left',
            moveEntityDown: 'Move the building down',
            moveEntityRight: 'Move the building right',
            billOfMaterials: 'List of materials',
            appendBlueprint: 'Paste a blueprint string',
            takePicture: 'Save an image',
            clear: 'Start an empty blueprint',
            openOilFieldPlanner: 'Open the oil field planner website',
            showHelp: 'Show the help',
        },
    ],
]

const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta']
const MOUSE = ['ClickL', 'ClickM', 'ClickR', 'Click4', 'Click5']

function comboFrom(e: KeyboardEvent | PointerEvent, last: string): string {
    const held = [
        e.ctrlKey && 'Control',
        e.shiftKey && 'Shift',
        e.altKey && 'Alt',
        e.metaKey && 'Command',
    ]
    return [...held, last].filter(Boolean).join('+')
}

function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    className = ''
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag)
    node.textContent = text
    node.className = className
    return node
}

export function openControls(save: () => void): void {
    if (document.getElementById('controls-dialog')) return

    const dialog = make('dialog')
    dialog.id = 'controls-dialog'
    dialog.setAttribute('aria-labelledby', 'controls-title')
    const title = make('h2', 'Controls')
    title.id = 'controls-title'
    const status = make('p', 'Click a key, then press the new key or mouse button.')
    status.setAttribute('role', 'status')
    const list = make('div', '', 'controls-list')

    const names = new Map<string, string>()
    const actions = new Map<string, Action>()
    EDITOR.forEachAction(action => actions.set(action.name, action))
    const known = new Set(GROUPS.flatMap(([, group]) => Object.keys(group)))
    const rest = [...actions.values()].filter(a => !known.has(a.name))
    const groups = [
        ...GROUPS,
        ['Other', Object.fromEntries(rest.map(a => [a.name, a.prettyName]))] as const,
    ]

    let waiting: { action: Action; slot: Slot; button: HTMLButtonElement } | undefined
    const redraws: (() => void)[] = []
    const redraw = (): void => redraws.forEach(draw => draw())

    const stopWaiting = (): void => {
        waiting = undefined
        redraw()
    }

    const say = (text: string, ...more: Node[]): void => status.replaceChildren(text, ...more)

    const set = (action: Action, slot: Slot, combo: string): void => {
        action[slot] = combo
        save()
        stopWaiting()
        const name = names.get(action.name)
        if (combo === '') return say(`${name} has no key there now.`)

        const label = EDITOR.keyComboLabel(combo)
        const others = [...actions.values()].flatMap(other =>
            (['keyCombo', 'secondKeyCombo'] as const)
                .filter(s => other[s] === combo && !(other === action && s === slot))
                .map(s => ({ other, s }))
        )
        if (others.length === 0) return say(`${name} is now ${label}.`)
        const free = make('button', 'Remove the key there')
        free.onclick = () => {
            for (const { other, s } of others) other[s] = ''
            save()
            redraw()
            say(`${name} is now ${label}, and nothing else uses that key.`)
        }
        const users = [...new Set(others.map(o => names.get(o.other.name)))].join(', ')
        say(`${name} is now ${label}. The same key is set for: ${users}. `, free)
    }

    for (const [heading, group] of groups) {
        const rows = Object.entries(group).filter(([name]) => actions.has(name))
        if (rows.length === 0) continue
        list.append(make('h3', heading))
        for (const [name, label] of rows) {
            const action = actions.get(name)
            if (!action) continue
            names.set(name, label)
            const row = make('div', '', 'controls-row')
            row.append(make('span', label))
            for (const slot of ['keyCombo', 'secondKeyCombo'] as const) {
                const cell = make('span', '', 'controls-key')
                const which = slot === 'keyCombo' ? 'first key' : 'second key'
                const button = make('button')
                button.dataset.action = name
                button.dataset.slot = slot
                button.onclick = e => {
                    // A click that has just been recorded as the key ends here.
                    if (e.detail !== 0 && justSet) return
                    waiting = { action, slot, button }
                    redraw()
                    say(`Press the ${which} for: ${label}. Escape cancels.`)
                }
                const clear = make('button', '×', 'controls-clear')
                clear.title = 'Remove this key'
                clear.setAttribute('aria-label', `Remove the ${which} of ${label}`)
                clear.onclick = () => set(action, slot, '')
                redraws.push(() => {
                    const active = waiting?.button === button
                    const key = EDITOR.keyComboLabel(action[slot])
                    button.textContent = active ? 'Press a key' : key
                    button.classList.toggle('waiting', active)
                    button.classList.toggle('unset', !active && action[slot] === '')
                    button.setAttribute('aria-label', `${label}, ${which}: ${key}`)
                    clear.style.visibility = action[slot] === '' ? 'hidden' : 'visible'
                })
                cell.append(button, clear)
                row.append(cell)
            }
            const reset = make('button', 'Reset')
            reset.setAttribute('aria-label', `Reset ${label}`)
            reset.onclick = () => {
                action.resetKeyCombo()
                save()
                stopWaiting()
                say(`${label} is back to its default.`)
            }
            redraws.push(() => {
                const isDefault = action.usesDefaultKeyCombo && action.usesDefaultSecondKeyCombo
                reset.style.visibility = isDefault ? 'hidden' : 'visible'
            })
            row.append(reset)
            list.append(row)
        }
    }

    // Capture on the window, so the editor's own shortcuts do not see these keys.
    let justSet = false
    let loneModifier = ''
    const onKey = (e: KeyboardEvent): void => {
        e.stopImmediatePropagation()
        if (!waiting) return
        e.preventDefault()
        if (e.repeat) return
        const { action, slot } = waiting
        if (e.type === 'keyup') {
            // A modifier alone counts at its release, with nothing else pressed.
            if (loneModifier && e.code === loneModifier) set(action, slot, e.code)
            loneModifier = ''
        } else if (MODIFIER_KEYS.includes(e.key)) {
            loneModifier = loneModifier ? '' : e.code
        } else if (e.key === 'Escape' && action.name !== 'closeWindow') {
            stopWaiting()
            say('Nothing changed.')
        } else if (e.code) {
            loneModifier = ''
            set(action, slot, comboFrom(e, e.code))
        }
    }
    const onPointer = (e: PointerEvent): void => {
        justSet = false
        if (!waiting) return
        e.preventDefault()
        e.stopImmediatePropagation()
        const { action, slot, button } = waiting
        // The mouse counts on the waiting key only, so a click elsewhere cancels.
        if (e.target === button && MOUSE[e.button]) {
            justSet = true
            set(action, slot, comboFrom(e, MOUSE[e.button]))
        } else {
            stopWaiting()
            say('Nothing changed.')
        }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)

    const resetAll = make('button', 'Reset everything')
    resetAll.onclick = () => {
        EDITOR.resetKeybinds()
        save()
        stopWaiting()
        say('Every control is back to its default.')
    }
    const close = make('button', 'Close')
    close.onclick = () => dialog.close()
    const footer = make('footer')
    footer.append(resetAll, close)

    dialog.addEventListener('cancel', e => {
        if (waiting) e.preventDefault()
    })
    dialog.addEventListener('close', () => {
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('keyup', onKey, true)
        window.removeEventListener('pointerdown', onPointer, true)
        dialog.remove()
        document.getElementById('editor')?.focus()
    })
    redraw()
    dialog.append(title, status, list, footer)
    document.body.append(dialog)
    dialog.showModal()
    close.focus()
}
