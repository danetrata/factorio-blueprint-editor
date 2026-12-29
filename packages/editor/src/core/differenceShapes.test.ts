import { describe, expect, it } from 'vite-plus/test'
import {
    covers,
    DIFFERENCES,
    markBox,
    markLines,
    outlineLines,
    overlap,
    scaleStep,
} from './differenceShapes'

const box = { x: 100, y: 200, width: 96, height: 64 }

describe('marks of a comparison', () => {
    it('gives each kind a shape of its own', () => {
        const shapes = DIFFERENCES.map(kind => JSON.stringify(markLines(kind, markBox(box, 1))))
        expect(new Set(shapes).size).toBe(3)
    })

    it('stays inside the building', () => {
        for (const kind of DIFFERENCES) {
            const points = markLines(kind, markBox(box, 1)).flat()
            const xs = points.filter((_, i) => i % 2 === 0)
            const ys = points.filter((_, i) => i % 2 === 1)
            expect([Math.min(...xs), Math.max(...xs)]).toEqual([52, 148])
            expect([Math.min(...ys), Math.max(...ys)]).toEqual([168, 232])
        }
    })

    it('keeps a lamp and its lines visible far out', () => {
        const lamp = markBox({ x: 0, y: 0, width: 32, height: 32 }, 1 / 64)
        expect(lamp.width / 64).toBe(6)
        expect(lamp.line / 64).toBeGreaterThan(0.8)
        expect(markBox(box, 1)).toMatchObject(box)
    })

    it('finds what lies under the pointer', () => {
        expect(covers(box, { x: 148, y: 232 })).toBe(true)
        expect(covers(box, { x: 149, y: 200 })).toBe(false)
        const tile = { y: 200, width: 32, height: 32 }
        expect(overlap(box, { ...tile, x: 160 })).toBe(true)
        expect(overlap(box, { ...tile, x: 164 })).toBe(false)
    })

    it('frames the building under the pointer without covering it', () => {
        for (const scale of [1, 1 / 64]) {
            const { x, y, width, height } = markBox(box, scale)
            const inside = { x, y, width: width - 1, height: height - 1 }
            for (const [left = 0, top = 0, right = 0, , , bottom = 0] of outlineLines(box, scale)) {
                const bar = { width: right - left, height: bottom - top }
                expect(Math.min(bar.width, bar.height) * scale).toBeCloseTo(2)
                expect(
                    overlap(inside, { ...bar, x: (left + right) / 2, y: (top + bottom) / 2 })
                ).toBe(false)
            }
        }
    })

    it('redraws once for each doubling of the scale', () => {
        expect([1, 1.9, 2, 0.6, 0.5, 0.49].map(scaleStep)).toEqual([1, 1, 2, 0.5, 0.5, 0.25])
    })
})
