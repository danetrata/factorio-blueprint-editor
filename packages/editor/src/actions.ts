import G from './common/globals'

export enum MouseButton {
    Left = 0,
    Middle = 1,
    Right = 2,
    Fourth = 3,
    Fifth = 4,
}

// https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_key_values
type ModifierKey = 'Control' | 'Shift' | 'Alt' | 'Meta'

/**
 * Intersection of codes emitted by Firefox and Chrome on all platforms listed on
 * https://github.com/mdn/content/blob/16ab3138acadc039e018361916a8264a359be774/files/en-us/web/api/ui_events/keyboard_event_code_values/index.md
 */
type KeyCode =
    | 'AltLeft'
    | 'AltRight'
    | 'ArrowDown'
    | 'ArrowLeft'
    | 'ArrowRight'
    | 'ArrowUp'
    | 'Backquote'
    | 'Backslash'
    | 'Backspace'
    | 'BracketLeft'
    | 'BracketRight'
    | 'CapsLock'
    | 'Comma'
    | 'ContextMenu'
    | 'ControlLeft'
    | 'ControlRight'
    | 'Delete'
    | 'Digit0'
    | 'Digit1'
    | 'Digit2'
    | 'Digit3'
    | 'Digit4'
    | 'Digit5'
    | 'Digit6'
    | 'Digit7'
    | 'Digit8'
    | 'Digit9'
    | 'End'
    | 'Enter'
    | 'Equal'
    | 'Escape'
    | 'F1'
    | 'F10'
    | 'F11'
    | 'F12'
    | 'F13'
    | 'F14'
    | 'F15'
    | 'F16'
    | 'F17'
    | 'F18'
    | 'F19'
    | 'F2'
    | 'F20'
    | 'F3'
    | 'F4'
    | 'F5'
    | 'F6'
    | 'F7'
    | 'F8'
    | 'F9'
    | 'Home'
    | 'IntlBackslash'
    | 'IntlRo'
    | 'IntlYen'
    | 'KeyA'
    | 'KeyB'
    | 'KeyC'
    | 'KeyD'
    | 'KeyE'
    | 'KeyF'
    | 'KeyG'
    | 'KeyH'
    | 'KeyI'
    | 'KeyJ'
    | 'KeyK'
    | 'KeyL'
    | 'KeyM'
    | 'KeyN'
    | 'KeyO'
    | 'KeyP'
    | 'KeyQ'
    | 'KeyR'
    | 'KeyS'
    | 'KeyT'
    | 'KeyU'
    | 'KeyV'
    | 'KeyW'
    | 'KeyX'
    | 'KeyY'
    | 'KeyZ'
    | 'Minus'
    | 'NumLock'
    | 'Numpad0'
    | 'Numpad1'
    | 'Numpad2'
    | 'Numpad3'
    | 'Numpad4'
    | 'Numpad5'
    | 'Numpad6'
    | 'Numpad7'
    | 'Numpad8'
    | 'Numpad9'
    | 'NumpadAdd'
    | 'NumpadComma'
    | 'NumpadDecimal'
    | 'NumpadDivide'
    | 'NumpadEnter'
    | 'NumpadEqual'
    | 'NumpadMultiply'
    | 'NumpadSubtract'
    | 'PageDown'
    | 'PageUp'
    | 'Period'
    | 'Quote'
    | 'Semicolon'
    | 'ShiftLeft'
    | 'ShiftRight'
    | 'Slash'
    | 'Space'
    | 'Tab'

interface Modifiers {
    control?: boolean
    shift?: boolean
    alt?: boolean
    /** The Command key on a Mac, and the Windows key elsewhere. */
    command?: boolean
}

interface Callbacks {
    /**
     * Return `true` to indicate that the action succeeded.
     *
     * Note that `onRelease` won't be called if this callback hasn't succeeded.
     */
    onPress: () => boolean
    onRelease?: () => void
}

interface IMouseTrigger {
    button: MouseButton // | number
}

interface IKeyboardTrigger {
    code: KeyCode // | string
}

type ITrigger = IMouseTrigger | IKeyboardTrigger

type TriggerEvent = PointerEvent | KeyboardEvent

interface IAction {
    /** Absent for an action that has no key until the person sets one. */
    trigger?: ITrigger
    modifiers?: Modifiers
    /** A second key for the same action, as the game allows. */
    second?: string
    callbacks: Callbacks
    modifierCallbacks?: Callbacks
}

