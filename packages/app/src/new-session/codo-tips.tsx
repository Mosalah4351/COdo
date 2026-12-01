import { createSignal, onCleanup, onMount, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"

// COdo home tips: a static list, picked at random and rotated on a timer.
// Each one names a feature that exists in this build. Adapted from the TUI
// list (packages/tui/src/util/tips.ts) to what the web UI supports.
const TIPS_EN: string[] = [
  "/goal sets a target for the session and tracks its progress",
  "/smart-judge keeps working until a separate judge says your condition is met",
  "Put your own agents and skills in .COdo/agents and .COdo/skills",
  "Ask the Sensei subagent to review a plan before you build it",
  "Compose is the agent for spec-driven work with the built-in compose skills",
  "Business builds real files for you: spreadsheets, documents, slides and PDFs",
  "Scrape plans a web extraction, runs topic subagents in parallel and delivers Excel",
  "Sec-Test dispatches security audit personas and a QA persona for tests and coverage",
  "Drop a SKILL.md in your project to teach COdo a repeatable task",
  "Type in Arabic or Hebrew: COdo shapes and orders the text correctly",
  "/sessions lists your sessions so you can resume one",
  "/models switches the model you are talking to",
]

const TIPS_AR: string[] = [
  "/goal يحدد هدفًا للجلسة ويتابع تقدمه",
  "/smart-judge يواصل العمل حتى يؤكد حكم مستقل تحقق شرطك",
  "ضع وكلاءك ومهاراتك في .COdo/agents و.COdo/skills",
  "اطلب من الوكيل الفرعي Sensei مراجعة الخطة قبل البناء",
  "Compose هو الوكيل للعمل القائم على المواصفات مع مهارات compose المدمجة",
  "Business يبني لك ملفات حقيقية: جداول بيانات ومستندات وشرائح وPDF",
  "Scrape يخطط لاستخراج ويب ويشغل وكلاء مواضيع بالتوازي ويسلم Excel",
  "Sec-Test يرسل شخصيات تدقيق أمني وشخصية QA للاختبارات والتغطية",
  "أضف SKILL.md في مشروعك لتعليم COdo مهمة متكررة",
  "اكتب بالعربية أو العبرية: COdo يشكل النص ويرتبه بشكل صحيح",
  "/sessions يسرد جلساتك لتستأنف واحدة منها",
  "/models يبدل النموذج الذي تتحدث معه",
]

const ROTATE_MS = 12000

export function CodoTips() {
  const language = useLanguage()
  const tips = () => (language.locale() === "ar" ? TIPS_AR : TIPS_EN)
  const [index, setIndex] = createSignal(Math.floor(Math.random() * TIPS_EN.length))
  const [visible, setVisible] = createSignal(true)

  let timer: ReturnType<typeof setInterval> | undefined
  onMount(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    timer = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setIndex((i) => (i + 1) % tips().length)
        setVisible(true)
      }, 250)
    }, ROTATE_MS)
  })
  onCleanup(() => timer && clearInterval(timer))

  return (
    <div class="pointer-events-none absolute inset-x-0 bottom-12 flex justify-center px-10">
      <Show when={tips().length > 0}>
        <p
          data-component="codo-tip"
          class="m-0 max-w-full truncate text-center text-[12px] leading-6 text-v2-text-text-faint transition-opacity duration-[250ms]"
          classList={{ "opacity-0": !visible() }}
        >
          {tips()[index() % tips().length]}
        </p>
      </Show>
    </div>
  )
}
