import { resolveChannel } from "./utils"

const arg = process.argv[2]

const channel = arg === "dev" || arg === "beta" || arg === "prod" ? arg : resolveChannel()

const appId = channel === "prod" ? "ai.codo.desktop" : `ai.codo.desktop.${channel}`

const productName = channel === "prod" ? "COdo" : `COdo ${channel.charAt(0).toUpperCase() + channel.slice(1)}`

const summary = `AI coding agent${channel !== "prod" ? ` (${channel})` : ""}`

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<component type="desktop-application">
  <id>${appId}</id>

  <metadata_license>CC0-1.0</metadata_license>
  <project_license>MIT</project_license>

  <name>${productName}</name>
  <summary>${summary}</summary>

  <developer id="com.github.mosalah4351">
    <name>Mohamed Salah</name>
  </developer>

  <description>
    <p>
      COdo is an AI coding agent that helps you write and run code with any AI model.
    </p>
  </description>

  <launchable type="desktop-id">${appId}.desktop</launchable>

  <content_rating type="oars-1.1" />

  <url type="bugtracker">https://github.com/Mosalah4351/COdo/issues</url>
  <url type="homepage">https://codo-ai.vercel.app</url>
  <url type="vcs-browser">https://github.com/anomalyco/opencode</url>

</component>
`

await Bun.write(`resources/${appId}.metainfo.xml`, xml)

console.log(`Generated metainfo for ${channel} at resources/${appId}.metainfo.xml`)