export class ActionRegistry {
    private actions: Map<string, Action>
    private sortedActions: { action: Action; binding: Binding }[]
    private modifiers = {
        control: false,
        shift: false,
        alt: false,
        command: false,
    }

    public constructor(actions: Record<string, IAction>) {
        const onKeyComboChange = () => {
            this.sort()
        }
        this.actions = new Map(
            Object.entries(actions).map(([k, v]) => [k, new Action(k, v, onKeyComboChange)])
        )
        this.sortedActions = []
        this.sort()
    }

    public add(name: string, action: IAction): void {
        const onKeyComboChange = () => {
            this.sort()
        }
        const a = new Action(name, action, onKeyComboChange)
        this.actions.set(name, a)
        this.sort()
    }
    /**
     * Undefined for a name that was never registered. Deliberately not a throw:
     * the one caller is importKeybinds, reading persisted user data that
     * outlives any given set of action names.
     */
    public get(name: string): Action | undefined {
        return this.actions.get(name)
    }
    public forEach(cb: (action: Action) => void): void {
        for (const [, action] of this.actions) {
            cb(action)
        }
    }

    private sort() {
        this.sortedActions = [...this.actions.values()]
            .flatMap(action => action.bindings.map(binding => ({ action, binding })))
            .sort((a, b) => nrOfModifiers(b.binding) - nrOfModifiers(a.binding))
    }

    public pressButton(e: PointerEvent): void {
        this.press(e)
    }
    public releaseButton(e: PointerEvent): void {
        this.release(e)
    }

    public pressKey(e: KeyboardEvent): void {
        if (this.isModifier(e.key)) {
            this.setModifiers(e.key, true)

            for (const { action, binding } of this.sortedActions) {
                if (action.pressMod(this.modifiers, e.key, binding)) return
            }
        }
        this.press(e)
    }
    public releaseKey(e: KeyboardEvent): void {
        if (this.isModifier(e.key)) {
            for (const action of this.actions.values()) {
                action.releaseMod(e.key)
                // macOS sends no keyup for a key let go while Command is down.
                if (e.key === 'Meta') action.releaseKeys()
            }

            this.setModifiers(e.key, false)
        }
        this.release(e)
    }

    private press(e: TriggerEvent): void {
        let matched = 0
        for (const { action, binding } of this.sortedActions) {
            // An unused Control + V must not fall through to V.
            if (nrOfModifiers(binding) < matched) return
            if (!action.matches(this.modifiers, e, binding)) continue
            if (action.press(this.modifiers, e, binding)) {
                if (e instanceof KeyboardEvent) {
                    e.preventDefault()
                }
                return
            }
            if (!isMouse(binding.trigger)) matched = nrOfModifiers(binding)
        }
    }
    private release(e: TriggerEvent): void {
        // e.preventDefault()

        for (const action of this.actions.values()) {
            action.release(e)
        }
    }

    private isModifier(key: string): key is ModifierKey {
        return key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta'
    }
    private setModifiers(key: ModifierKey, value: boolean): void {
        switch (key) {
            case 'Control':
                this.modifiers.control = value
                break
            case 'Shift':
                this.modifiers.shift = value
                break
            case 'Alt':
                this.modifiers.alt = value
                break
            case 'Meta':
                this.modifiers.command = value
                break
        }
    }

    public releaseAll(): void {
        this.modifiers.control = false
        this.modifiers.shift = false
        this.modifiers.alt = false
        this.modifiers.command = false

        for (const action of this.actions.values()) {
            action.forceRelease()
        }
    }
}

function isMouse(trigger: ITrigger): trigger is IMouseTrigger {
    return 'button' in trigger
}

interface Binding {
    trigger: ITrigger
    modifiers: Modifiers
}

const MODIFIERS = [
    ['Control', 'control'],
    ['Shift', 'shift'],
    ['Alt', 'alt'],
    ['Command', 'command'],
] as const

const CLIPBOARD: ReadonlySet<string> = new Set(['KeyC', 'KeyV'])

const BUTTONS: Readonly<Record<string, MouseButton>> = {
    ClickL: MouseButton.Left,
    ClickM: MouseButton.Middle,
    ClickR: MouseButton.Right,
    Click4: MouseButton.Fourth,
    Click5: MouseButton.Fifth,
}

