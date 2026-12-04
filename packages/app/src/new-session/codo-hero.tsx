import { CodoWordmark } from "@/servers/connect/codo-wordmark"
import { useLanguage } from "@/runtime/i18n/language"
import "./codo-hero.css"

// COdo home hero: the brand wordmark plus a one-line pitch. Replaces the upstream
// animated opencode wordmark and its easter eggs on the new-session screen.
export function CodoHero() {
  const language = useLanguage()
  return (
    <div data-component="codo-hero">
      <div class="codo-hero-wordmark">
        <CodoWordmark liquid class="w-full h-auto" />
      </div>
      <p class="codo-hero-tagline">{language.t("home.hero.tagline")}</p>
    </div>
  )
}
