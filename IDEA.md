# Tideover: idea notes

Track: **AI for Social Good**. Written Dec 21-22, 2026.

**One line.** When the power fails and someone at home runs on electricity, Tideover forecasts how long the outage will last, compares that with what is left in their battery, and gives them a time to leave.

## Who it is for

- People at home on oxygen concentrators, ventilators, feeding pumps and CPAP, and whoever looks after them. HHS counts Medicare beneficiaries with this equipment county by county (emPOWER). Its totals run to millions, and they leave out everyone not on Medicare.
- County emergency managers and home-care agencies who have to decide whom to phone first.

Outage maps say how many customers are out now. Battery guides say how to divide watt-hours by watts. Neither answers the question a caregiver has at 2 am: will this battery outlast this outage, and if not, when do we go?

## Candidates

| Idea | Why it was dropped or kept |
|---|---|
| **Outage forecast against battery hours** | Kept. Public ground truth exists for every U.S. county every 15 minutes since 2014, so the model can be tested properly. The output is a decision. |
| Photo of embossed Braille to text, for teachers | Good need, but readers such as Angelina already do it, and a sibling project covers Braille. |
| Hand-pump failure prediction for rural water | Known DrivenData contest, and Water Point Data Exchange ships its own predictor. |
| Unfair clauses in leases | Existing datasets and many "contract checker" hackathon entries. |
| Rip current detection from beach cameras | Published detectors exist, and a miss is dangerous in a way we could not test. |
| Queenless-hive detection from sound | Common student project. |

## Prior art checked (web search, Dec 21)

- **OurGrid** (Devpost) is the closest. From the search excerpt, it ranks an agency's patients by hours of safe power with a countdown and a 3D map of fictional patients. The page itself blocked our reader, so this is based on excerpts. We found no sign that it forecasts outage length or tests itself on past outages.
- **Wattline** (Devpost) is about gaps in utility planning documents.
- **RePOWERD** (Oak Ridge) and several papers forecast restoration for utilities, not households.
- We found no tool that puts a learned restoration curve and a household battery on one clock, or that replays a county's real outages against a person's own kit.

## What is new

1. **Household odds from county counts.** County data only says how many customers are out. The homes still dark at t+h must have been dark at every moment in between, so they can never outnumber the lowest count seen since t. That running minimum gives a training target that errs toward "still out".
2. **A model that takes whatever you know.** Information groups were hidden at random in training, so it can forecast from place and time alone and improve as you add a count, a trend or a warning.
3. **Your kit against real outages.** Each county's worst outages since 2018, hour by hour.
4. **Works with the network down.** Hand-written inference and a small weight file, cached on the phone.
