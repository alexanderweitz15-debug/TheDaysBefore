// Regiments (decision 2026-12-03): bought, placed on a building or spot, then autonomous with Hold or Seek & Destroy.
import type { RegimentMode, RegimentTypeId } from '../commands';

export interface RegimentView {
  id: number;
  type: RegimentTypeId;
  /** 1..4 (ZAR-style garrison levels). Upgrading from level L costs REGIMENTS[type].cost[L]. */
  level: number;
  mode: RegimentMode;
  /** Post: garrisoned building (map index) or open spot in meters; buildingId < 0 means open spot. */
  post: { buildingId: number; x: number; y: number };
  /** Squad (unit) ids belonging to the regiment. */
  unitIds: number[];
  /** 0..1 strength relative to full level. */
  strength: number;
  /** en route, holding its post, hunting (seek & destroy), broken (no squads left). */
  status: 'moving' | 'holding' | 'hunting' | 'broken' | 'expedition';
  kills: number;
}