function nrOfModifiers({ modifiers }: Binding): number {
    return MODIFIERS.filter(([, field]) => modifiers[field]).length
}

function hasModifier({ modifiers }: Binding, key: ModifierKey): boolean {
    return modifiers[key === 'Meta' ? 'command' : (key.toLowerCase() as keyof Modifiers)] ?? false
}

function hasModifiers({ trigger, modifiers }: Binding, held: Modifiers): boolean {
    // Command belongs to the browser's own shortcuts unless a binding names it.
    if (held.command && !modifiers.command && !isMouse(trigger) && !trigger.code.startsWith('Meta'))
        return false
    // Control + C and Control + V are the page's clipboard keys, so they must not run C or V.
    if (held.control && !modifiers.control && !isMouse(trigger) && CLIPBOARD.has(trigger.code))
        return false
    return MODIFIERS.every(([, field]) => !modifiers[field] || held[field])
}

function comboOf(binding: Binding | undefined): string {
    if (!binding) return ''
    const { trigger, modifiers } = binding
    const last = isMouse(trigger)
        ? Object.keys(BUTTONS).find(name => BUTTONS[name] === trigger.button)
        : trigger.code
    return [...MODIFIERS.filter(([, f]) => modifiers[f]).map(([name]) => name), last].join('+')
}

/** Undefined for a combo that cannot be read, and null for '', which is no key. */
function parseCombo(combo: string): Binding | null | undefined {
    if (combo === '') return null
    const parts = combo.split('+')
    const last = parts.pop()
    if (!last) return undefined
    const modifiers: Modifiers = {}
    for (const part of parts) {
        const found = MODIFIERS.find(([name]) => name === part)
        if (!found) return undefined
        modifiers[found[1]] = true
    }
    const trigger = Object.hasOwn(BUTTONS, last)
        ? { button: BUTTONS[last] }
        : { code: last as KeyCode }
    return { trigger, modifiers }
}

function triggerMatches({ trigger }: Binding, e: TriggerEvent): boolean {
    if ('button' in e) return isMouse(trigger) && e.button === trigger.button
    return !isMouse(trigger) && e.code === trigger.code
}

class Action {
    public readonly name: string
    private readonly defaults: readonly [string, string]
    private first: Binding | undefined
    private second: Binding | undefined
    private callbacks: Callbacks
    private modifierCallbacks?: Callbacks
    /*
        The binding and release callback of a press being held. Undefined
        covers "nothing held" and "held, but this action has no release".
    */
    private active: { binding: Binding; release: () => void } | undefined
    private activeModifier: { binding: Binding; release: () => void } | undefined
    private onKeyComboChange: () => void

    public constructor(name: string, data: IAction, onKeyComboChange: () => void) {
        this.name = name
        this.first = data.trigger && { trigger: data.trigger, modifiers: data.modifiers ?? {} }
        this.second = parseCombo(data.second ?? '') ?? undefined
        this.callbacks = data.callbacks
        this.modifierCallbacks = data.modifierCallbacks
        this.defaults = [this.keyCombo, this.secondKeyCombo]
        this.onKeyComboChange = onKeyComboChange
    }

    public get prettyName(): string {
        return this.name
            .split(/([A-Z1-9]+[a-z0-9]*)/)
            .join(' ')
            .replace(/(\b\w)/, c => c.toUpperCase())
    }

    public get bindings(): Binding[] {
        return [this.first, this.second].filter(b => b !== undefined)
    }

    /** The first key, such as `Control+KeyZ`. An empty string is no key. */
    public get keyCombo(): string {
        return comboOf(this.first)
    }
    public set keyCombo(value: string) {
        const binding = parseCombo(value)
        if (binding === undefined) return
        this.forceRelease()
        this.first = binding ?? undefined
        this.onKeyComboChange()
    }

    public get secondKeyCombo(): string {
        return comboOf(this.second)
    }
    public set secondKeyCombo(value: string) {
        const binding = parseCombo(value)
        if (binding === undefined) return
        this.forceRelease()
        this.second = binding ?? undefined
        this.onKeyComboChange()
    }

