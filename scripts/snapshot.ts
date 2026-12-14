import { writeFile } from 'node:fs/promises';
import { readBoard, readHistories } from '../src/shared/utils/deribit';
import { assets } from '../src/shared/domain/types';

async function main() {
  const [board, histories] = await Promise.all([readBoard(), readHistories()]);
  if (Math.abs(Date.now() - board.at) > 60000) throw new Error('Stale public snapshot');
  const sample = assets.flatMap(asset =>
    board.contracts
      .filter(c => c.asset === asset)
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 20),
  );
  const output = {
    source: 'https://www.deribit.com/api/v2/public/',
    mode: 'archive-only',
    captured: new Date(board.at).toISOString(),
    board: { ...board, contracts: sample },
    histories,
  };
  await writeFile('src/shared/market-snapshot.json', JSON.stringify(output) + '\n');
  console.log(
    `Read-only ${output.captured}: ${sample.length} options, ${Object.keys(histories).length} series`,
  );
}
main().catch(() => {
  console.error('Snapshot unavailable; existing archive not replaced.');
  process.exitCode = 1;
});
