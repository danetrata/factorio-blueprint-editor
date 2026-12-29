/** What a comparison says about a building or a tile. */
export type Difference = 'added' | 'removed' | 'changed'

export const DIFFERENCES: readonly Difference[] = ['added', 'removed', 'changed']

/** A building by its number and its place in the file, for a building that the editor left out. */
export type BuildingMark = [entityNumber: number, x: number, y: number]

export interface DifferenceMarks {
    buildings: Partial<Record<Difference, BuildingMark[]>>
    tiles: Partial<Record<Difference, [x: number, y: number][]>>
}

/** A box in world pixels, by its middle. */
export interface Box {
    x: number
    y: number
    width: number
    height: number
}

/** Whether a box holds a point. */
export const covers = (box: Box, { x, y }: { x: number; y: number }): boolean =>
    Math.abs(x - box.x) <= box.width / 2 && Math.abs(y - box.y) <= box.height / 2

/** Whether two boxes share more than an edge. */
export const overlap = (a: Box, b: Box): boolean =>
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2

const SMALLEST = 6 // screen pixels, so that one lamp still shows in a large blueprint

/** Rounds the scale down to a power of 2, so that a zoom redraws the marks only now and then. */
export const scaleStep = (scale: number): number => 2 ** Math.floor(Math.log2(scale))

/** Gives the box to draw and the width of its lines, both in world pixels. */
export function markBox(box: Box, scale: number): Box & { line: number } {
    const width = Math.max(box.width, SMALLEST / scale)
    const height = Math.max(box.height, SMALLEST / scale)
    const line = Math.min(1.4 / scale, Math.min(width, height) / 7)
    return { x: box.x, y: box.y, width, height, line }
}

/** The frame of the building under the pointer. The frame lies outside the box, so nothing covers the building. */
export function outlineLines(box: Box, scale: number): number[][] {
    const line = 2 / scale
    const { x, y, width, height } = markBox(box, scale)
    return markLines('added', { x, y, width: width + 2 * line, height: height + 2 * line, line })
}

/**
 * The lines of a mark as polygons. Each kind has its own shape, so the color is not the only sign.
 * Added has a full frame, removed has a frame with a cross, and changed has four corners.
 */
export function markLines(kind: Difference, box: Box & { line: number }): number[][] {
    const { line } = box
    const [left, top] = [box.x - box.width / 2, box.y - box.height / 2]
    const [right, bottom] = [left + box.width, top + box.height]
    const bar = (x: number, y: number, w: number, h: number): number[] => {
        const [endX, endY] = [x + w, y + h]
        return [x, y, endX, y, endX, endY, x, endY]
    }
    if (kind === 'changed') {
        const long = Math.max(line, Math.min(box.width, box.height) / 3)
        const corners: number[][] = []
        for (const x of [left, right - long]) {
            corners.push(bar(x, top, long, line), bar(x, bottom - line, long, line))
        }
        for (const y of [top, bottom - long]) {
            corners.push(bar(left, y, line, long), bar(right - line, y, line, long))
        }
        return corners
    }
    const frame = [
        bar(left, top, box.width, line),
        bar(left, bottom - line, box.width, line),
        bar(left, top, line, box.height),
        bar(right - line, top, line, box.height),
    ]
    if (kind === 'added') return frame
    const half = line * 0.7
    return [
        ...frame,
        [left + half, top, right, bottom - half, right - half, bottom, left, top + half],
        [right - half, top, right, top + half, left + half, bottom, left, bottom - half],
    ]
}
