import { FederatedPointerEvent } from 'pixi.js'
import EventEmitter from 'eventemitter3'
import G from '../common/globals'
import { acceptedSignalIcons } from '../core/factorioData'
import { Blueprint, BlueprintEvents } from '../core/Blueprint'
import { Dialog } from './controls/Dialog'
import { Slot } from './controls/Slot'
import { TextInput } from './controls/TextInput'
import F from './controls/functions'
import { BlueprintAlignment } from './BlueprintAlignment'
import { colors } from './style'

const ICON_INDICES = [1, 2, 3, 4] as const

/** One of a blueprint's four icon slots. Left click opens the picker, right click clears it. */
class BlueprintIconSlot extends Slot<undefined> {
    private readonly m_Blueprint: Blueprint
    private readonly m_Index: 1 | 2 | 3 | 4

    public constructor(blueprint: Blueprint, index: 1 | 2 | 3 | 4) {
        super(undefined)

        this.m_Blueprint = blueprint
        this.m_Index = index
        this.updateContent()
        this.on('pointerdown', this.onSlotPointerDown)

        this.m_Blueprint.on('icon', this.onIconChange)
        this.once('destroyed', () => this.m_Blueprint.off('icon', this.onIconChange))
    }

    private readonly onIconChange = (index: 1 | 2 | 3 | 4): void => {
        if (index === this.m_Index) this.updateContent()
    }

    private updateContent(): void {
        const name = this.m_Blueprint.getIcon(this.m_Index)
        if (name === undefined) {
            if (this.content !== undefined) this.content = undefined
        } else {
            const quality = this.m_Blueprint.getIconQuality(this.m_Index)
            this.content = F.SafeIcon(name, () => F.CreateIconWithQuality(name, quality))
        }
        this.emit('changed')
    }

    private readonly onSlotPointerDown = (e: FederatedPointerEvent): void => {
        e.stopPropagation()
        if (e.button === 0) {
            G.UI.createInventory(
                'Select Icon',
                acceptedSignalIcons(),
                (name, { quality }) => {
                    this.m_Blueprint.setIcon(this.m_Index, name, quality)
                },
                false,
                { initial: { quality: this.m_Blueprint.getIconQuality(this.m_Index) } }
            )
        } else if (e.button === 2) {
            this.m_Blueprint.setIcon(this.m_Index, undefined)
        }
    }
}

// Exported for tests/blueprint-grid-position.spec.ts, which computes screen
// positions for BlueprintAlignment's own controls and has no other way to
// find where that section starts within the dialog.
export const ALIGNMENT_X = 12
export const ALIGNMENT_Y = 278

const WIDTH = 360
/** The least height. In a taller window, the alignment section moves down by the difference. */
export const HEIGHT = ALIGNMENT_Y + BlueprintAlignment.HEIGHT + 12
/** How many times its least size the window can have. */
const MAX_GROWTH = 2
const DESCRIPTION_HEIGHT = 70

/** Steps of 20 px, because DrawRectangle keeps a texture for every size it draws. */
function grownSize(size: number, room: number): number {
    const extra = Math.min(size * MAX_GROWTH, room) - size
    return size + Math.max(0, Math.floor(extra / 20) * 20)
}

/**
 * Editor for the blueprint's own name, icons, description, and grid
 * alignment - as opposed to every other Dialog in `editors/`, which edits
 * one placed entity. Opened via the corner button (see
 * UIContainer.toggleBlueprintInfoEditor), not through `editors/factory.ts`,
 * so it extends Dialog directly rather than Editor, which requires an
 * Entity for its preview thumbnail.
 *
 * `Editor.loadBlueprint` swaps `G.bp` first and calls `Dialog.closeAll()`
 * last (Editor.ts:328-332) - the reverse of what this used to say - but both
 * happen synchronously with nothing awaited between them, so no render can
 * land in between and show this dialog bound to a blueprint `G.bp` has
 * already moved on from. `closeAll()` destroys this one unconditionally a
 * few lines later regardless, so it never needs to guard against outliving
 * the blueprint it was opened for.
 */
export class BlueprintInfoEditor extends Dialog {
    private readonly m_Blueprint: Blueprint
    private readonly m_NameInput: TextInput
    private readonly m_DescriptionInput: TextInput
    private readonly m_Alignment: BlueprintAlignment

    public constructor(blueprint: Blueprint) {
        super(WIDTH, HEIGHT, 'Blueprint Info')

        this.m_Blueprint = blueprint

        this.addLabel(12, 46, 'Name:')
        const nameInput = new TextInput(G.app.renderer, 336, blueprint.name, 200)
        nameInput.position.set(12, 65)
        this.addChild(nameInput)

        /*
            'blur', not 'changed' - 'changed' fires per keystroke (the DOM
            'input' event), so a 20-character name used to commit 20
            separate "Change blueprint name" transactions, and undoing the
            rename took 20 presses. BlueprintAlignment.ts's own doc comment
            documents exactly this trade for its own fields (#243 review).
        */
        nameInput.on('blur', () => {
            this.m_Blueprint.name = nameInput.text
        })
        this.onBlueprintChange('name', () => {
            nameInput.text = this.m_Blueprint.name
        })

        this.addLabel(12, 100, 'Icons:')
        for (const [i, index] of ICON_INDICES.entries()) {
            const slot = new BlueprintIconSlot(blueprint, index)
            slot.position.set(12 + i * 44, 119)
            this.addChild(slot)
        }

        this.addLabel(12, 169, 'Description:')
        const descriptionInput = new TextInput(
            G.app.renderer,
            336,
            blueprint.description || '',
            500,
            false,
            true,
            DESCRIPTION_HEIGHT
        )
        descriptionInput.position.set(12, 188)
        this.addChild(descriptionInput)

        // Same reason as Name's own 'blur' above.
        descriptionInput.on('blur', () => {
            this.m_Blueprint.description = descriptionInput.text || undefined
        })
        this.onBlueprintChange('description', () => {
            descriptionInput.text = this.m_Blueprint.description || ''
        })

        const alignment = new BlueprintAlignment(blueprint)
        alignment.position.set(ALIGNMENT_X, ALIGNMENT_Y)
        this.addChild(alignment)

        this.m_NameInput = nameInput
        this.m_DescriptionInput = descriptionInput
        this.m_Alignment = alignment
        this.setPosition()
    }

    /** Grows the window and its text fields to MAX_GROWTH or the space above the bottom bars. The text keeps its size. */
    protected override setPosition(): void {
        // Panel calls this before the fields exist.
        if (this.m_NameInput && this.m_DescriptionInput && this.m_Alignment) {
            const width = grownSize(WIDTH, G.app.screen.width)
            const height = grownSize(HEIGHT, G.UI.bottomBarsTop())
            const { color, alpha, border } = colors.dialog.background
            this.resizeTo(width, height, color, alpha, border)
            this.m_NameInput.setInputStyle('width', `${width - 24}px`)
            this.m_DescriptionInput.setInputStyle('width', `${width - 24}px`)
            this.m_DescriptionInput.setInputStyle(
                'height',
                `${DESCRIPTION_HEIGHT + height - HEIGHT}px`
            )
            this.m_Alignment.y = ALIGNMENT_Y + height - HEIGHT
        }
        super.setPosition()
    }

    private onBlueprintChange<T extends EventEmitter.EventNames<BlueprintEvents>>(
        event: T,
        fn: EventEmitter.EventListener<BlueprintEvents, T>
    ): void {
        this.m_Blueprint.on(event, fn)
        this.once('destroyed', () => this.m_Blueprint.off(event, fn))
    }
}