    public get usesDefaultKeyCombo(): boolean {
        return this.keyCombo === this.defaults[0]
    }
    public get usesDefaultSecondKeyCombo(): boolean {
        return this.secondKeyCombo === this.defaults[1]
    }

    public resetKeyCombo(): void {
        ;[this.keyCombo, this.secondKeyCombo] = this.defaults
    }

    public matches(modifiers: Modifiers, e: TriggerEvent, binding: Binding): boolean {
        return triggerMatches(binding, e) && hasModifiers(binding, modifiers)
    }

    public press(modifiers: Modifiers, e: TriggerEvent, binding = this.first): boolean {
        if (!binding || !this.matches(modifiers, e, binding)) return false

        /*
            A release can still be pending here when the editor filtered the
            keyup, because the keyup went to an input. Run that release first,
            or the line below overwrites the callback (issue #389).
        */
        this.releaseKeys(true)

        const succeeded = this.callbacks.onPress()
        const release = this.callbacks.onRelease
        this.active = succeeded && release ? { binding, release } : undefined
        return succeeded
    }
    public release(e: TriggerEvent): void {
        if (this.active && triggerMatches(this.active.binding, e)) this.releaseKeys(true)
    }
    /** Ends a held press. Leaves a mouse button alone unless told otherwise. */
    public releaseKeys(mouseToo = false): void {
        if (!this.active || (!mouseToo && isMouse(this.active.binding.trigger))) return
        const { release } = this.active
        this.active = undefined
        release()
    }

    public pressMod(modifiers: Modifiers, modifier: ModifierKey, binding = this.first): boolean {
        if (!this.modifierCallbacks || !binding) return false
        if (!hasModifier(binding, modifier)) return false
        if (!hasModifiers(binding, modifiers)) return false

        this.forceReleaseM()

        const succeeded = this.modifierCallbacks.onPress()
        const release = this.modifierCallbacks.onRelease
        this.activeModifier = succeeded && release ? { binding, release } : undefined
        return succeeded
    }
    public releaseMod(modifier: ModifierKey): void {
        if (this.activeModifier && hasModifier(this.activeModifier.binding, modifier))
            this.forceReleaseM()
    }
    private forceReleaseM(): void {
        const held = this.activeModifier
        this.activeModifier = undefined
        held?.release()
    }

    public forceRelease(): void {
        this.releaseKeys(true)
        this.forceReleaseM()
    }
}

/** What marks a stored entry as the action's second key. */
const SECOND = '.second'

function registerAction(name: string, action: IAction): void {
    G.actions.add(name, action)
}

function forEachAction(cb: (action: Action) => void): void {
    G.actions.forEach(cb)
}

function resetKeybinds(): void {
    G.actions.forEach(action => {
        action.resetKeyCombo()
    })
}

/**
 * Apply persisted keybinds. Takes `undefined` because that is what a first
 * visit reads out of localStorage, and the body has always handled it - the
 * parameter type was the only thing saying otherwise.
 */
function importKeybinds(keybinds: Record<string, string> | undefined): void {
    if (!keybinds) return

    for (const [name, kc] of Object.entries(keybinds)) {
        const second = name.endsWith(SECOND)
        const action = G.actions.get(second ? name.slice(0, -SECOND.length) : name)
        /*
            Skip rather than throw. These names come from localStorage and
            outlive the action list that produced them, so an action renamed or
            dropped in any release leaves one behind - and throwing here cost
            far more than the one keybind: it abandoned the rest of the loop and
            escaped into registerActions, which then never attached the
            visibilitychange listener that writes keybinds back. The stale entry
            was therefore unclearable by normal use and failed again every load.
        */
        if (action === undefined) {
            console.warn(`Ignoring stored keybind for unknown action "${name}".`)
            continue
        }
        if (second) action.secondKeyCombo = kc
        else action.keyCombo = kc
    }
}

function exportKeybinds(): Record<string, string> {
    const changedKeybinds: Record<string, string> = {}
    G.actions.forEach(action => {
        if (!action.usesDefaultKeyCombo) {
            changedKeybinds[action.name] = action.keyCombo
        }
        if (!action.usesDefaultSecondKeyCombo) {
            changedKeybinds[action.name + SECOND] = action.secondKeyCombo
        }
    })
    return changedKeybinds
}

export { registerAction, forEachAction, resetKeybinds, importKeybinds, exportKeybinds }
