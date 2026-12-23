import type { Metadata } from 'next';
import OptionsWorkbench from '@/components/options/OptionsWorkbench';

export const metadata: Metadata = {
  title: 'OptionsLab | Options Strategy Backtesting',
  description:
    'Manual options-strategy backtesting studio with synchronized CE + PE combined premium candlestick charts and configurable technical indicators.',
};

export default function OptionsBacktestPage() {
  return <OptionsWorkbench />;
}
