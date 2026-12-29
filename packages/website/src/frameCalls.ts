import type { Editor } from '@fbe/editor'

/** What a page that holds the editor in a frame can call, as `frame.contentWindow.fbe`. */
export interface FrameCalls {
    /** Loads a blueprint and keeps its coordinates. False when the string cannot be read. */
    load(source: string): Promise<boolean>
    /** Gives the string of the blueprint or book as it is now. */
    read(): Promise<string>
    /** Runs after each edit, undo, redo and load. */
    onEdit(callback: () => void): void
    /** Runs with the entity that a click opens, as `read` writes the entity. */
    onClick(callback: (settings: object) => void): void
    /** Stops or starts the drawing, for a frame that nobody sees. */
    draw(on: boolean): void
}

interface Parts {
    editor: Pick<Editor, 'drawing'>
    load: FrameCalls['load']
    read: FrameCalls['read']
    onEntityClick: FrameCalls['onClick']
}

export function createFrameCalls({ editor, load, read, onEntityClick }: Parts): {
    calls: FrameCalls
    edited: () => void
} {
    let editCallback: (() => void) | undefined
    return {
        calls: {
            load,
            read,
            onEdit: callback => {
                editCallback = callback
            },
            onClick: onEntityClick,
            draw: on => {
                editor.drawing = on
            },
        },
        edited: () => editCallback?.(),
    }
}
