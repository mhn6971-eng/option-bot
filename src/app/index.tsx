import { MarketChart, Watchlist } from '@/sections/dashboard/Charts';
import { Stats } from '@/sections/dashboard/Stats';
import { Contracts } from '@/sections/market/Contracts';
export default function Dashboard() {
  return (
    <div className="dashboard stack">
      <Stats />
      <div className="chart-row">
        <MarketChart />
        <Watchlist />
      </div>
      <Contracts compact />
    </div>
  );
}
