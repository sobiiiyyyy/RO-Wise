import { saltRejectionPct, type DashboardPerformance, type DashboardSummary, type LatestReadingByPoint } from '@ro-wise/shared';
import type { Scope } from '../models/common.model.ts';
import * as dashboardRepository from '../repositories/dashboard.repository.ts';
import * as inventoryRepository from '../repositories/inventory.repository.ts';
import * as readingRepository from '../repositories/reading.repository.ts';

/**
 * Dashboard assembly: one payload from a handful of set-based queries. Scope is
 * enforced in every repository query; this layer only decides what to combine.
 */

/** Observed salt rejection from the latest approved feed and permeate TDS measurements. */
export function observedPerformance(latest: LatestReadingByPoint[], days = 30): DashboardPerformance | null {
  const feed = latest.find((entry) => entry.samplePoint === 'raw_feed');
  const permeate = latest.find((entry) => entry.samplePoint === 'permeate');
  const feedTds = feed?.measurements.find((m) => m.code === 'TDS');
  const permeateTds = permeate?.measurements.find((m) => m.code === 'TDS');
  if (!feed || !permeate || !feedTds || !permeateTds) return null;

  const feedTime = Date.parse(feed.sampledAt);
  const permeateTime = Date.parse(permeate.sampledAt);
  // Compare final samples taken within an hour of one another within the selected window.
  if (feed.status !== 'final' || permeate.status !== 'final' ||
      Math.min(feedTime, permeateTime) < Date.now() - days * 86_400_000 ||
      Math.abs(feedTime - permeateTime) > 3_600_000) return null;

  const rejection = saltRejectionPct(feedTds.value, permeateTds.value);
  if (rejection === null) return null;

  return {
    feedTdsMgL: feedTds.value,
    permeateTdsMgL: permeateTds.value,
    saltRejectionPct: rejection,
    saltPassagePct: Math.round((100 - rejection) * 100) / 100,
    feedSampledAt: feed.sampledAt,
    permeateSampledAt: permeate.sampledAt,
  };
}

export async function buildSummary(
  scope: Scope,
  options: { plantId?: string | undefined; days: number }
): Promise<DashboardSummary> {
  const plant = options.plantId
    ? await dashboardRepository.findPlant(scope, options.plantId)
    : await dashboardRepository.firstPlantInScope(scope);

  const plantsInScope = await dashboardRepository.countPlantsInScope(scope);

  if (!plant) {
    return {
      plant: null,
      windowDays: options.days,
      generatedAt: new Date().toISOString(),
      kpis: {
        plantsInScope,
        readingsInWindow: 0,
        drafts: 0,
        voided: 0,
        outOfRange: 0,
        parametersRecorded: 0,
      },
      latestByPoint: [],
      trends: [],
      recentReadings: [],
      performance: null,
      inventory: { items: 0, belowReorder: 0 },
    };
  }

  const [kpis, latest, finalPair, trends, recent, inventory] = await Promise.all([
    dashboardRepository.kpis(plant.id, options.days, plantsInScope),
    dashboardRepository.latestByPoint(plant.id),
    dashboardRepository.latestFinalPair(plant.id),
    dashboardRepository.trends(plant.id, options.days),
    readingRepository.listReadings(scope, { plantId: plant.id, page: 1, pageSize: 8 }),
    inventoryRepository.summary(plant.id),
  ]);

  return {
    plant,
    windowDays: options.days,
    generatedAt: new Date().toISOString(),
    kpis,
    latestByPoint: latest,
    trends,
    recentReadings: recent.items,
    performance: observedPerformance(finalPair, options.days),
    inventory,
  };
}
