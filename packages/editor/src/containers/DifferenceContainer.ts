import { Container, Graphics } from 'pixi.js'
import { Blueprint } from '../core/Blueprint'
import {
    Box,
    covers,
    Difference,
    DIFFERENCES,
    DifferenceMarks,
    markBox,
    markLines,
    outlineLines,
    overlap,
    scaleStep,
} from '../core/differenceShapes'
import { IPoint } from '../types'

const COLORS: Record<Difference, number> = { added: 0x4cd964, removed: 0xff4d3d, changed: 0xffc31f }
const OUTLINE = 0x2f9bff
/** Marks in one drawing. A mark that disappears under the pointer redraws only its own part. */
const PART = 1000

interface Mark extends Box {
    tile: boolean
}

/** A few drawings with many marks each, because one drawing for each building is slow. */
class Part extends Container {
    private hidden = ''

    public constructor(
        private readonly kind: Difference,
        public readonly marks: Mark[]
    ) {
        super()
    }

    public draw(step: number, hidden: number[] = []): void {
        this.hidden = hidden.join()
        for (const drawing of this.removeChildren()) drawing.destroy()
        const fills = new Graphics()
        const lines = new Graphics()
        for (const [i, box] of this.marks.entries()) {
            if (hidden.includes(i)) continue
            const mark = markBox(box, step)
            const { width, height } = mark
            fills.rect(mark.x - width / 2, mark.y - height / 2, width, height)
            for (const shape of markLines(this.kind, mark)) lines.poly(shape)
        }
        this.addChild(
            fills.fill({ color: COLORS[this.kind], alpha: 0.3 }),
            lines.fill(COLORS[this.kind])
        )
    }

    public hide(hidden: number[], step: number): void {
        if (hidden.join() !== this.hidden) this.draw(step, hidden)
    }
}

/** Draws the marks of a comparison over a blueprint. */
export class DifferenceContainer extends Container {
    private readonly parts: Part[] = []
    /** The blue frame of the building under the pointer. */
    private readonly outline = new Graphics()
    private step = 0
    private shown: IPoint | undefined
    /** Buildings that the editor left out. Their marks have the size of one tile. */
    public readonly missing: number = 0

    public constructor(
        private readonly bp: Blueprint,
        marks: DifferenceMarks
    ) {
        super()
        const { x: dx, y: dy } = bp.origin
        for (const kind of DIFFERENCES) {
            const found: Mark[] = (marks.tiles[kind] ?? []).map(([x, y]) => ({
                x: (Math.floor(x + dx) + 0.5) * 32,
                y: (Math.floor(y + dy) + 0.5) * 32,
                width: 32,
                height: 32,
                tile: true,
            }))
            for (const [entityNumber, x, y] of marks.buildings[kind] ?? []) {
                const entity = bp.entities.get(entityNumber)
                if (!entity) this.missing++
                const place = entity?.position ?? { x: x + dx, y: y + dy }
                const size = entity?.size ?? { x: 1, y: 1 }
                found.push({
                    x: place.x * 32,
                    y: place.y * 32,
                    width: size.x * 32,
                    height: size.y * 32,
                    tile: false,
                })
            }
            for (let i = 0; i < found.length; i += PART) {
                this.parts.push(new Part(kind, found.slice(i, i + PART)))
            }
        }
        this.addChild(...this.parts, this.outline)
    }

    /** Keeps thin lines and small marks visible at a new scale. */
    public fit(scale: number): void {
        const step = scaleStep(scale)
        if (step === this.step) return
        this.step = step
        for (const part of this.parts) part.draw(step)
        this.reveal(this.shown)
    }

    /**
     * Takes the marks off the building at a world point and puts a blue frame around it, so its own
     * colors show. No point brings the marks back.
     */
    public reveal(point: IPoint | undefined): void {
        this.shown = point
        const entity =
            point &&
            this.bp.entityPositionGrid.getEntityAtPosition({ x: point.x / 32, y: point.y / 32 })
        const under: Box | undefined = entity && {
            x: entity.position.x * 32,
            y: entity.position.y * 32,
            width: entity.size.x * 32,
            height: entity.size.y * 32,
        }
        let framed = under
        for (const part of this.parts) {
            const hidden: number[] = []
            if (point) {
                for (const [i, mark] of part.marks.entries()) {
                    // The marks of floor tiles lie over the building too.
                    if (covers(mark, point) || (mark.tile && under && overlap(mark, under))) {
                        hidden.push(i)
                        // Without a building, the frame goes around the mark, first of all a mark of a building.
                        if (!under && (!framed || !mark.tile)) framed = mark
                    }
                }
            }
            part.hide(hidden, this.step)
        }
        this.outline.clear()
        if (!framed) return
        for (const shape of outlineLines(framed, this.step)) this.outline.poly(shape)
        this.outline.fill(OUTLINE)
    }
}
