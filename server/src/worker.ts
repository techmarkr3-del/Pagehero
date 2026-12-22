import { claimBulk, claimSingles, complete, fail, type Job } from './lib/queue.js';
import { config } from './config.js';
import { launchCampaign, sendCampaignRecipient } from './services/campaigns.js';
import { addTemplatesToPage } from './services/templates.js';
import { applyTemplateStatus } from './services/webhooks.js';
import { sendReplyAlerts } from './services/replyAlerts.js';

const handlers: Record<string, (p: any) => Promise<void>> = {
  launch_campaign: (p) => launchCampaign(p.campaignId),
  send_campaign_message: (p) => sendCampaignRecipient(p.recipientId),
  add_templates_to_page: (p) => addTemplatesToPage(p.pageId),
  // Mock mode only: simulates Meta's review result arriving through the template-status path.
  mock_template_review: (p) => applyTemplateStatus(p.metaTemplateId, p.event, p.reason),
};

let running = false;
const REPLY_ALERT_EVERY_MS = 30_000;

export async function runOnce(): Promise<number> {
  const singles = await claimSingles(10);
  for (const job of singles) await runJob(job);
  // Claim no more per workspace and tick than our pacing allows, so bursts can't exceed SEND_RATE_PER_SECOND.
  const batch = Math.max(1, Math.ceil((config.sendRatePerSecond * config.workerPollMs) / 1000));
  const lanes = await claimBulk(batch, config.sendLanes);
  // Workspaces send side by side; within one, messages go out in order.
  await Promise.all(lanes.map(async (jobs) => { for (const job of jobs) await runJob(job); }));
  return singles.length + lanes.flat().length;
}

async function runJob(job: Job) {
  const h = handlers[job.kind];
  try {
    if (!h) throw new Error(`no handler for ${job.kind}`);
    await h(job.payload);
    await complete(job.id);
  } catch (e) {
    await fail(job, e);
  }
}

export function startWorker() {
  if (running) return;
  running = true;
  const loop = async () => {
    while (running) {
      try {
        await runOnce();
        await new Promise((r) => setTimeout(r, config.workerPollMs));
      } catch (e) {
        console.error('[worker]', (e as Error).message);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  };
  loop();
  const alertLoop = async () => {
    while (running) {
      try { await sendReplyAlerts(); } catch (e) { console.error('[reply alerts]', (e as Error).message); }
      await new Promise((r) => setTimeout(r, REPLY_ALERT_EVERY_MS));
    }
  };
  alertLoop();
  console.log(`[worker] started (rate ${config.sendRatePerSecond}/s)`);
}

export function stopWorker() { running = false; }
