import { RGBA } from "@opentui/core"
import { useTheme, useThemes } from "./theme"

const brand = { primary: RGBA.fromHex("#39ff14"), secondary: RGBA.fromHex("#bf5fff"), accent: RGBA.fromHex("#a020f0") }

// COdo compat: the DOCK/runner components were written against the v1 flat palette
// (theme.primary, theme.textMuted, ...). This maps those names onto the v2 resolved theme.
export function useLegacyTheme() {
  const t = useTheme()
  const themes = useThemes()
  return {
    get primary() { return themes.selected === "codo" ? brand.primary : t.hue.interactive[200] },
    get secondary() { return themes.selected === "codo" ? brand.secondary : t.hue.accent[200] },
    get accent() { return themes.selected === "codo" ? brand.accent : t.hue.accent[200] },
    get text() { return t.text.base },
    get textMuted() { return t.text.muted },
    get background() { return t.background.base },
    get backgroundPanel() { return t.background.raised.base },
    get backgroundElement() { return t.background.raised.high },
    get border() { return t.border.base },
    get error() { return t.text.feedback.error.base },
    get success() { return t.text.feedback.success.base },
    get warning() { return t.text.feedback.warning.base },
    get diffAdded() { return t.diff.text.added },
    get diffRemoved() { return t.diff.text.removed },
  }
}
