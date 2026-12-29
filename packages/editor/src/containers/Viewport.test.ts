import { expect, it } from 'vite-plus/test'
import { Viewport } from './Viewport'

const make = (width: number, height: number): Viewport =>
    new Viewport({ x: 32768, y: 32768 }, { x: width, y: height }, { x: 0.5, y: 0.5 })

it('keeps the same place in the middle, at any scale, past the edge and after a resize', () => {
    const view = make(700, 500)
    for (const scale of [3, 1, 0.1, 0.01]) {
        for (const at of [
            { x: 0, y: 0 },
            { x: 16384, y: -16384 },
            { x: 30000, y: 20000 },
        ]) {
            view.lookAt(at, scale)
            expect(view.getCurrentScale()).toBe(scale)
            for (const [width, height] of [
                [700, 500],
                [320, 900],
            ]) {
                view.setSize(width, height)
                const { a, tx, ty } = view.getTransform()
                expect((width / 2 - tx) / a).toBeCloseTo(at.x, 6)
                expect((height / 2 - ty) / a).toBeCloseTo(at.y, 6)
            }
        }
    }
})
