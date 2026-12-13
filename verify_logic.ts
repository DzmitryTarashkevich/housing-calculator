import { runSimulation } from './src/logic/engine';
import { createTestInput, TEST_INPUT } from './src/logic/testInput';
import { migrateInput } from './src/config/migrateInput';

const input = createTestInput({ user: { ...TEST_INPUT.user, initialSavings: 200000 } });

console.log('Running simulation...');
const result = runSimulation(migrateInput(input));

console.log('Final Net Worth:');
for (const { id, name } of result.scenarioList) {
  const value = result.metrics.finalNetWorth[id];
  console.log(`${name}:`, value ?? result.availability[id].status);
  if (value === undefined && result.availability[id].status === 'complete') console.error(`${name} result missing`);
}

console.log('Verification complete.');
