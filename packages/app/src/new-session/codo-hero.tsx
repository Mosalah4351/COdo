import { CodoMark } from "@/components/codo-mark"
import { CodoLiquidLogo } from "@/servers/connect/codo-liquid-logo"
import { useLanguage } from "@/runtime/i18n/language"
import "./codo-hero.css"

// COdo home hero: the brand lockup the rest of the shell uses, mark beside the fine-line wordmark, plus a
// one-line pitch. The block wordmark from the terminal logo stays in the terminal; the web surface has one logo.
export function CodoHero() {
  const language = useLanguage()
  return (
    <div data-component="codo-hero">
      <div class="codo-hero-lockup">
        <CodoMark size={98} class="codo-hero-mark" />
        <CodoLiquidLogo class="codo-hero-liquid" />
      </div>
      <p class="codo-hero-tagline">{language.t("home.hero.tagline")}</p>
    </div>
  )
}
