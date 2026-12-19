import { CHECKPOINT, block, config, readInput, state } from './lib.mjs';

const input = await readInput();
const counter = state(input.session_id, 'steps');
const steps = Number(counter.get() || 0) + 1;
counter.set(steps);
if (steps % config.limits.checkpointEvery === 0) block(`${CHECKPOINT} (tool call ${steps})`);
