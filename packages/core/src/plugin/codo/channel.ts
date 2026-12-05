// Which channel this build was made for. The CLI bundle defines OPENCODE_CHANNEL at build time
// (packages/cli/script/build.ts); an unbundled run falls back to the environment variable.
declare const OPENCODE_CHANNEL: string | undefined

export const channel: string | undefined =
  typeof OPENCODE_CHANNEL !== "undefined" ? OPENCODE_CHANNEL : process.env.OPENCODE_CHANNEL

// Active vulnerability probing (the sec_probe tool and the sec-pentest persona) is not part of
// release builds. SignPath Foundation, which issues the code signing certificate, does not sign
// software that actively scans for or validates exploitable vulnerabilities, so prod builds ship
// without it. Dev and beta builds keep the full Sec-Test suite.
export const activeProbe = channel !== "prod"
