export const FRAME_BUDGET_MS = 1000 / 60;

// Per-transmitter upload budget. In a three-person mesh, each sender has at
// most two direct recipients, so the budget is divided rather than duplicated.
export function getPerPeerVideoBitrate({ width = 1920, recipients = 1 } = {}) {
  const totalBudget = width >= 1600 ? 12_000_000 : 8_000_000;
  const safeRecipients = Math.max(1, Math.min(2, Math.floor(recipients) || 1));
  return Math.floor(totalBudget / safeRecipients);
}

export async function applyDirectVideoSenderPolicy(sender, { width = 1920, recipients = 1 } = {}) {
  if (!sender || typeof sender.getParameters !== "function" ||
      typeof sender.setParameters !== "function") return false;

  const apply = (includeDegradationPreference) => {
    const parameters = sender.getParameters();
    if (!parameters.encodings?.length) return Promise.resolve(false);
    if (includeDegradationPreference) parameters.degradationPreference = "maintain-framerate";
    else delete parameters.degradationPreference;
    parameters.encodings[0].maxFramerate = 60;
    parameters.encodings[0].maxBitrate = getPerPeerVideoBitrate({ width, recipients });
    return sender.setParameters(parameters).then(() => true);
  };

  try {
    try {
      return await apply(true);
    } catch {
      // Some browser/driver combinations reject degradationPreference while
      // still supporting the per-encoding bitrate and frame-rate limits.
      return await apply(false).catch(() => false);
    }
  } catch {
    return false;
  }
}
