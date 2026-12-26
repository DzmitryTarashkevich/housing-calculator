import { scenarioColor } from '../../config/constants';
import type { ScenarioId } from '../../models/types';

export function ScenarioMarker({ id }: { id: ScenarioId }) {
  return <span aria-hidden="true" className="mr-1.5 inline-block size-2 shrink-0 rounded-full align-middle"
    style={{ backgroundColor: scenarioColor(id) }} />;
}
