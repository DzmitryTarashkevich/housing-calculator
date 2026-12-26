import { lazy } from 'react';

function DetailsUnavailable() {
  return <p role="status" className="p-4 text-sm">Could not load scenario details. Reload the page to try again.</p>;
}

export const ScenarioDeepDive = lazy(() => import('./ScenarioDeepDive').then(
  module => ({ default: module.ScenarioDeepDive }),
  () => ({ default: DetailsUnavailable }),
));
