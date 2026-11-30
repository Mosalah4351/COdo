import { StyledText, TextRenderable, type RenderContext, type TextOptions } from "@opentui/core"
import { RtlLayoutCache, rtlSelection, type RtlLayout, type RtlWrapMode } from "./rtl-layout"
import { hasRtl, shouldShape } from "./util/rtl"

export type RtlTextOptions = TextOptions & { forceShaping?: boolean | "auto" }

type Chunks = StyledText["chunks"]

// Terminals do not run the Unicode bidi algorithm or join Arabic letters. When a text holds RTL script this
// renderable lays it out itself (visual order, shaped letters, our own wrapping) and hands the native text
// scene the result, with wrapping switched off. Plain LTR text takes the stock path untouched.
export class RtlTextRenderable extends TextRenderable {
  private cache = new RtlLayoutCache()
  private layout?: RtlLayout
  private manual: boolean
  private policy: boolean | "auto"
  private active = false
  private logical: Chunks = []
  private userWrap: RtlWrapMode
  private lastWidth = -1

  constructor(ctx: RenderContext, options: RtlTextOptions) {
    super(ctx, options)
    this.manual = options.content !== undefined && options.content !== ""
    this.policy = options.forceShaping ?? "auto"
    this.userWrap = (options.wrapMode ?? "word") as RtlWrapMode
    if (this.manual) this.logical = super.content.chunks
    // The base class composes child nodes through this method; shadow it on the instance.
    ;(this as any).updateTextFromNodes = () => this.composeRtl()
  }

  get forceShaping() {
    return this.policy
  }

  set forceShaping(value: boolean | "auto" | undefined) {
    this.policy = value ?? "auto"
    this.relayout()
  }

  override get content(): StyledText {
    return super.content
  }

  override set content(value: StyledText | string) {
    this.manual = true
    super.content = value
    if (!this.cache) return
    this.logical = super.content.chunks
    this.active = false
    this.relayout()
  }

  override get wrapMode() {
    return this.userWrap
  }

  override set wrapMode(value: RtlWrapMode) {
    this.userWrap = value
    super.wrapMode = this.active ? "none" : value
    this.relayout()
  }

  get logicalText() {
    return this.logical.map((chunk) => chunk.text).join("")
  }

  get visualLayout() {
    return this.cache.get(this.logical, this.width, this.userWrap)
  }

  override getSelectedText() {
    if (!this.active) return super.getSelectedText()
    const selection = this.lastLocalSelection
    if (!selection?.isActive || !this.layout) return ""
    return rtlSelection(
      this.layout,
      { x: selection.anchorX + this.scrollX, y: selection.anchorY + this.scrollY },
      { x: selection.focusX + this.scrollX, y: selection.focusY + this.scrollY },
    )
  }

  // Called by the stock lifecycle pass whenever child nodes changed.
  private composeRtl() {
    const root = (this as any).rootTextNode
    if (!root?.isDirty || this.manual) return this.stock()
    const style = {
      fg: (this as any)._defaultFg,
      bg: (this as any)._defaultBg,
      attributes: (this as any)._defaultAttributes,
      link: undefined,
    }
    const prepared = root.prepareWithInheritedStyle(style)
    this.logical = prepared.chunks
    this.active = false
    if (!shouldShape(this.policy) || !hasRtl(this.logicalText)) {
      this.stock()
      return
    }
    this.layoutNow(this.width, true)
    prepared.acknowledge()
  }

  protected override onResize(width: number, height: number) {
    super.onResize(width, height)
    if (width === this.lastWidth) return
    if (this.active || (this.manual && shouldShape(this.policy) && hasRtl(this.logicalText))) this.layoutNow(width, false)
  }

  private stock() {
    ;(TextRenderable.prototype as any).updateTextFromNodes.call(this)
  }

  private relayout() {
    if (this.manual) {
      if (!shouldShape(this.policy) || !hasRtl(this.logicalText)) {
        if (!this.active) return
        this.active = false
        this.layout = undefined
        super.wrapMode = this.userWrap
        this.push(new StyledText(this.logical))
        return
      }
      this.layoutNow(this.width, true)
    }
  }

  private layoutNow(width: number, force: boolean) {
    this.lastWidth = width
    const layout = this.cache.get(this.logical, width, this.userWrap)
    if (layout === this.layout && !force) return
    this.layout = layout
    if (!this.active) {
      this.active = true
      super.wrapMode = "none"
    }
    this.push(new StyledText(layout.chunks))
  }

  private push(styled: StyledText) {
    const self = this as any
    self._ctx.nativeScene.setText(this, styled)
    self._text = styled
    self._ctx.nativeScene.lifecyclePasses.refresh(this)
    this.requestRender()
    self.refreshLocalSelection?.()
    this.emit("line-info-change")
  }
}
