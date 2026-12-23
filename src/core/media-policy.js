export const FRAME_BUDGET_MS = 1000 / 60;

// Per-transmitter upload budget. In a three-person mesh, each sender has at
// most two direct recipients, so the budget is divided rather than duplicated.
export function getPerPeerVideoBitrate({ width = 1920, recipients = 1 } = {}) {
  const totalBudget = width >= 1600 ? 6_000_000 : 3_500_000;
  const safeRecipients = Math.max(1, Math.min(2, Math.floor(recipients) || 1));
  return Math.floor(totalBudget / safeRecipients);
}

export function applyDirectVideoSenderPolicy(sender, { width = 1920, recipients = 1 } = {}) {
  if (!sender || typeof sender.getParameters !== "function" ||
      typeof sender.setParameters !== "function") return Promise.resolve(false);

  try {
    const parameters = sender.getParameters();
    if (!parameters.encodings?.length) return Promise.resolve(false);
    parameters.degradationPreference = "maintain-framerate";
    parameters.encodings[0].maxFramerate = 60;
    parameters.encodings[0].maxBitrate = getPerPeerVideoBitrate({ width, recipients });
    return sender.setParameters(parameters).then(() => true);
  } catch {
    return Promise.resolve(false);
  }
}
