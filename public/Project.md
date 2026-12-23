OPTIONS STRATEGY BACKTESTING PLATFORM
Technical Requirements & Development Instructions
Objective
Build a manual options-strategy backtesting frontend that combines historical option-premium data with configurable technical indicators. The platform should let me visually test different indicator combinations on historical strangle positions.
1. Historical Options Data & Strike-Wise Charts
Create historical charts for every available option strike. The platform should:
•	Fetch and store historical options data for every available strike.
•	Allow selection of historical date and expiry.
•	Display individual premium charts for each selected strike.
•	Allow selection of both Call (CE) and Put (PE) options.
•	Provide historical OHLC data wherever available.
2. Combined Premium Chart (Highest Priority)
The primary use case is backtesting strangle strategies. A strangle consists of selling a far OTM Call and a far OTM Put, then combining the two premiums into one chart.
Example position:
•	Sell NIFTY 26,000 CE.
•	Sell NIFTY 24,500 PE.
The platform must:
•	Allow dynamic selection of CE and PE strikes.
•	Allow strikes to be changed during strategy configuration.
•	Generate one combined-premium candlestick chart (OHLC).
•	Synchronize CE and PE historical data by timestamp.
•	Refresh the combined chart whenever either selected strike changes.
3. Technical Indicators
Integrate the following five indicators into the combined-premium chart. Each indicator must have configurable parameters, standard settings and relevant calculation options.
3.1 EMA — Exponential Moving Average
•	Support multiple EMA lines simultaneously.
•	Configurable period for each EMA.
•	Customizable colour and visibility.
•	Ability to add, remove or modify EMA lines.
3.2 Supertrend
•	Configurable ATR period.
•	Configurable multiplier.
•	Support standard Supertrend calculation settings.
•	Ability to add multiple Supertrend configurations.
3.3 Bollinger Bands
•	Configurable moving-average period.
•	Configurable standard-deviation multiplier.
•	Display Upper Band, Lower Band and Middle Band.
•	Customizable visibility and settings.
3.4 RSI — Relative Strength Index
•	Configurable RSI period.
•	Configurable overbought and oversold levels.
•	Customizable calculation settings.
•	Display RSI in a separate indicator panel.
3.5 CCI — Commodity Channel Index
•	Configurable CCI period.
•	Customizable indicator settings and levels.
•	Display settings that can be adjusted by the user.
Development note: Use mathematically accurate, standard indicator calculations based on established technical documentation. Calculations should be consistent with commonly used charting platforms such as TradingView.
4. Manual Backtesting Frontend
I do not want automated strategy generation or optimization at this stage. I want a frontend that allows me to manually experiment with indicators and their combinations.
•	Select the historical date and expiry.
•	Select the Call and Put strikes.
•	Generate the combined-premium chart.
•	Apply any of the five indicators.
•	Change indicator parameters.
•	Apply multiple indicators simultaneously.
•	Remove indicators whenever required.
•	Scroll through historical price action and manually identify entry and exit opportunities.
5. Indicator Permutations & Combinations
The platform must allow any supported indicator to be combined with any other supported indicator, with no fixed combinations.
•	EMA + Supertrend
•	EMA + RSI
•	Supertrend + Bollinger Bands
•	RSI + CCI
•	EMA + Supertrend + RSI
•	Bollinger Bands + CCI + Supertrend
These are examples only. I should be able to select any indicator, change its settings and combine it with any other indicator without requiring further development.
6. Frontend & Charting Experience
•	Professional candlestick chart.
•	Multiple indicator overlays.
•	Separate panels for RSI and CCI.
•	Configurable indicator settings.
•	Historical chart navigation.
•	Zoom-in and zoom-out functionality.
•	Crosshair and timestamp visibility.
•	Ability to add and remove indicators dynamically.
•	Smooth chart updates when option strikes change.
7. Development Priority
Phase 1 — Historical data: Historical options data for every available strike.
Phase 2 — Individual charts: Individual CE and PE premium charts.
Phase 3 — Combined chart: Combined CE + PE premium chart with synchronized OHLC calculations.
Phase 4 — Indicators: Integration of EMA, Supertrend, Bollinger Bands, RSI and CCI.
Phase 5 — Manual backtesting UI: Dynamic indicator selection, configuration and visual experimentation.
8. Critical Calculation Requirement — Combined OHLC
Combined premium OHLC must be calculated from synchronized CE and PE candles. For each matching timestamp:
Combined field	Calculation
Open	CE Open + PE Open
High	CE High + PE High
Low	CE Low + PE Low
Close	CE Close + PE Close
The CE and PE candles must be aligned to the same timestamps before combining them. Handle missing or mismatched timestamps explicitly; do not silently combine candles from different time intervals. Accurate combined OHLC is essential because all indicator calculations will run on this combined series.
Final Objective
Build a flexible manual backtesting environment specifically for options-selling strategies. I should be able to select historical strangles, generate their combined-premium chart, apply technical indicators, experiment with different indicator combinations and visually study historical price behaviour.
At this stage, do not focus on automated strategy generation, automated entries/exits or strategy optimization. The priority is a robust charting and indicator-based manual backtesting interface that gives me complete control over the experiments.
