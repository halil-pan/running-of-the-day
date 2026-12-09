import type { GearItem, PosterData, Profile, RunRecord } from '../models/index';
import { calculatePace } from '../utils/format';
import { formatDateSlash, issueNumber } from '../utils/date';

export function buildPosterData(
  run: RunRecord,
  gear: GearItem[],
  template: PosterData['template'],
  profile: Profile,
  showNickname: boolean,
): PosterData {
  return {
    run,
    paceSecPerKm: calculatePace(run.distanceKm, run.durationSec),
    gear,
    template,
    nickname: profile.nickname,
    showNickname,
    dateLabel: formatDateSlash(run.date),
    dayIndex: issueNumber(run.date),
  };
}
