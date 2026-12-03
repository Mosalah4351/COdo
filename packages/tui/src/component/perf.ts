import os from "os"

// Weak-machine detection: <= ~4.5GB RAM, 2 or fewer cores, or COdo_LOW_POWER=1.
// Animations run at a lower frame rate there and confetti runs smaller (the badge still shows).
export const LOW_POWER =
  process.env.COdo_LOW_POWER === "1" ||
  (process.env.COdo_LOW_POWER !== "0" && (os.totalmem() <= 4.5 * 1024 ** 3 || os.cpus().length <= 2))
export const frameMs = (fast: number) => (LOW_POWER ? Math.round(fast * 2) : fast)
