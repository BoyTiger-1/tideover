# Tideover

Live: https://boytiger-1.github.io/tideover/

**Will the battery outlast the outage?**

Tideover is for people at home on oxygen concentrators, ventilators and feeding pumps, and whoever looks after them. When the power fails, it forecasts how long the outage will last, compares that with what is left in the household's batteries, and gives a time to leave by. It runs in the browser and keeps working with the internet down.

Built for ForgeHacks, December 2026. Track: AI for Social Good.

![Southeast Texas during Hurricane Beryl, one light per 120 customers](docs/01-storm.png)

## The problem

HHS counts about 3.2 million Medicare beneficiaries whose medical equipment plugs into the wall ([emPOWER](https://empowerprogram.hhs.gov/)). In an outage, the utility's map tells them how many customers are out. The battery's label tells them watt-hours. What they need is the answer to a question neither one touches: will this battery last longer than this outage, and if it won't, when do we have to go?

Waiting too long is dangerous. Leaving every time isn't free either, because moving someone on oxygen at night is hard and most outages end quickly.

## What it does

| Page | |
|---|---|
| Kit | List the equipment, its wattage, and what backs it up: power stations, UPS units, generators, oxygen cylinders. It simulates hour by hour when something essential stops. |
| Power is out | Flip the switch. You get a leave-by time, the odds behind it, what moved the forecast, and what to switch off to buy time. Enter a customer count from the utility's map and the forecast sharpens. |
| Past outages | Runs your kit through your county's ten worst outages since 2018, and shows whether a bigger battery would have changed anything. |
| Practice | Go through Hurricane Beryl, Helene, Milton and other 2024-25 storms hour by hour, then reveal what really happened. |
| Counties | A national map, and a call list for emergency managers: paste tonight's outage counts and it ranks counties by how many people on powered equipment are likely to still be dark in 8 hours. Exports CSV. |
| Card, log, settings | A printable emergency card, a record of past forecasts against what happened, and JSON backup. |

![Practice mode, one hour into Beryl](docs/02-power-out.png)
![The forecast and the battery on one clock](docs/03-forecast.png)
![County call list](docs/06-county-triage.png)
![On a phone](docs/10-phone.png)

## Run it

Node 20 or newer. No keys or accounts.

```sh
cd app
npm install
npm run build
npm run preview     # http://localhost:5108/
```

Tests: `npm test`, and with the preview running, `OFFLINE=1 npm run e2e`. More in [RUN.md](RUN.md).

## How the forecast works

Oak Ridge's EAGLE-I records say how many customers were out in each U.S. county every 15 minutes. They don't say which homes. But a home that is dark now and still dark ten hours later was dark the whole time, so the homes that waited ten hours can't outnumber the lowest count seen in between. That running minimum, divided by the count at the start, is the training target. It is an upper limit, because new faults hide some of the early repairs. For someone on a battery that is the safer direction to be wrong in.

The model is a small neural network (66,925 weights, 268 KB) trained from scratch in PyTorch on 2.5 million moments from 705,000 county outages. It reads 50 inputs: the size and trend of the outage, how hard the rest of the state is hit, National Weather Service warnings, the county's history, season and hour. It outputs restoration rates over 15 stretches of time up to a week, plus a kindest-tenth and worst-tenth edge. Groups of inputs were hidden at random in training, so it still gives an answer when all you know is where you are and when the lights went out.

In the browser the network runs in about a page of hand-written TypeScript. A test checks it against PyTorch to within 0.00002.

```mermaid
flowchart LR
  A[EAGLE-I outage counts] --> K[Kaggle notebooks: clean, label, train, test]
  B[NWS warning archive] --> K
  C[HHS emPOWER, Census] --> E[Export step]
  K --> E
  E --> F[Static files: weights, county history, storms]
  F --> G[Browser: features, network, kit simulator, decision]
  H[Live weather.gov alerts] --> G
  I[What the household types in] --> G
  G --> J[Leave-by time]
```

## Results

Fitted on 2018 to 2022, tuned on 2023, tested once per training run on 321,296 county outages from 2024 and 2025. Errors are weighted by customers out and averaged over 15 horizons. A miss is the gap, in percentage points, between the forecast share still dark and the running-minimum target.

| Forecast | Average miss | Log loss | Household Brier score |
|---|---|---|---|
| Same average curve for every outage | 18.6 | 0.410 | 0.132 |
| Lookup table by age, size and warning | 14.7 | 0.329 | 0.106 |
| LightGBM, 15 separate models | 12.6 | 0.300 | 0.096 |
| **Tideover, everything known** | **12.6** | **0.298** | **0.096** |
| Tideover, one customer count only | 13.4 | 0.311 | 0.100 |
| Tideover, place and clock only | 14.9 | 0.336 | 0.108 |

LightGBM is just as accurate here, and slightly better when every outage counts the same whatever its size (11.7 points against 12.0). We ship the network because one small file covers every horizon, its curves can't go back up, and it handles missing inputs.

As a decision: suppose every home has 8 hours of battery and stays only when the forecast puts the risk at 10% or less. Tideover tells 31% of them they can stay, and 5.6% of those are still dark when the battery ends. The lookup table tells 28% to stay and 9.8% of those are still dark.

### Where it is wrong

The worse the disaster, the more hopeful the forecast. With more than half a county out, it expected 32% of homes to be dark a day later and 37% were. Under a hurricane or tropical storm warning with at least 5% out, it expected 46% and got 57%. So in those conditions the app only says "you can wait" if the worst-tenth edge of the forecast agrees. We added that rule after seeing the test results and have not scored it separately.

Other limits:

- It forecasts for a county, not a street. One downed line at your own house can take much longer.
- The worst-tenth edge is too tight early on. At 4 hours ahead, 22% of outcomes were worse than it. By 12 hours it is 11%.
- EAGLE-I has gaps. We repaired them by rule and left out about 4 million county-hours that could have been either a recovery or a dead feed.
- The kit simulator uses typical wattages until you enter your own. Batteries fade with age and cold.
- The public live feed of county outages had stopped updating when we checked in December 2026. The app refuses a feed older than 3 hours and asks for a count instead.
- No patient, caregiver or clinician has tested it. It is a planning aid and not a medical device.

The lights on the home page follow real county outage counts, but their exact positions are illustrative.

## Repository

- `app/` React, TypeScript, Vite. `src/engine` holds the model, features, kit simulator and decision rule. `src/views` holds the pages.
- `pipeline/` data and training. Not needed to run the app.
- `IDEA.md` how the idea was picked and what already exists.

## Data and licences

- EAGLE-I county outage records, Oak Ridge National Laboratory, CC BY 4.0
- National Weather Service warnings, archived by the Iowa Environmental Mesonet; live alerts from api.weather.gov
- HHS emPOWER Map historical dataset, December 2026
- U.S. Census gazetteer and ZIP-to-county files; county shapes from us-atlas (ISC)
- Typical device wattages from the University of Colorado Denver backup power calculator
- EIA Electric Power Annual, table 11.1
- Atkinson Hyperlegible Next and Mono, SIL Open Font License

Code is under the MIT licence.

## AI tools used

The code, the training pipeline and the first drafts of the text were written with Claude Code, an AI coding assistant. The forecasting model is our own, trained from scratch. The app calls no hosted AI service.
