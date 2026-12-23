# Tideover

Live: https://boytiger-1.github.io/tideover/

**Will the battery outlast the outage?**

Tideover is for people at home on oxygen concentrators, ventilators and feeding pumps, and whoever looks after them. When the power fails, it forecasts how long the outage will last, compares that with what is left in the household's batteries, and gives a time to leave by. It runs in the browser and keeps working with the internet down.

Built for ForgeHacks, December 2026. Track: AI for Social Good. It also fits Smart Infrastructure.

![Southeast Texas during Hurricane Beryl, one light per 120 customers](docs/01-storm.png)

## The problem

HHS counts about 3.2 million Medicare beneficiaries whose medical equipment plugs into the wall ([emPOWER](https://empowerprogram.hhs.gov/)). In an outage, the utility's map tells them how many customers are out. The battery's label tells them watt-hours. What they need is the answer to a question neither one touches: will this battery last longer than this outage, and if it won't, when do we have to go?

Waiting too long is dangerous. Leaving every time isn't free either, because moving someone on oxygen at night is hard and most outages end quickly.

## What it does

| Page | |
|---|---|
| Kit | Three blanks give a first answer: where you live, what can't stop, what backs it up. Then every device gets its own row on a timeline, and you can switch things off and watch the hours change. |
| Power is out | Flip the switch. You get a leave-by time, the odds behind it, and what to unplug to buy time. Enter a customer count from the utility's map and the forecast sharpens. |
| Past outages | Runs your kit through your county's ten worst outages since 2018, and shows what a bigger battery would have changed. |
| Where to go | Shows which counties near you kept their lights during those same ten outages, the emergency departments there, and shelters open now. One tap makes a place the plan. |
| Before a storm | Reads the National Weather Service forecast for your county, finds the first hour that could take the power out, and counts back from it. The steps go into your calendar. |
| Card and link | A printed page for the fridge, and a link or QR code for whoever would help. The link opens the plan with a live countdown. The plan is inside the link and never reaches a server. |
| Practice | Go through Beryl, Helene, Milton and other 2024-25 storms hour by hour, then reveal what really happened. |
| Counties | For emergency managers. Each county page has a battery-loan planner: pick a battery size and see how many people on equipment it would have carried through each past outage. The call list takes tonight's counts and ranks counties by people likely to be dark in 8 hours. Both export CSV. |

### When it doesn't know

This is advice for people on life-support equipment, so gaps count against staying. The app leans towards leaving early, and says why on the page, when any of these is true: no customer count, a count over 3 hours old, warnings unknown or over 6 hours old, a severe storm, a county with fewer than 20 outages on record, or an outage past five days. A count over 12 hours old is not used at all. For a small local fault it never says "you can wait". With no recent reading from the power station's display it takes 10% off the hours it worked out. If the model can't load, it assumes the power stays out and still gives a time. If only half of a weather forecast loads, it calls the outlook unknown.

![Practice mode, one hour into Beryl](docs/02-power-out.png)
![The forecast and the battery on one clock](docs/03-forecast.png)
![Which nearby counties kept their lights](docs/05-where-to-go.png)
![Counting back from a hurricane warning](docs/06-before-a-storm.png)
![County call list](docs/07-call-list.png)
![On a phone](docs/12-phone.png)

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

In 2024 and 2025, the worse the disaster, the more hopeful the forecast. With more than half a county out, it expected 32% of homes to be dark a day later and 37% were. Under a hurricane or tropical storm warning with at least 5% out, it expected 46% and got 57%.

So in a severe storm (more than half the county out, or a tropical warning) the app only says "you can wait" if the worst-tenth edge of the forecast agrees. We thought of that rule after seeing those results, so we tested it on other years: six new networks each forecast one year from 2018 to 2023 that they had not been trained on. That gave 2,798 severe storms, counting each run of severe hours in a state as one.

| Battery | Told to wait, no rule | Of those, still dark | Told to wait, with rule | Of those, still dark |
|---|---|---|---|---|
| 8 h | 11.7% | 6.4% | 1.9% | 2.8% |
| 12 h | 15.7% | 4.5% | 8.0% | 1.8% |
| 24 h | 25.0% | 3.2% | 15.6% | 0.9% |
| 48 h | 40.1% | 3.1% | 26.3% | 1.1% |

What we make of it:

- The rule lowers the risk, and the price is more trips that turn out to be unnecessary. At 8 hours, 41% of homes are told to get ready to leave although their power comes back in time, against 32% without the rule.
- It is no smarter than a stricter limit. Asking the plain forecast for a 1 in 50 risk instead of 1 in 10 gives the same result at 8 hours (2.6% still dark). Correcting the forecast's calibration from the other storms did not help.
- The reason we gave for it did not hold in earlier years. In 2018 to 2023 the forecast was not too hopeful on average in severe storms (37% forecast and 36% real at 24 hours). In 2024 and 2025 it was (32% and 36%).
- Without the rule, the 1 in 10 limit is broken in two places at 12 hours: under tropical warnings in 2018 to 2023 (11.7% still dark, 95% interval 6 to 21) and in severe storms in 2024 and 2025 (15.3%, interval 4 to 25).

We kept the rule because leaving too early is the smaller mistake here. We kept the original network too, since nothing in this round forecast better.

The same test set the limits on old customer counts. With 24 hours of battery, homes told to wait on a 6-hour-old count were still dark 5.6% of the time, on a 12-hour-old count 8.3%, and on a day-old count 17.4%.

Other limits:

- It forecasts for a county, not a street. One downed line at your own house can take much longer.
- The worst-tenth edge is too tight early on. At 4 hours ahead, 22% of outcomes were worse than it. By 12 hours it is 11%.
- The record behind "Before a storm" is from 2018 to 2023 and was too low for recent hurricanes: 7.8 in 100 homes lost power under tropical warnings then, 17.6 in 100 in 2024 and 2025. The page says so.
- With only 8 hours of battery and no customer count, the app will almost never say "you can wait". That is deliberate, and it will send some people out for nothing.
- "Where to go" is about whole counties. A county that kept its lights can still have dark streets, and the drive time is an estimate from straight-line distance.
- EAGLE-I has gaps. We repaired them by rule and left out about 4 million county-hours that could have been either a recovery or a dead feed.
- The kit simulator uses typical wattages until you enter your own. Batteries fade with age and cold.
- The public live feed of county outages had stopped updating when we checked in December 2026. The app refuses a feed older than 3 hours and asks for a count instead.
- No patient, caregiver or clinician has tested it. It is a planning aid and not a medical device.

The lights on the home page follow real county outage counts, but their exact positions are illustrative.

## Repository

- `app/` React, TypeScript, Vite. `src/engine` holds the model, features, kit simulator and decision rule. `src/views` holds the pages.
- `pipeline/` data, training and the caution-rule test (`k3`, `07_safety_rule.py`). Not needed to run the app.
- `IDEA.md` how the idea was picked and what already exists.

## Data and licences

- EAGLE-I county outage records, Oak Ridge National Laboratory, CC BY 4.0
- National Weather Service warnings, archived by the Iowa Environmental Mesonet; live alerts from api.weather.gov
- HHS emPOWER Map historical dataset, December 2026
- U.S. Census gazetteer and ZIP-to-county files; county shapes from us-atlas (ISC)
- Hospitals with an emergency department: CMS Hospital General Information (public domain), placed at the centre of their ZIP code
- Open shelters: FEMA's public OpenShelters service, read live
- Typical device wattages from the University of Colorado Denver backup power calculator
- EIA Electric Power Annual, table 11.1
- Atkinson Hyperlegible Next and Mono, SIL Open Font License

The QR code is drawn by `uqr` (MIT). Code is under the MIT licence.

## AI tools used

The code, the training pipeline and the first drafts of the text were written with Claude Code, an AI coding assistant. The forecasting model is our own, trained from scratch. The app calls no hosted AI service.
